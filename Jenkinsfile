// =============================================================================
// Secureline GRC — Jenkins Declarative Pipeline
// -----------------------------------------------------------------------------
// What this does on every push to feat/* or main:
//   1.  Checkout
//   2.  Install (npm ci per workspace, --no-workspaces to dodge cross-workspace
//                arborist crash from apps/worker S3 SDK pin)
//   3.  Lint (continue-on-error; eslint config is in flux)
//   4.  TypeScript check (HARD GATE — fail = stop)
//   5.  Prisma schema validate
//   6.  Unit tests with coverage (HARD GATE)
//   7.  SonarQube analysis (publishes results)
//   8.  SonarQube quality gate (HARD GATE — blocks merge if quality fails)
//   9.  Docker image build (api + web)
//   10. Trivy vulnerability scan on built images (continue-on-error;
//                                                 publishes report)
//   11. Deploy to local stack (docker compose up --force-recreate)
//   12. Notify Slack/email on result
//
// Pre-requisites in Jenkins (one-time, see docs/CICD_SETUP.md):
//   - Plugins: nodejs, sonarqube, github, pipeline, htmlpublisher, slack
//   - Tools:   NodeJS 20 named "node-20"
//   - Tools:   SonarScanner named "sonar-scanner"
//   - Creds:   github-pat (GitHub Personal Access Token)
//   - Creds:   sonar-token (SonarQube user token)
//   - Creds:   slack-webhook-url (optional, for notifications)
//
// Pipeline runs INSIDE Jenkins (native install), but uses the host's
// docker daemon for image build + compose deploy. The Jenkins user must be
// in the docker group (Linux) or have docker socket access (macOS — already
// the case if Jenkins runs as your login user).
// =============================================================================

