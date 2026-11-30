# Staging

`https://staging.destinlmincy.com` is a full copy of the app for testing before launch. It follows `docs/deployment.md` (Nginx, PM2, Postgres on the instance), with test services: the Clerk development instance, Stripe test mode and the DocuSign sandbox. Created 2026-11-29.

## Resources (us-east-1, about $17.50 a month)

| What | Value | Monthly |
| --- | --- | --- |
| EC2 | `i-070ee603cca2f04de`, t4g.small (2 vCPU, 2 GB, arm64), Ubuntu 26.04, 2 GB swap | $12.26 |
| Disk | 20 GB gp3, encrypted | $1.60 |
| Elastic IP | 98.88.44.149, Route53 A record `staging`, TTL 300 | $3.65 |
| Security group | `destinlmincy-staging-sg`: 80 and 443 only | free |
| Role | `claude-destinlmincy-staging`: SSM, objects in the staging bucket, `ses:SendEmail` on `destinlmincy.com` | free |
| Bucket | `destinlmincy-staging-private-535002888910`: private, versioned, AES256 | cents |

No SSH: manage it with SSM Run Command. Stopping the instance saves the $12.26; the disk and IP are still billed.

## On the server

- App: PM2 process `destinlmincy` as `ubuntu` (`deploy/ecosystem.config.js`), started at boot by `pm2-ubuntu.service`.
- Code: `/home/ubuntu/releases/<commit>`; `/home/ubuntu/destinlmincy.com` links to the current one. The last two releases are kept, so a rollback is: relink and `pm2 restart destinlmincy`.
- Env: `/home/ubuntu/shared/.env.local` (mode 600), linked into each release as `.env.local` and `.env`. It was generated from the local `.env.local`, with the staging URL and bucket, no AWS access keys (the role provides credentials), and `NOTIFY_FROM_EMAIL` / `NOTIFY_ADMIN_EMAIL` set.
- Database: Postgres 18 on 127.0.0.1, database `destinlmincy_staging`. The password exists only on the server (`/home/ubuntu/.staging-db-url`). It started empty, with migrations only.
- Nginx: `/etc/nginx/sites-available/staging.destinlmincy.com`, Let's Encrypt certificate renewed by `certbot.timer`, `X-Robots-Tag: noindex, nofollow` on every response.

## Deploy a new version

1. Package the commit: `git archive --format=tar.gz HEAD`, upload it to `claude-deploy-staging-535002888910` and presign it.
2. Through SSM, as `ubuntu`: extract it to `/home/ubuntu/releases/<commit>`, link the env file, then `npm ci`, `npm run db:deploy`, and `NODE_OPTIONS=--max-old-space-size=2048 npm run build`.
3. Relink `/home/ubuntu/destinlmincy.com`, `pm2 restart destinlmincy --update-env`, `pm2 save`, and check that `127.0.0.1:3000` answers 200.
4. Delete the uploaded object.

`NEXT_PUBLIC_APP_URL` is inlined at build time, so rebuild after changing it.

## Still to do by hand

- **Stripe webhook (test mode):** add the endpoint `https://staging.destinlmincy.com/api/webhooks/stripe` with `customer.subscription.created`, `.updated`, `.deleted`, `.paused`, `.resumed` and `checkout.session.completed`. Store its signing secret as the SecureString parameter `/destinlmincy/staging/STRIPE_WEBHOOK_SECRET`; the server copies it into the env file. Until then the webhook answers 503, and subscriptions only sync on the portal return or with admin Sync.
- **DocuSign:** Connect notifications use `NEXT_PUBLIC_APP_URL` per envelope, so nothing else is needed for webhooks. Add `https://staging.destinlmincy.com/admin` to the integration key's redirect URIs only if JWT consent must be granted again.
- **Email is live:** SES production access is granted, so staging sends real email to whatever client address you enter.
