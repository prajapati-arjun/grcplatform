# CI/CD Setup — Jenkins + SonarQube on local Docker

> One-time setup runbook. ~30 minutes total. Result: every git push to
> `feat/*` or `main` runs a 12-stage pipeline (lint → tsc → tests →
> SonarQube → build → trivy → deploy local), blocked by SonarQube
> quality gate, with Slack notifications on success/failure.

## What you'll have at the end

```
GitHub push  ──webhook──▶  Jenkins (localhost:8080)
                              │
                              ├─ stage 1: Checkout
                              ├─ stage 2: Install (npm ci × 2 in parallel)
                              ├─ stage 3: Lint
                              ├─ stage 4: Type Check (api + web parallel)
                              ├─ stage 5: Prisma validate
                              ├─ stage 6: Unit tests + coverage
                              ├─ stage 7: SonarQube analysis ──▶ SonarQube
                              │                                 (localhost:9000)
                              ├─ stage 8: SonarQube Quality Gate (blocks on fail)
                              ├─ stage 9: Docker image build (api + web parallel)
                              ├─ stage 10: Trivy vulnerability scan
                              ├─ stage 11: Deploy → local docker-compose stack
                              └─ stage 12: Slack notification
```

Files committed to the repo:

| File | What it is |
|---|---|
| `Jenkinsfile` | Declarative pipeline (this is the single source of truth) |
| `sonar-project.properties` | SonarQube scanner config |
| `infrastructure/cicd/docker-compose.sonar.yml` | SonarQube + Postgres (zero-cost) |
| `infrastructure/cicd/sonar-quality-gate.json` | Quality gate template (apply via UI) |

---

## Step 1 — Start SonarQube (5 min)

```bash
cd /Users/secureline/Desktop/GRC_Scratch/NEWGRC
docker compose -f infrastructure/cicd/docker-compose.sonar.yml up -d

# Wait ~90s for SonarQube + Elasticsearch to come up
until curl -fsS http://localhost:9000/api/system/status | grep -q '"status":"UP"'; do
  echo "waiting for sonarqube..."; sleep 5
done
echo "✓ SonarQube up"
```

**First-time login:**

1. Open http://localhost:9000
2. `admin` / `admin` → SonarQube prompts you to change it; pick anything strong
3. Top-right avatar → **Account → Security**
4. Generate a token: name = `jenkins-secureline`, type = `User Token`, expires = 90 days
5. **Copy the token immediately** (shown once); save somewhere temporary, you'll paste it into Jenkins in Step 3

**Apply the Quality Gate:**

1. **Quality Gates** (top nav) → **Create** → name: `Secureline-Default`
2. Add the conditions from `infrastructure/cicd/sonar-quality-gate.json` (10 fields, click **Add Condition** for each)
3. Set **Project Default** → switch to `Secureline-Default`

**Create the project:**

1. **Projects** (top nav) → **Create Project** → **Manually**
2. Project key: `secureline-grc`
3. Display name: `Secureline GRC`
4. **Set Up**

---

## Step 2 — Install Jenkins plugins (5 min)

Login to Jenkins at http://localhost:8080. Go to **Manage Jenkins → Plugins → Available**.

Install (tick + restart):

- **NodeJS Plugin**
- **SonarQube Scanner for Jenkins**
- **GitHub** (you almost certainly have it; verify)
- **GitHub Branch Source** (for multibranch pipelines)
- **Pipeline** (verify enabled)
- **Pipeline: Stage View** (nice UI)
- **HTML Publisher** (publishes coverage reports)
- **AnsiColor** (for coloured logs)
- **Slack Notification** (optional)
- **Timestamper** (for log timestamps)
- **Workspace Cleanup**

Click **Install without restart** then check the box **Restart Jenkins when installation is complete and no jobs are running**.

---

## Step 3 — Configure global Jenkins tools + creds (10 min)

### 3a. NodeJS

**Manage Jenkins → Tools → NodeJS installations → Add NodeJS:**

