# Vercel Env Update — JWT_SECRET & Related

Project: `web` — `prj_AVAGKIjpqyn3yMKjAd6abD1Aw0gR`
Team: `ashishs-projects-0e775038` (`team_GI82Y53A9MnHh1iB9LndKHro`), Hobby tier

---

## Option A — Vercel CLI (fastest, requires CLI login)

```bash
# One-time (if not yet logged in)
cd /Users/secureline/Desktop/GRC_Scratch/NEWGRC
npx vercel@latest login
# Choose "Continue with GitHub" (or email), complete in browser

# Verify the linked project
npx vercel whoami     # should print your account
npx vercel project ls # should include "web"

# Remove old JWT_SECRET (if present) and add the new one — production scope only
npx vercel env rm JWT_SECRET production -y || true
echo -n "<PASTE NEW JWT_SECRET HERE>" | npx vercel env add JWT_SECRET production

# Optional: also set JWT_REFRESH_SECRET if the edge middleware will ever need it
# (currently it doesn't — only JWT_SECRET is read by middleware.ts)
# echo -n "<PASTE NEW JWT_REFRESH_SECRET>" | npx vercel env add JWT_REFRESH_SECRET production

# Trigger redeploy so middleware picks up new env
npx vercel --prod
# Wait ~90 sec for build, watch with:
npx vercel ls
```

## Option B — Vercel Dashboard (web UI)

1. Open https://vercel.com/ashishs-projects-0e775038/web/settings/environment-variables
2. Find row `JWT_SECRET` → click `…` → **Edit**
3. Paste the new value from `~/.secureline-grc-secrets/rotate-20260423-091425.json`
4. Keep scope = **Production** only (do not apply to Preview/Development unless you want every preview to share prod secret — usually no)
5. Click **Save**
6. Go to **Deployments** tab → click latest production deployment → `…` → **Redeploy**

---

## Other env vars to verify (no change this rotation, but confirm they exist)

| Key | Expected value | Scope | Why |
|-----|----------------|-------|-----|
| `JWT_SECRET` | Same 64-char base64 as `grc/prod/app` → `JWT_SECRET` | Production | Edge middleware `jose.jwtVerify` |
| `NEXT_PUBLIC_API_URL` | `https://d38nhq615bf9ap.cloudfront.net/api/v1` (or the new `api.secureline.in` once DNS is live) | Production | Axios base URL |
| `NODE_ENV` | `production` (Vercel sets automatically) | All | Hides demo-account panel on login page |
| `NEXT_PUBLIC_APP_URL` | `https://grc.secureline.in` | Production | CORS + email link generation |
| `NEXT_TELEMETRY_DISABLED` | `1` | All | Suppresses Vercel/Next telemetry |

Verify in one shot:

```bash
cd apps/web
npx vercel env ls production
```

---

## After the API gets `api.secureline.in` (Block 1 step 8)

```bash
cd apps/web
npx vercel env rm NEXT_PUBLIC_API_URL production -y
echo -n "https://api.secureline.in/api/v1" | npx vercel env add NEXT_PUBLIC_API_URL production
npx vercel --prod
```

Then also update `apps/api` CORS allowlist in the NestJS config to include `https://grc.secureline.in` (already there) and verify with:

```bash
curl -sI -H "Origin: https://grc.secureline.in" \
  https://api.secureline.in/api/v1/health | grep -i access-control
```

Expected: `access-control-allow-origin: https://grc.secureline.in`.
