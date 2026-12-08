# GitHub CI/CD — PAT Scopes + Workflow Skeleton

## What I need from GitHub

### 1. Personal Access Token (fine-grained)

Go to https://github.com/settings/tokens?type=beta → **Generate new token** (fine-grained).

**Resource owner:** your account (or org, if repo is org-owned)
**Repository access:** **Only select repositories** → pick the GRC repo
**Expiration:** 90 days (renew on Block 6 cadence)

**Repository permissions needed:**

| Permission | Scope | Why |
|-----------|-------|-----|
| Actions | Read & Write | Trigger + cancel workflow runs |
| Contents | Read & Write | Checkout, tag releases |
| Metadata | Read (auto) | Required for all tokens |
| Pull requests | Read & Write | Comment PR status, auto-close after merge |
| Workflows | Read & Write | Modify `.github/workflows/*.yml` |
| Secrets | Read | CI reads repo secrets (does not need write — you manage those) |

**Account permissions needed:** none.

Name the token `grc-ci-cd-<ym>` (e.g., `grc-ci-cd-202604`). Copy the value into your password manager **and** save it at `~/.secureline-grc-secrets/github-pat-<ym>.txt` (chmod 600).

### 2. Repository secrets (set at GitHub → repo → Settings → Secrets → Actions)

| Secret name | Source | Use |
|------------|--------|-----|
| `AWS_ACCESS_KEY_ID` | New scoped `grc-ci` IAM user (see below) | `aws ecr login` in CI |
| `AWS_SECRET_ACCESS_KEY` | Same user | |
| `AWS_REGION` | `ap-south-1` | |
| `ECR_REPOSITORY` | `grc-api` | |
| `ECS_CLUSTER` | `grc-prod-cluster` | |
| `ECS_SERVICE` | `grc-api-svc` | |
| `ECS_TASK_DEFINITION_FAMILY` | `grc-api` | |
| `VERCEL_TOKEN` | Vercel account → Settings → Tokens → "Create" | `npx vercel --token=$VERCEL_TOKEN` |
| `VERCEL_ORG_ID` | `team_GI82Y53A9MnHh1iB9LndKHro` | |
| `VERCEL_PROJECT_ID` | `prj_AVAGKIjpqyn3yMKjAd6abD1Aw0gR` | |

> **Important:** create a **separate CI IAM user** (`grc-ci`) with the scoped policy from `iam-policy-grc-deploy-scoped.json`. Do NOT reuse your personal `grc-deploy` keys in GitHub. CI keys get logged in CloudTrail; you want CI actions attributable to `grc-ci`, not you.

---

## Workflow skeleton (deploy on push to `main`)

Drop at `.github/workflows/deploy-api.yml`:

```yaml
name: Deploy API

on:
  push:
    branches: [main]
    paths:
      - 'apps/api/**'
      - 'packages/**'
      - '.github/workflows/deploy-api.yml'
  workflow_dispatch:

concurrency:
  group: deploy-api
  cancel-in-progress: false  # never cancel a mid-flight deploy

jobs:
  build-test-deploy:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    permissions:
      contents: read
      id-token: write  # for OIDC if we switch to that later
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: '22.x'
          cache: 'npm'

      - name: Install deps
        run: npm ci --workspaces --include-workspace-root

      - name: Typecheck API
        run: npm run --workspace apps/api typecheck

      - name: Run API unit tests
        run: npm run --workspace apps/api test -- --passWithNoTests

      - name: Lint API
        run: npm run --workspace apps/api lint

      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v4
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: ${{ secrets.AWS_REGION }}

      - name: Login to Amazon ECR
        id: login-ecr
        uses: aws-actions/amazon-ecr-login@v2

      - name: Build & push Docker image
        id: build
        env:
          ECR_REGISTRY: ${{ steps.login-ecr.outputs.registry }}
        run: |
          IMAGE_TAG=${GITHUB_SHA::8}
          docker build \
            -f apps/api/Dockerfile \
            -t $ECR_REGISTRY/${{ secrets.ECR_REPOSITORY }}:$IMAGE_TAG \
            -t $ECR_REGISTRY/${{ secrets.ECR_REPOSITORY }}:latest \
            .
          docker push $ECR_REGISTRY/${{ secrets.ECR_REPOSITORY }}:$IMAGE_TAG
          docker push $ECR_REGISTRY/${{ secrets.ECR_REPOSITORY }}:latest
          echo "image=$ECR_REGISTRY/${{ secrets.ECR_REPOSITORY }}:$IMAGE_TAG" >> $GITHUB_OUTPUT

      - name: Download current task definition
        run: |
          aws ecs describe-task-definition \
            --task-definition ${{ secrets.ECS_TASK_DEFINITION_FAMILY }} \
            --query taskDefinition > /tmp/task-def.json

      - name: Update image in task definition
        id: render
        uses: aws-actions/amazon-ecs-render-task-definition@v1
        with:
          task-definition: /tmp/task-def.json
          container-name: grc-api
          image: ${{ steps.build.outputs.image }}

      - name: Register new task def + update service
        uses: aws-actions/amazon-ecs-deploy-task-definition@v2
        with:
          task-definition: ${{ steps.render.outputs.task-definition }}
          service: ${{ secrets.ECS_SERVICE }}
          cluster: ${{ secrets.ECS_CLUSTER }}
          wait-for-service-stability: true
          wait-for-minutes: 15

      - name: Post-deploy smoke test
        run: |
          sleep 30
          STATUS=$(curl -sS -o /dev/null -w "%{http_code}" \
            https://api.secureline.in/api/v1/health || echo "000")
          [ "$STATUS" = "200" ] || { echo "Health check failed: $STATUS"; exit 1; }
```