- Name: `node-20` (must match `tools { nodejs 'node-20' }` in `Jenkinsfile`)
- Install automatically: ✓
- Version: `NodeJS 20.x` (latest LTS)

### 3b. SonarQube Scanner

**Manage Jenkins → Tools → SonarQube Scanner installations → Add:**

- Name: `sonar-scanner`
- Install automatically: ✓
- Version: latest

### 3c. SonarQube server

**Manage Jenkins → System → SonarQube servers → Add SonarQube:**

- Name: `SonarQube-Local` (must match `withSonarQubeEnv('SonarQube-Local')` in `Jenkinsfile`)
- Server URL: `http://localhost:9000` (or `http://host.docker.internal:9000` if Jenkins itself runs in Docker)
- Server authentication token: click **+ Add → Jenkins** to create a new credential:
  - Kind: `Secret text`
  - Secret: paste the SonarQube token you generated in Step 1
  - ID: `sonar-token`
  - Description: `SonarQube user token (jenkins-secureline)`

### 3d. GitHub PAT

**Manage Jenkins → Credentials → Global → Add Credentials:**

- Kind: `Secret text` (or `Username with password` — both work)
- Secret: your GitHub Personal Access Token (scopes: `repo`, `admin:repo_hook`)
- ID: `github-pat`

If you already have one configured globally for `github.com`, skip this.

### 3e. Slack webhook (optional)

**Manage Jenkins → Credentials → Global → Add Credentials:**

- Kind: `Secret text`
- Secret: your Slack incoming webhook URL (e.g. `https://hooks.slack.com/services/T.../B.../...`)
- ID: `slack-webhook-url`

If you don't use Slack, leave this credential id missing — the `Jenkinsfile` checks for `env.SLACK_WEBHOOK_URL` before sending.

---

## Step 4 — Create the multibranch pipeline (5 min)

Jenkins dashboard → **New Item**:

1. Name: `secureline-grc`
2. Type: **Multibranch Pipeline**
3. **OK**

In the configuration:

**Branch Sources → Add source → GitHub:**

- Credentials: `github-pat`
- Repository HTTPS URL: `https://github.com/secureline-io/grc-platform.git`
- Behaviours (defaults are fine): Discover branches → "Exclude branches that are also filed as PRs"

**Build Configuration:**

- Mode: `by Jenkinsfile`
- Script Path: `Jenkinsfile` (default)

**Scan Multibranch Pipeline Triggers:**

- Periodically if not otherwise run: every `1 day` (fallback if webhook breaks)

**Save.**

Jenkins immediately scans the repo and discovers `feat/wave-A-eod-2026-05-02`, `main`, etc. It will queue a build for each branch that has a `Jenkinsfile`.

---

## Step 5 — Wire the GitHub webhook (2 min)

GitHub → **Settings → Webhooks → Add webhook** on the `secureline-io/grc-platform` repo:

- Payload URL: `http://<your-public-jenkins-host>:8080/github-webhook/`
   - If Jenkins is local-only, use ngrok or smee.io to expose: `ngrok http 8080` → use the https URL → `<ngrok-host>/github-webhook/`
   - Or skip the webhook and rely on the polling trigger (`pollSCM('H/5 * * * *')` in the Jenkinsfile — checks every 5 min)
- Content type: `application/json`
- Secret: leave empty (or set + add same to Jenkins → System → GitHub → Hook secret)
- Events: **Just the push event** (or "Send me everything" — push + PRs both trigger the pipeline)
- Active: ✓

---

## Step 6 — First run (verify it all works)

Either:

- **Trigger from Jenkins:** open the `secureline-grc` job → click `feat/wave-A-eod-2026-05-02` → **Build Now**
- **Trigger from a push:** make a trivial commit and push; webhook fires the build automatically

Watch the build:

- Jenkins UI shows the stage view
- SonarQube UI shows analysis under `Projects → Secureline GRC` after stage 7
- Trivy report is published as a build artifact

