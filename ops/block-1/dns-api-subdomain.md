# DNS: `api.secureline.in` — ACM + CloudFront + Route 53

## Current state (verified 2026-04-23)

- ✅ AWS account `312192174347` has CloudFront distribution fronting ECS → ALB → API (default domain: `d38nhq615bf9ap.cloudfront.net`)
- ❌ AWS Route 53 has **no hosted zone** for `secureline.in` — DNS must be managed at your registrar (GoDaddy / Namecheap / Cloudflare / wherever `grc.secureline.in` CNAMEs to Vercel from)

## Decision you need to make

| Option | Pros | Cons | Recommendation |
|--------|------|------|----------------|
| **A. Keep DNS at current registrar, CNAME `api` → CloudFront** | No migration, instant | Slightly harder automation (no `aws route53 change-resource-record-sets`) | ✅ Recommended for now |
| **B. Transfer hosted zone to Route 53** | Full AWS automation, programmatic DNS | Migration window, 1–2 day propagation for apex | Defer to Block 6 |

**Proceeding with Option A.** If you want Option B later, the hosted-zone migration is a separate one-hour job.

---

## Step-by-step: provision `api.secureline.in`

### 1. Request ACM cert in `us-east-1` (REQUIRED for CloudFront)

> CloudFront only accepts ACM certs from us-east-1, regardless of where your origin lives.

```bash
aws acm request-certificate \
  --domain-name api.secureline.in \
  --subject-alternative-names '*.api.secureline.in' \
  --validation-method DNS \
  --key-algorithm RSA_2048 \
  --region us-east-1 \
  --tags Key=Project,Value=GRC Key=Env,Value=prod \
  --query CertificateArn --output text
# save the ARN, e.g.: arn:aws:acm:us-east-1:312192174347:certificate/<uuid>
```

Then fetch the DNS validation records:

```bash
CERT_ARN=<paste-above>
aws acm describe-certificate --certificate-arn $CERT_ARN --region us-east-1 \
  --query 'Certificate.DomainValidationOptions[].ResourceRecord' \
  --output json
```

Output looks like:

```json
[
  {
    "Name": "_abc123.api.secureline.in.",
    "Type": "CNAME",
    "Value": "_xyz789.xyz.acm-validations.aws."
  }
]
```

### 2. Add validation CNAME at your registrar

Log into your DNS provider (whichever manages `secureline.in`) and add:

```
Type:  CNAME
Name:  _abc123.api            (drop the .secureline.in. suffix — registrar auto-appends)
Value: _xyz789.xyz.acm-validations.aws.
TTL:   300
```

Poll until issued (usually 2–5 min, can be up to 30):

```bash
aws acm describe-certificate --certificate-arn $CERT_ARN --region us-east-1 \
  --query 'Certificate.Status' --output text
# wait until "ISSUED"
```

### 3. Attach cert + alt domain to CloudFront distribution

Find the distribution:

```bash
aws cloudfront list-distributions \
  --query 'DistributionList.Items[?DomainName==`d38nhq615bf9ap.cloudfront.net`].[Id,DomainName,Aliases.Items]' \
  --output table
```

Get current config:

```bash
DIST_ID=<paste-above>
aws cloudfront get-distribution-config --id $DIST_ID > /tmp/cf-config.json
ETAG=$(jq -r .ETag /tmp/cf-config.json)
jq '.DistributionConfig' /tmp/cf-config.json > /tmp/cf-config-body.json
```

Edit `/tmp/cf-config-body.json` to:
- Add `api.secureline.in` to `Aliases.Items` (and bump `Aliases.Quantity`)
- Set `ViewerCertificate` to use the new ACM cert:
  ```json
  "ViewerCertificate": {
    "ACMCertificateArn": "arn:aws:acm:us-east-1:312192174347:certificate/<uuid>",
    "SSLSupportMethod": "sni-only",
    "MinimumProtocolVersion": "TLSv1.2_2021",
    "CertificateSource": "acm"
  }
  ```

Apply:

```bash
aws cloudfront update-distribution \
  --id $DIST_ID \
  --if-match $ETAG \
  --distribution-config file:///tmp/cf-config-body.json
```

Wait for `Status: Deployed` (~10 min — CloudFront is slow):

```bash
aws cloudfront get-distribution --id $DIST_ID \
  --query 'Distribution.{st:Status,dn:DomainName}' --output table
```

### 4. Add the final CNAME at registrar

```
Type:  CNAME
Name:  api
Value: d38nhq615bf9ap.cloudfront.net.
TTL:   300
```

> Note: if your registrar supports ALIAS/ANAME records at apex or synthetic CNAME (Cloudflare, Netlify DNS), use that — more flexible. For a subdomain like `api.`, plain CNAME is fine.

### 5. Verify

```bash
dig +short api.secureline.in
# should return d38nhq615bf9ap.cloudfront.net. first, then IPs

curl -sI https://api.secureline.in/api/v1/health
# should return 200 OK with cert issued by Amazon (not self-signed)

curl -s https://api.secureline.in/api/v1/health | jq .
# {"status":"ok", ...}
```

### 6. Update Vercel + NestJS CORS

Update `NEXT_PUBLIC_API_URL` on Vercel (see [`vercel-env-update.md`](./vercel-env-update.md) — final section).

Also confirm `apps/api/src/main.ts` CORS allowlist already contains `https://grc.secureline.in` — should be unchanged, since the origin (Vercel frontend) didn't move.

---

## Related subdomains to provision later (Block 2)

| Subdomain | Purpose | Target | Block |
|-----------|---------|--------|-------|
| `api.secureline.in` | Production API | CloudFront | 1 (this doc) |
| `grc.secureline.in` | Frontend | Vercel `web.vercel.app` | Already live |
| `status.secureline.in` | Status page (BetterStack / similar) | External SaaS | 2 |
| `docs.secureline.in` | API docs (Swagger / Scalar / Mintlify) | Vercel or S3+CF | 2 |
| `mail.secureline.in` (MX + DKIM) | SES sending domain | AWS SES | 2 |

## What I need from you to proceed

1. Registrar name (GoDaddy? Namecheap? Cloudflare?) for `secureline.in`
2. Access to add CNAME records — either direct login or an API token
3. Confirm you want subdomain `api` (vs `backend`, `v1-api`, etc.)

Reply **`go dns`** with registrar + how you want to handle DNS updates (I can paste exact records to add; you click through their UI).