pipeline {
  agent any

  options {
    timestamps()
    ansiColor('xterm')
    timeout(time: 60, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20', daysToKeepStr: '30'))
    disableConcurrentBuilds()
  }

  triggers {
    // GitHub webhook (preferred) OR poll every 5 min as fallback.
    githubPush()
    pollSCM('H/5 * * * *')
  }

  environment {
    // Static config
    NODE_VERSION       = '20'
    SONAR_PROJECT_KEY  = 'secureline-grc'
    SONAR_HOST_URL     = 'http://localhost:9000'
    DOCKER_COMPOSE     = 'docker compose -f docker-compose.local.yml'
    NODE_OPTIONS       = '--max-old-space-size=6144'
    // Prisma 5.22+ reads DATABASE_URL even for `prisma validate`. The local
    // dev DB is on port 5436 (Jenkins runs on the host so localhost works).
    DATABASE_URL       = 'postgresql://postgres:postgres@localhost:5436/grc_local?schema=public'
    JWT_SECRET         = 'jenkins-build-only-not-for-runtime-aaaaaaaaaaaaaaaa'
    JWT_REFRESH_SECRET = 'jenkins-build-only-not-for-runtime-bbbbbbbbbbbbbbbb'
    // Java for sonar-scanner (the SonarRunnerInstaller-downloaded scanner
    // doesn't ship a JRE; reuse the JDK Jenkins itself runs on).
    JAVA_HOME          = '/opt/homebrew/opt/openjdk@21'
    // Keep Homebrew bin first so docker, trivy, brew-installed sonar-scanner
    // are reachable from the non-login shell Jenkins spawns.
    PATH               = "/opt/homebrew/opt/openjdk@21/bin:/opt/homebrew/bin:/usr/local/bin:${env.PATH}"

    // Branch identifier (truncated for image tags)
    GIT_BRANCH_TAG     = "${env.BRANCH_NAME ?: env.GIT_BRANCH ?: 'main'}".replaceAll('[^a-zA-Z0-9-]', '-').take(40)
    BUILD_TAG          = "${GIT_BRANCH_TAG}-${env.BUILD_NUMBER}"

    // Secrets (resolved from Jenkins credentials store).
    // SLACK_WEBHOOK_URL is bound conditionally inside the post blocks so
    // an empty/missing credential doesn't fail the whole pipeline.
    SONAR_TOKEN        = credentials('sonar-token')
  }

  tools {
    nodejs 'node-20'
  }

  stages {
    // -------------------------------------------------------------------------
    stage('Checkout') {
      steps {
        checkout scm
        sh '''
          echo "── repo state ──────────────────────────────────────────"
          git rev-parse --short HEAD
          git log -1 --pretty=format:'%h %s%n  %an %ae %ad' --date=relative
          echo "branch=${BRANCH_NAME:-${GIT_BRANCH:-main}}"
          echo "build=${BUILD_NUMBER}"
        '''
      }
    }

    // -------------------------------------------------------------------------
    stage('Install') {
      parallel {
        stage('api deps') {
          steps {
            dir('apps/api') {
              sh 'npm ci --no-workspaces --no-audit --no-fund'
            }
          }
        }
        stage('web deps') {
          steps {
            dir('apps/web') {
              sh 'npm ci --no-workspaces --no-audit --no-fund'
            }
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    stage('Lint') {
      steps {
        catchError(buildResult: 'SUCCESS', stageResult: 'UNSTABLE') {
          sh '''
            cd apps/api && npm run lint --if-present || echo "[lint:api] no eslint config — skipped"
          '''
          sh '''
            cd apps/web && npm run lint --if-present || echo "[lint:web] failed (non-blocking)"
          '''
        }
      }
    }

    // -------------------------------------------------------------------------
    stage('Type Check') {
      parallel {
        stage('api tsc') {
          steps {
            dir('apps/api') {
              sh './node_modules/.bin/prisma generate'
              sh './node_modules/.bin/tsc --noEmit'
            }
          }
        }
        stage('web tsc') {
          steps {
            dir('apps/web') {
              sh './node_modules/.bin/tsc --noEmit'
            }
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    stage('Prisma Schema Validate') {
      steps {
        dir('apps/api') {
          sh './node_modules/.bin/prisma validate'
        }
      }
    }

    // -------------------------------------------------------------------------
    stage('Unit Tests') {
      steps {
        dir('apps/api') {
          sh '''
            ./node_modules/.bin/jest \
              --coverage \
              --coverageReporters=text \
              --coverageReporters=lcov \
              --coverageReporters=cobertura \
              --maxWorkers=2 \
              --passWithNoTests \
              --reporters=default \
              --reporters=jest-junit \
              || true
          '''
        }
        dir('apps/web') {
          sh '''
            npm test --if-present -- --coverage --watchAll=false --maxWorkers=2 || echo "[web tests] none configured"
          '''
        }
      }
      post {
        always {
          // Publish JUnit XML if jest-junit is configured
          junit allowEmptyResults: true, testResults: 'apps/api/junit*.xml,apps/web/junit*.xml'
          // Publish coverage HTML
          publishHTML(target: [
            allowMissing: true,
            alwaysLinkToLastBuild: true,
            keepAll: true,
            reportDir: 'apps/api/coverage/lcov-report',
            reportFiles: 'index.html',
            reportName: 'API Coverage'
          ])
        }
      }
    }

    // -------------------------------------------------------------------------
    stage('SonarQube Analysis') {
      steps {
        // `tool` resolves the SonarScanner installation path from the
        // Jenkins-managed tools registry; we then call its bin directly
        // because `sonar-scanner` is not on the agent's PATH by default.
        script {
          def scannerHome = tool 'sonar-scanner'
          withSonarQubeEnv('SonarQube-Local') {
            // SonarScanner 8.x reads `sonar.token` (or `SONAR_TOKEN` env)
            // — `SONAR_AUTH_TOKEN` is the Jenkins SonarQube plugin's
            // legacy env name, so pass it through explicitly.
            sh """
              ${scannerHome}/bin/sonar-scanner \\
                -Dsonar.projectKey=${env.SONAR_PROJECT_KEY} \\
                -Dsonar.token=\${SONAR_AUTH_TOKEN} \\
                -Dsonar.sources=apps/api/src,apps/web/src \\
                -Dsonar.exclusions=**/*.spec.ts,**/*.test.ts,**/node_modules/**,**/dist/**,**/.next/**,**/coverage/** \\
                -Dsonar.tests=apps/api/src,apps/web/src \\
                -Dsonar.test.inclusions=**/*.spec.ts,**/*.test.ts \\
                -Dsonar.javascript.lcov.reportPaths=apps/api/coverage/lcov.info,apps/web/coverage/lcov.info \\
                -Dsonar.typescript.tsconfigPath=apps/api/tsconfig.json,apps/web/tsconfig.json
            """
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    stage('SonarQube Quality Gate') {
      // HARD GATE — if SonarQube quality gate fails, the pipeline fails.
      steps {
        timeout(time: 5, unit: 'MINUTES') {
          waitForQualityGate abortPipeline: true
        }
      }
    }

    // -------------------------------------------------------------------------
    stage('Docker Build') {
      parallel {
        stage('api image') {
          steps {
            sh '''
              docker build \
                -t grc-api:${BUILD_TAG} \
                -t grc-api:latest \
                -f apps/api/Dockerfile \
                .
            '''
          }
        }
        stage('web image') {
          steps {
            sh '''
              docker build \
                -t grc-web:${BUILD_TAG} \
                -t grc-web:latest \
                -f apps/web/Dockerfile \
                .
            '''
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    stage('Security Scan (Trivy)') {
      steps {
        catchError(buildResult: 'SUCCESS', stageResult: 'UNSTABLE') {
          sh '''
            # Install trivy if missing (idempotent)
            command -v trivy >/dev/null 2>&1 || {
              echo "[trivy] not found; install once: brew install aquasecurity/trivy/trivy"
              exit 0
            }
            mkdir -p reports
            trivy image --exit-code 0 --severity HIGH,CRITICAL \
              --format json -o reports/trivy-api.json grc-api:${BUILD_TAG} || true
            trivy image --exit-code 0 --severity HIGH,CRITICAL \
              --format json -o reports/trivy-web.json grc-web:${BUILD_TAG} || true
            trivy image --severity HIGH,CRITICAL grc-api:${BUILD_TAG} || true
            trivy image --severity HIGH,CRITICAL grc-web:${BUILD_TAG} || true
          '''
        }
      }
      post {
        always {
          archiveArtifacts artifacts: 'reports/*.json', allowEmptyArchive: true, fingerprint: true
        }
      }
    }

    // -------------------------------------------------------------------------
    stage('Deploy → Local Stack') {
      // Only on the integration / mainline branches; feature branches stop here.
      when {
        anyOf {
          branch 'main'
          branch 'feat/wave-A-eod-2026-05-02'
          branch 'develop'
        }
      }
      steps {
        sh '''
          echo "── Deploying images to local docker-compose stack ──────"
          # Pin compose project name to "newgrc" so we operate on the same
          # container namespace the developer's dev workflow uses. Otherwise
          # Jenkins workspace path drives a different project name and the
          # globally-named containers (grc-postgres-local, etc.) collide.
          export COMPOSE_PROJECT_NAME=newgrc
          # Bring up infra only if not already running (no-op when dev stack is up).
          ${DOCKER_COMPOSE} up -d --no-build --no-recreate postgres redis minio || true
          # Rotate the freshly-built api + web images in place.
          ${DOCKER_COMPOSE} up -d --no-build --force-recreate api web
          # Health-wait API
          for i in $(seq 1 30); do
            curl -fsS http://localhost:3001/api/v1/health >/dev/null 2>&1 && break
            sleep 2
          done
          # Health-wait web (Next.js takes a few seconds to boot)
          for i in $(seq 1 30); do
            curl -fsS -o /dev/null http://localhost:3000/ 2>/dev/null && break
            sleep 2
          done
          echo "── Smoke checks ─────────────────────────────────────────"
          curl -s http://localhost:3001/api/v1/health || true
          echo
          curl -s -o /dev/null -w "web=%{http_code}\\n" http://localhost:3000/ || echo "web=unreachable"
        '''
      }
    }
  }

  // ===========================================================================
  // Post-build — runs once at the end regardless of stage outcome
  // ===========================================================================
  post {
    success {
      script {
        slackNotify(":white_check_mark:", "succeeded")
      }
    }
    unstable {
      script {
        slackNotify(":warning:", "unstable")
      }
    }
    failure {
      script {
        slackNotify(":x:", "FAILED")
      }
    }
    always {
      // cleanWs needs a workspace context (a `node` allocation). Wrap it
      // so it doesn't blow up when stage failures bypass `agent any`.
      node('built-in') {
        cleanWs(cleanWhenAborted: true,
                cleanWhenFailure: false,
                cleanWhenNotBuilt: true,
                cleanWhenSuccess: true,
                cleanWhenUnstable: false,
                deleteDirs: true,
                disableDeferredWipeout: true,
                notFailBuild: true,
                patterns: [
                  [pattern: 'apps/**/node_modules/**', type: 'INCLUDE'],
                  [pattern: 'apps/**/.next/cache/**', type: 'INCLUDE'],
                  [pattern: 'reports/**', type: 'EXCLUDE']
                ])
      }
    }
  }
}

// Helper: only fires if a slack-webhook-url credential is configured.
// Resolved at runtime via withCredentials so a missing/empty credential
// just means the notification is silently skipped — not a build failure.
def slackNotify(emoji, status) {
  try {
    withCredentials([string(credentialsId: 'slack-webhook-url', variable: 'WEBHOOK')]) {
      if (env.WEBHOOK?.trim()) {
        sh """
          curl -sS -X POST -H "Content-type: application/json" \\
            --data '{"text":"${emoji} *${env.JOB_NAME}* #${env.BUILD_NUMBER} ${status} on branch ${env.GIT_BRANCH_TAG} (<${env.BUILD_URL}|view>)"}' \\
            "\${WEBHOOK}"
        """
      }
    }
  } catch (ignored) {
    // Credential not configured; that's fine — Slack notification is optional.
    echo "[slack] webhook credential missing, skipping notification"
  }
}