A green build means:
- All tests pass
- TypeScript compiles
- SonarQube quality gate passes
- Docker images build cleanly
- Local stack restarts with the new images

A red build means look at the failing stage in the Jenkins log; SonarQube quality gate fails are also visible at http://localhost:9000/dashboard?id=secureline-grc.

---

## Step 7 — Cost guardrails (zero-spend reminder)

This entire CI/CD stack runs on your laptop:

| Component | Where | Cost |
|---|---|---|
| Jenkins | localhost:8080 (native install) | $0 |
| SonarQube + Postgres | Docker on your machine | $0 |
| GitHub Actions | (disabled deploy workflows; only `ci.yml` runs free CI) | $0 (free tier) |
| GitHub webhooks | GitHub's infrastructure | $0 |
| Slack notifications | Slack free tier | $0 |
| Trivy DB | downloaded on-demand from GitHub | $0 |

**Nothing here calls AWS.** Going to prod later means flipping a couple of toggles in the Jenkinsfile (uncomment the ECR push + ECS deploy stages, set the AWS deploy creds), not rebuilding the pipeline.

---

## Quick troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Jenkins build fails on `node` not found | NodeJS plugin not installed or `tools { nodejs 'node-20' }` name mismatch | Re-check Step 2 + Step 3a |
| Sonar stage hangs | SonarQube not started or wrong URL | `docker ps \| grep sonarqube` + `curl http://localhost:9000/api/system/status` |
| Quality Gate timeout | First analysis takes 2-3 min on Mac; the pipeline waits 5 | Increase timeout in Jenkinsfile if needed |
| Webhook fires but no build runs | Repo URL mismatch, OR multibranch hasn't scanned yet | Click **Scan Multibranch Pipeline Now** in the job |
| Trivy stage skipped with "not found" | Trivy binary not on Jenkins agent's PATH | `brew install aquasecurity/trivy/trivy` (one-time) |
| Coverage report empty in SonarQube | Jest didn't write `lcov.info` | Verify `coverageReporters` include `lcov` in jest config |
| ESlint stage fails | Some workspaces lack `.eslintrc` | Already non-blocking via `catchError` — check stage view but proceed |

---

## When you're ready to bring back AWS deploy

In `Jenkinsfile`, add these stages after `Deploy → Local Stack`:

```groovy
stage('Push to ECR') {
  when { branch 'main' }
  steps {
    withCredentials([
      string(credentialsId: 'aws-access-key-id', variable: 'AWS_ACCESS_KEY_ID'),
      string(credentialsId: 'aws-secret-access-key', variable: 'AWS_SECRET_ACCESS_KEY')
    ]) {
      sh '''
        aws ecr get-login-password --region us-east-1 \
          | docker login --username AWS --password-stdin ${ECR_REGISTRY}
        docker tag grc-api:${BUILD_TAG} ${ECR_REGISTRY}/grc-api:${BUILD_TAG}
        docker push ${ECR_REGISTRY}/grc-api:${BUILD_TAG}
        docker tag grc-web:${BUILD_TAG} ${ECR_REGISTRY}/grc-web:${BUILD_TAG}
        docker push ${ECR_REGISTRY}/grc-web:${BUILD_TAG}
      '''
    }
  }
}

stage('Deploy → ECS') {
  when { branch 'main' }
  steps {
    sh '''
      aws ecs update-service \
        --cluster grc-prod \
        --service grc-api \
        --force-new-deployment
    '''
  }
}
```

Plus restore the disabled GitHub Actions workflows if you prefer GitHub-native deploys:

```bash
mv .github/workflows/deploy-prod.yml.disabled .github/workflows/deploy-prod.yml
mv .github/workflows/deploy-staging.yml.disabled .github/workflows/deploy-staging.yml
```

---

That's the complete CI/CD pipeline. The whole thing is reproducible from
this repo — anyone with Docker + Jenkins can stand it up in 30 minutes.