---

## Workflow: deploy frontend on push to `main`

Drop at `.github/workflows/deploy-web.yml`:

```yaml
name: Deploy Web

on:
  push:
    branches: [main]
    paths:
      - 'apps/web/**'
      - 'packages/**'
      - 'vercel.json'
      - '.github/workflows/deploy-web.yml'
  workflow_dispatch:

concurrency:
  group: deploy-web
  cancel-in-progress: true  # fine to skip stale web deploys

jobs:
  deploy:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: '22.x'
          cache: 'npm'

      - name: Install Vercel CLI
        run: npm install -g vercel@latest

      - name: Pull Vercel env
        run: vercel pull --yes --environment=production --token=${{ secrets.VERCEL_TOKEN }}
        env:
          VERCEL_ORG_ID: ${{ secrets.VERCEL_ORG_ID }}
          VERCEL_PROJECT_ID: ${{ secrets.VERCEL_PROJECT_ID }}

      - name: Build
        run: vercel build --prod --token=${{ secrets.VERCEL_TOKEN }}
        env:
          VERCEL_ORG_ID: ${{ secrets.VERCEL_ORG_ID }}
          VERCEL_PROJECT_ID: ${{ secrets.VERCEL_PROJECT_ID }}

      - name: Deploy prebuilt
        run: vercel deploy --prebuilt --prod --token=${{ secrets.VERCEL_TOKEN }}
        env:
          VERCEL_ORG_ID: ${{ secrets.VERCEL_ORG_ID }}
          VERCEL_PROJECT_ID: ${{ secrets.VERCEL_PROJECT_ID }}

      - name: Smoke test
        run: |
          sleep 15
          STATUS=$(curl -sS -o /dev/null -w "%{http_code}" https://grc.secureline.in/login || echo "000")
          [ "$STATUS" = "200" ] || { echo "Frontend check failed: $STATUS"; exit 1; }
```

---

## Branch protection (enforce on `main`)

```
Settings → Branches → Add rule for `main`:
☑ Require a pull request before merging
  ☑ Require approvals: 1
  ☑ Dismiss stale approvals on new commits
☑ Require status checks to pass before merging
  Required checks (add after first CI run):
    - build-test-deploy (from deploy-api workflow)
    - deploy (from deploy-web workflow — only once reliable)
☑ Require conversation resolution before merging
☑ Do not allow bypassing the above settings
```

---

## What I need from you

Reply **`go ci`** with:
1. Your GitHub username or org name
2. Repo name (so I know the `<owner>/<repo>` slug)
3. Whether you want CI to auto-deploy on `main` push, or only on manual trigger (I default to auto — let me know if different)
4. A Vercel team token (`vercel token create --scope team_GI82Y53A9MnHh1iB9LndKHro`)

I'll wait for the PAT to be created by you (you don't paste it to me; you add it to GitHub repo secrets) — you only tell me the PAT name, and I'll confirm the workflow can read.
