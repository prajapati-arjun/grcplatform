# Docker MCP + CI/CD Integration Playbook

This playbook aligns local Docker-based development with CI/CD promotion so features can be developed safely and pushed live with fewer surprises.

## What is now wired

- Local/CI shared preflight script: `scripts/cicd/docker-mcp-preflight.sh`
  - Validates all compose files:
    - `docker-compose.dev.yml`
    - `docker-compose.prod.yml`
    - `infrastructure/docker/docker-compose.yml`
  - Starts core dev dependencies (`postgres`, `redis`, `minio`, `mailhog`)
  - Verifies health checks before app tests/build steps proceed
- CI workflow guardrail in `.github/workflows/ci.yml`
  - New `docker-compose-preflight` job runs the preflight script
  - `ci-status` gate now requires this job to pass

## Recommended development flow (with Docker MCP)

Use Docker MCP for day-to-day service control and troubleshooting, while keeping the same stack contract CI uses.

1. Start dependencies
   - `docker compose -f docker-compose.dev.yml up -d postgres redis minio mailhog`
2. Validate stack contract locally (same as CI)
   - `./scripts/cicd/docker-mcp-preflight.sh`
3. Run backend/frontend development and tests
4. Open PR only when preflight + tests pass

## Promotion flow to live

1. PR CI must pass, including `docker-compose-preflight`
2. Merge to `main` triggers staging deploy (`deploy-staging.yml`)
3. Staging smoke tests must pass
4. Release publish triggers production deploy (`deploy-prod.yml`)
5. Production verification + rollback protections apply automatically

## Why this helps

- Prevents drift between local Docker and CI environments
- Catches infrastructure misconfigurations before deploy stages
- Makes “ready to go live” status explicit via the CI gate

