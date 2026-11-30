# Environment Variables

Every variable the app reads, what needs it, where to get it, and the local default. `.env.example` holds the same list with placeholders. Production setup (EC2, Nginx, PM2, migrations) is in `docs/deployment.md`; the local database workflow is in `docs/data-foundation.md`. This file does not repeat them.

## `.env` versus `.env.local`

Copy `.env.example` to both files. They are read by different tools:

| File | Read by | Needs |
| --- | --- | --- |
| `.env` | Prisma CLI (`prisma.config.ts` loads it with `dotenv`), `npm run db:*`, `npm run test:integration`, and `docker compose` (variable substitution in `docker-compose.yml`) | `DATABASE_URL`, `POSTGRES_*` |
| `.env.local` | Next.js (`npm run dev`, `npm run build`, `npm run start`) | everything |

`prisma generate` runs inside `npm run build` and `npm run typecheck` and reads `.env`, so both files need `DATABASE_URL`. A variable exported in the shell wins over both files.

`NEXT_PUBLIC_*` variables are inlined into the build. Changing one in production means rebuilding.

Both files are gitignored. Never commit real values.

## Postgres

| Variable | Required | Feature | Where to get it | Local default |
| --- | --- | --- | --- | --- |
| `DATABASE_URL` | Required | All data: admin, portal, contracts, migrations, seed, integration tests | Local: the compose container. Production: your RDS or EC2 Postgres connection string | `postgresql://destinlmincy:destinlmincy_dev_password@127.0.0.1:5434/destinlmincy_dev?schema=public` |
| `POSTGRES_DB` | Required locally | The `docker compose` Postgres container | You choose it; must match `DATABASE_URL` | `destinlmincy_dev` |
| `POSTGRES_USER` | Required locally | Same | You choose it; must match `DATABASE_URL` | `destinlmincy` |
| `POSTGRES_PASSWORD` | Required locally | Same | You choose it; must match `DATABASE_URL` | `destinlmincy_dev_password` |

`docker-compose.yml` runs Postgres only, on `127.0.0.1:5434`. It has no S3 emulator, so anything that stores PDFs needs a real private S3 bucket (see AWS S3).

## Clerk

| Variable | Required | Feature | Where to get it | Local default |
| --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Required | Sign-in, `/admin` and `/portal` protection (`proxy.ts`), portal entitlements | Clerk dashboard, your application, API keys | Format-valid placeholder `pk_test_ZXhh...` (pages render, sign-in does not work) |
| `CLERK_SECRET_KEY` | Required | Server-side Clerk calls (`currentUser`, `auth`, client user lookup when attaching users) | Clerk dashboard, API keys | `sk_test_placeholder` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | Required | Where Clerk sends signed-out users | Fixed by this app | `/sign-in` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Required | Where Clerk sends new users | Fixed by this app | `/sign-up` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | Recommended | Where users land after sign-in when no `redirect_url` is given (without it, Clerk uses `/`) | Fixed by this app | `/portal` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | Recommended | Where a new client lands right after sign-up and email verification | Fixed by this app | `/portal` |

With the placeholder key, a malformed key is worse than none: Clerk rejects a key that is not `pk_test_<base64>` on every request, so every page returns 500. The placeholder in `.env.example` is format-valid for that reason.

Clerk instance settings this app depends on:

1. **Organizations: `force_organization_selection` must be off.** The app does not use Clerk organizations. When it is on, every sign-in stops at an organization screen. Check both the development and the production instance.
2. **Clerk Billing is not used.** Subscriptions are billed through Stripe since Unit 18 (see Stripe below); Clerk Billing can stay off.
## Admin allowlist

| Variable | Required | Feature | Where to get it | Local default |
| --- | --- | --- | --- | --- |
| `ADMIN_EMAILS` | Required to use `/admin` | Every `/admin` page and admin server action (`lib/auth/admin-allowlist.ts`) | Your own Clerk sign-in emails, comma-separated, case-insensitive | `admin@example.com` |

The email must be the primary email of a Clerk user and verified in Clerk. Anyone signed in who is not on the list gets a 404 from `/admin`.

## AWS S3

| Variable | Required | Feature | Where to get it | Local default |
| --- | --- | --- | --- | --- |
| `AWS_REGION` | Required for contracts and Notes images | Contract generation, DocuSign send (reads the PDF back), DocuSign completion (stores the signed PDF), Notes image upload and serving | The region of your bucket | `us-east-1` |
| `S3_PRIVATE_BUCKET` | Required for contracts and Notes images | Same | The bucket name you create | empty |
| `AWS_ACCESS_KEY_ID` | Optional | Credentials for the bucket, read by the AWS SDK default credential chain | IAM user access key. Leave empty on EC2 with an instance role, or when an AWS profile provides credentials | empty |
| `AWS_SECRET_ACCESS_KEY` | Optional | Same | Same | empty |

The bucket must block all public access. The app writes with `ServerSideEncryption: AES256`. The credentials need `s3:PutObject`, `s3:GetObject`, and `s3:DeleteObject` on the bucket (delete removes a PDF whose contract record failed to save). Generated PDFs land at `contracts/<relationshipId>/<uuid>.pdf`; signed PDFs at `contracts/<relationshipId>/signed-<envelopeId>.pdf`.

When either `AWS_REGION` or `S3_PRIVATE_BUCKET` is empty, contract generation shows an error and creates nothing, and the DocuSign webhook answers 503 for a completed envelope so DocuSign retries it later.

There is no admin or portal PDF download yet (`getPrivateDownloadUrl` is unused). Check stored PDFs in the S3 console.

### Notes images

Images uploaded in the Notes editor (`/admin/notes`, the Image button) go to the same private bucket under `notes/`, as `notes/<32 hex characters>.<png|jpg|webp|avif>`, encrypted with SSE-S3 like the contract PDFs. No new bucket, CDN or other AWS resource is involved, and the bucket stays private: the app streams each image at `/media/notes/<name>`.

- **Upload** (`POST /admin/notes/images`): admin only, checked on the server (`lib/notes/image-upload.ts`), same-origin requests only. PNG, JPEG, WebP and AVIF are accepted; the type is read from the file's leading bytes, never from its name or declared type. SVG is rejected because it can carry script. The limit is 5 MB. Alt text is required (300 characters at most).
- **Serving** (`GET /media/notes/<name>`): public, because published notes are public. The name must be exactly a generated name, so the route can only read keys under `notes/` and can never reach `contracts/`. Responses carry `Cache-Control: public, max-age=31536000, immutable` (names are random and never reused), the image content type and `X-Content-Type-Options: nosniff`. An image in a draft or scheduled note is reachable by anyone who has its URL; the URL is a random 128-bit name and is not listed anywhere public before the note is.
- **Not configured**: with `AWS_REGION` or `S3_PRIVATE_BUCKET` empty (local development), uploading shows "Image storage is not configured. Set AWS_REGION and S3_PRIVATE_BUCKET, then upload again." and `/media/notes/<name>` answers 404. Nothing else in the editor is affected.
- **No image records**: there is no database table for images, and the app never deletes one. Removing an image from a note leaves the object in the bucket; delete it in the S3 console under `notes/` if it matters.

The app's credentials need two actions on the `notes/` prefix. A bucket-wide grant of `s3:PutObject` and `s3:GetObject` (the contracts policy above) already covers them; if you scope the policy by prefix, add this statement (replace the bucket name):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "NotesImages",
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject"],
      "Resource": "arn:aws:s3:::YOUR_PRIVATE_BUCKET/notes/*"
    }
  ]
}
```

`s3:DeleteObject` and `s3:ListBucket` are not needed for Notes images. Without `s3:ListBucket`, S3 answers AccessDenied for a missing key; the app treats that as a 404.

Cost: storage only. S3 Standard is about $0.023 per GB a month, so a few hundred images is cents a month. Requests come from the app, not from visitors' browsers directly, and are a fraction of a cent.

Nginx: the default request body limit is 1 MB, which would reject most photos before they reach the app. `deploy/nginx/destinlmincy.com.conf` sets `client_max_body_size 6m` for `/admin/notes/images` only; copy it to the server and reload Nginx when deploying this change.

## DocuSign

| Variable | Required | Feature | Where to get it | Local default |
| --- | --- | --- | --- | --- |
| `DOCUSIGN_CONNECT_HMAC_KEY` | Required for completion | `/api/webhooks/docusign` signature check | DocuSign eSignature Settings, Connect, Connect Keys: add a secret key and copy it | empty (webhook rejects everything) |
| `DOCUSIGN_INTEGRATION_KEY` | Required for send | JWT auth (`lib/docusign/client.ts`) | Apps and Keys page: your app's Integration Key | empty |
| `DOCUSIGN_ACCOUNT_ID` | Required for send | Envelope creation | Apps and Keys page: API Account ID | empty |
| `DOCUSIGN_IMPERSONATED_USER_ID` | Required for send | JWT user the app acts as | Apps and Keys page: User ID | empty |
| `DOCUSIGN_PRIVATE_KEY` | Required for send | JWT signing | Apps and Keys page: your app, Service Integration, generate an RSA key pair. Paste the private key content (not a path) on one line with newlines written as `\n`, in double quotes | empty |
| `DOCUSIGN_OAUTH_BASE_PATH` | Optional | JWT auth host only. The REST host is resolved from the account, not derived from this | `account-d.docusign.com` (sandbox) or `account.docusign.com` (production) | `account-d.docusign.com` |
| `DOCUSIGN_REST_BASE_PATH` | Optional | Pins the account's REST host and skips the `userinfo` lookup | Leave empty unless the lookup cannot run (restricted egress), or you want it pinned. Use the Account Base URI from Apps and Keys, with no trailing path: `https://na3.docusign.net` | empty (resolved automatically) |
| `DOCUSIGN_ADMIN_EMAIL` | Required for send | The admin countersigner on every envelope | Your DocuSign login email | `admin@example.com` |
| `DOCUSIGN_ADMIN_NAME` | Optional | Countersigner display name | You choose it | `Destin Mincy` (code falls back to `Admin`) |
| `NEXT_PUBLIC_APP_URL` | Required for send | Builds the webhook URL `${NEXT_PUBLIC_APP_URL}/api/webhooks/docusign` and the consent redirect | Production: `https://destinlmincy.com`. Locally: your public tunnel URL | `http://localhost:3000` |

Set DocuSign up in this order:

1. **Connect HMAC first.** The webhook fails closed: with `DOCUSIGN_CONNECT_HMAC_KEY` empty, or a request without a valid `X-DocuSign-Signature-1` header, it answers 401 and writes nothing. Each envelope asks Connect to sign its notifications (`includeHMAC`), using the account's Connect secret key. Create the key (Settings, Connect, Connect Keys), put it in `DOCUSIGN_CONNECT_HMAC_KEY`, and restart the app. Until then no contract can reach Complete. No account-level Connect configuration is needed; each envelope carries its own webhook URL.
2. **Public URL.** DocuSign must reach `${NEXT_PUBLIC_APP_URL}/api/webhooks/docusign`. Locally, run a tunnel to port 3000 (for example ngrok), set `NEXT_PUBLIC_APP_URL` to the tunnel's https URL, and restart `npm run dev`. `localhost` works for sending but no status update will ever arrive.
3. **Redirect URI.** In Apps and Keys, add `${NEXT_PUBLIC_APP_URL}/api/auth/callback` to your app's Redirect URIs.
4. **JWT consent, once per impersonated user.** Open this URL in a browser signed in as the impersonated user, with your values filled in:
   `https://account-d.docusign.com/oauth/auth?response_type=code&scope=signature%20impersonation&client_id=<DOCUSIGN_INTEGRATION_KEY>&redirect_uri=<NEXT_PUBLIC_APP_URL>/api/auth/callback`
   (use `account.docusign.com` in production). Accept. The browser then lands on `/api/auth/callback`, which does not exist in this app, so **a 404 there is expected**: consent is already recorded. If you skip this step, Send for signing fails with "Failed to send to DocuSign. Check server logs." and the server log contains the same consent URL.
5. **Sandbox versus production.** `DOCUSIGN_OAUTH_BASE_PATH` selects only the OAuth host used for the JWT grant. The REST host is no longer guessed from it: after the token is issued, the app calls `/oauth/userinfo` and uses the `base_uri` of the account matching `DOCUSIGN_ACCOUNT_ID`, so an account on `na3.docusign.net`, `eu.docusign.net`, or any other host works without configuration. If that account id is absent from the response, the send fails with a message naming it rather than falling back to a guessed host. Set `DOCUSIGN_REST_BASE_PATH` to pin the host and skip the lookup.
6. **Recovering an interrupted send.** Every envelope carries the app's contract id in an `appContractId` custom field. If a send crashes between claiming the contract and storing the envelope id, the contract shows "DocuSign: send unresolved" on the admin contracts page with a **Recover send** button. It asks DocuSign (filtering on that custom field) before changing anything: a found envelope is adopted, and the claim is released for a resend only when DocuSign confirms none exists. A claim younger than 10 minutes is left alone, and two or more envelopes are reported as ambiguous for you to resolve in DocuSign. Requires the same credentials as a send.
7. **Reconciling a lost notification.** If Connect exhausts its retries, use **Sync status** on the admin contracts page to pull the envelope's current status. A completed envelope still goes through signed-PDF archival, so a contract never reads Complete without its signed PDF in S3. A COMPLETE or VOIDED contract is never walked backwards.

## Email notifications (Amazon SES)

| Variable | Required | Used for | Where to get it | Example |
| --- | --- | --- | --- | --- |
| `NOTIFY_FROM_EMAIL` | Optional (no email without it) | The From address of every notification email (`lib/notifications/send.ts`). May carry a display name | An address on a verified SES identity in `AWS_REGION` | `Destin Mincy <notifications@destinlmincy.com>` |
| `NOTIFY_ADMIN_EMAIL` | Optional | Where the admin emails go, and the Reply-To on client emails so a client's reply reaches you | Your own inbox | `dlmincy@destinlmincy.com` |
| `AWS_REGION` | Required for email | The SES region (shared with S3 above) | The region where the identity is verified | `us-east-1` |

The emails (Unit 17 R9, owner decision 2026-11-20), each sent after the database write, outside the user's request (Next `after()`):

- To the client (every ACTIVE client user of the relationship; INVITED and REMOVED users get nothing): a milestone that needs approval enters Ready for review; a payment gate becomes Attached with its Stripe link for the first time; a contract is sent for signature for the first time (DocuSign still emails the signer; this one points to the portal Contracts page).
- To `NOTIFY_ADMIN_EMAIL`: a client approves a milestone; a client asks for changes (with their note).
- From admin, by hand: "Send reminder" on an unpaid invoice (Today, Payments) and "Nudge" / "Send a nudge" on a milestone waiting for approval (Today, relationship overview, milestone page). One per item per 24 hours, enforced on the server; a reminder that sent nothing (SES not configured, SES error, no active client user) is not counted and the button says why.

Links in the emails are plain URLs on `NEXT_PUBLIC_APP_URL` (falls back to `https://destinlmincy.com`). The app adds no tracking. Do not attach an SES configuration set with open or click tracking to the identity.

With `NOTIFY_FROM_EMAIL` or `AWS_REGION` empty, nothing is sent: each event logs one line ("Email notifications are off ... skipped: ...") and the user's action is unaffected. A send that SES rejects is logged with the error message only and never fails the action. Local development, tests and the visual screenshot harness run this way.

Credentials come from the AWS SDK default chain (the `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` above, a profile, or an instance role). They need `ses:SendEmail` on the sending identity. Policy for the `destinlmincy.com` identity in `us-east-1` (replace the account id):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "SendNotificationEmail",
      "Effect": "Allow",
      "Action": "ses:SendEmail",
      "Resource": "arn:aws:ses:us-east-1:<account-id>:identity/destinlmincy.com",
      "Condition": {
        "StringLike": { "ses:FromAddress": "*@destinlmincy.com" }
      }
    }
  ]
}
```

SES checks the recipient identity too while the account is in the sandbox. In the sandbox, SES delivers only to verified addresses and identities; anything else is rejected (logged as "Failed to send a notification email", and a manual reminder answers "Could not send the email, so nothing was sent"). Request production access (SES console, Account dashboard, Request production access) before clients rely on these emails; until then, verify the test recipients in SES (Configuration, Identities, Create identity, Email address). If SES rejects a sandbox send with an authorization error that names a recipient identity, add that identity's ARN (`arn:aws:ses:us-east-1:<account-id>:identity/*`) to `Resource` while testing. If the identity has a default configuration set, its ARN (`arn:aws:ses:us-east-1:<account-id>:configuration-set/<name>`) must be in `Resource` as well.

## Stripe

| Variable | Required | Used for | Where to get it | Example |
| --- | --- | --- | --- | --- |
| `STRIPE_SECRET_KEY` | Required for subscriptions | Subscription billing (Unit 18): Customers, Checkout, the billing portal, admin Sync and Cancel. Also the Today "Stripe: connected" line | Stripe dashboard, Developers, API keys, Secret key (`sk_test_` locally, `sk_live_` in production) | `sk_test_...` |
| `STRIPE_WEBHOOK_SECRET` | Required in production | Verifies `/api/webhooks/stripe`; without it every event is refused (503) | Stripe dashboard, Developers, Webhooks, the endpoint's Signing secret | `whsec_...` |

**Subscriptions (Unit 18, `context/specs/18-stripe-subscriptions.md`).** The admin creates a subscription with an amount and monthly or yearly billing; the client is emailed and sets up payment on Stripe Checkout from `/portal/subscriptions`; Stripe then charges the card automatically. "Manage billing" opens Stripe's billing portal (card, invoices and cancel; the app creates and updates that portal configuration itself). The client can cancel at any time from the portal ("Cancel subscription"); it ends at the close of the paid period, with no refund or proration. The admin can also cancel at period end, or undo a cancellation, from the relationship's Subscriptions tab.

**Webhook setup (production).** Stripe dashboard, Developers, Webhooks, Add endpoint: URL `https://<your domain>/api/webhooks/stripe`; events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` (invoice events are not needed: a paid or failed invoice arrives as `customer.subscription.updated`). Copy the endpoint's Signing secret into `STRIPE_WEBHOOK_SECRET`. Locally Stripe cannot reach localhost: the portal syncs on the return from Checkout and the admin has "Sync from Stripe" (or use the Stripe CLI: `stripe listen --forward-to localhost:3000/api/webhooks/stripe`).

**Cost.** No monthly fee: card processing (2.9% + 30¢ per US card charge) plus Stripe Billing's recurring fee (about 0.7% of subscription volume). Check stripe.com/pricing.

Payment gates still do not call the Stripe API: they store an invoice or payment-link URL that you paste in, and you mark them paid yourself.

## Test-only variables

Not in `.env.example`; the app does not read them.

| Variable | Used by |
| --- | --- |
| `NODE_ENV` | Set by Next.js and Node. `lib/db/client.ts` caches the Prisma client outside production |
| `PLAYWRIGHT_BASE_URL` | `playwright.config.ts`, base URL for `npm run test:e2e` |
| `UNIT05_ALLOW_DESTRUCTIVE_E2E`, `UNIT05_ADMIN_IMPERSONATION_URL`, `UNIT05_CLIENT_IMPERSONATION_URL`, `UNIT05_CLIENT_EMAIL`, `UNIT05_CLIENT_USER_ID`, `UNIT05_RELATIONSHIP_ID` | `tests/e2e/unit05.spec.ts`, the guarded Unit 05 Playwright run |

## Test from nextjs-application-overhaul

Setup:

1. `git checkout nextjs-application-overhaul`
2. `npm ci`
3. `cp .env.example .env` and `cp .env.example .env.local`, then fill in real values in both (at minimum the Clerk keys and `ADMIN_EMAILS` to sign in; S3 and DocuSign for the contract steps).
4. `docker compose up -d` (Postgres on `127.0.0.1:5434`).
5. `npm run db:deploy`
6. `npm run db:seed` (creates `DLM Demo Relationship`, slug `dlm-demo`, with one project, one payment gate, one subscription, one milestone, and a client user `client@example.test` tied to the fake Clerk id `user_unit02_demo`).
7. `npm run dev`, then open `http://localhost:3000`.

You need two Clerk users in your development instance: an **admin** whose verified email is in `ADMIN_EMAILS`, and a **client** with a different verified email. Use a separate browser profile or a private window for the client.

Feature checks:

1. **Auth and admin allowlist.** Signed out, visit `/admin` and `/portal`: both redirect to `/sign-in`. Sign up the client at `/sign-up`, then visit `/admin`: 404. Visit `/portal`: the "no client relationship on file" message. Sign in as the admin at `/sign-in` and visit `/admin`: the operator console. Credentials: Clerk keys, `ADMIN_EMAILS`.
2. **Relationships.** As admin, open `/admin/relationships`, create one at `/admin/relationships/new`, open it at `/admin/relationships/[id]`, edit it at `/admin/relationships/[id]/edit`, and change its lifecycle. In the Users section, attach the client by email: it is found in Clerk and listed as active. Expected: the client's `/portal` now shows this relationship's name. Credentials: Clerk keys (the attach looks the email up in Clerk).
3. **Applications and projects.** On the relationship, add a site at `/admin/relationships/[id]/applications/new` and edit it at `/admin/relationships/[id]/applications/[applicationSiteId]/edit`. Create a project at `/admin/relationships/[id]/projects/new` attached to that site, then open `/admin/relationships/[id]/projects/[projectId]` and edit it at `/admin/relationships/[id]/projects/[projectId]/edit`. Expected: both appear in `/admin/relationships/[id]/applications` and `/admin/relationships/[id]/projects`, and the active project appears for the client at `/portal/projects`. Credentials: none beyond admin.
4. **Contract templates.** Open `/admin/relationships/[id]/contracts`, create a template at `/admin/contracts/templates/new`, then edit it at `/admin/contracts/templates/[templateId]/edit`: add heading, paragraph, clause, variable, and signature blocks and one required variable (for example key `projectName`), and save. Expected: "Draft saved." Open the same edit page in a second tab, save in the first tab, then save in the second: the second shows "This template changed after you opened it" and the first tab's content is kept. Publish from `/admin/contracts/templates/[templateId]`. Credentials: none beyond admin.
5. **Contract generation.** From the published template, open `/admin/relationships/[id]/contracts/generate`. First submit with the required variable empty: the page shows "Fill in the required fields" and no contract is listed. With `S3_PRIVATE_BUCKET` empty, a complete submit shows "PDF storage is not configured" and creates nothing. With S3 configured, submit with the client's email as signer: you land on `/admin/relationships/[id]/contracts` and the contract shows status Draft and PDF Stored. In the S3 console, `contracts/<relationshipId>/<uuid>.pdf` exists and is encrypted (SSE-S3). Credentials: `AWS_REGION`, `S3_PRIVATE_BUCKET`, AWS credentials.
6. **DocuSign send, sign, and countersign.** Do the DocuSign setup above first (HMAC key, tunnel URL, redirect URI, consent). On `/admin/relationships/[id]/contracts`, click Send for signing. Expected: status Sent for signing; clicking twice quickly still creates one envelope (check the DocuSign sandbox Sent folder). The client signer gets the DocuSign email and signs at the "Client signature" line; then `DOCUSIGN_ADMIN_EMAIL` gets it and countersigns at "Admin signature". Expected after the completed notification reaches `/api/webhooks/docusign`: status Complete, and `contracts/<relationshipId>/signed-<envelopeId>.pdf` in the S3 console. The signed PDF is stored in `signedS3Key`/`signedS3Bucket`, so `s3Key` still points at the generated PDF and the contracts table offers both as downloads. In DocuSign Connect logs (Settings, Connect, Logs), the final delivery is 200; a 401 means the HMAC key is wrong or missing, a 503 means S3 is not configured, and DocuSign retries non-2xx answers. The client sees the contract at `/portal/contracts`. Credentials: every DocuSign variable, S3, and a public `NEXT_PUBLIC_APP_URL`.
7. **Payment gates.** Create a Stripe invoice or payment link in your Stripe dashboard. At `/admin/relationships/[id]/payment-gates/new`, create a gate for the project with "Required before work begins" checked and paste the https Stripe URL. Expected: the project cannot move to a started status from `/admin/relationships/[id]/projects/[projectId]/edit` while the gate is unpaid. The client sees the gate and can open the Stripe link at `/portal/payments`. Mark the gate Paid at `/admin/relationships/[id]/payment-gates/[gateId]/edit`: the project can now start. Credentials: a Stripe account (no keys in the app).
8. **Subscriptions.** With a Stripe test key, at `/admin/relationships/[id]/subscriptions/new` create a Hosting subscription for $45 monthly. Expected: it lists as Awaiting payment and the client is emailed. As the client, press Set up payment on `/portal/subscriptions` and pay with Stripe's test card 4242 4242 4242 4242. Expected: back on the page it reads Active, Renews <date>; As the client, Cancel subscription and confirm on Stripe's page. Expected: back on the page it reads Ending, with the date service continues until. As admin, Keep subscription undoes it, and Cancel at period end sets it to end again. Credentials: a Stripe test-mode secret key.
9. **Milestones and deliverables.** At `/admin/relationships/[id]/projects/[projectId]/milestones/new`, create a milestone with "Require client approval before proceeding" checked and a payment dependency. Choosing a gate that belongs to a different project shows a field error under Payment dependency. Open `/admin/relationships/[id]/projects/[projectId]/milestones/[milestoneId]` and edit at `/admin/relationships/[id]/projects/[projectId]/milestones/[milestoneId]/edit`; saving from a second, older tab shows "This milestone changed after you opened it". Add a link at `/admin/relationships/[id]/projects/[projectId]/deliverables/new`. Expected: both listed at `/admin/relationships/[id]/projects/[projectId]/milestones` and `/admin/relationships/[id]/projects/[projectId]`. Credentials: none beyond admin.
10. **Client portal.** As the client, walk `/portal`, `/portal/contracts`, `/portal/payments`, `/portal/subscriptions`, `/portal/projects`, and `/portal/projects/[projectId]`. Expected: only the attached relationship's data; the milestone from step 9 shows "Your approval is required to proceed" and approving or requesting changes records the action. Remove the client from the relationship (step 2's Users section): `/portal` falls back to the no-relationship message. Credentials: the client's Clerk login.
11. **Blog (Notes).** Posts live in the database and start empty (`20261130120000_remove_imported_notes` removes the two posts the Notes migration imported). `/blog` shows "No posts yet. Check back soon." At `/admin/notes`, click New note, fill Title, Summary and a Markdown body, open the Preview tab (it renders with the same pipeline as the public page), then Publish with When set to Publish now. Expected: the note opens at `/admin/notes/[id]/edit` with status Published and the URL slug read-only; it is listed on `/blog`, renders at `/blog/<slug>`, and appears in `/blog/feed.xml` and `/sitemap.xml`. Create a second note with When set to Schedule and a time a few minutes ahead: it shows as Scheduled under the Scheduled filter and is absent from `/blog`, the feed and the sitemap until that time, then appears on the next request with no deploy. Unpublish the first note: `/blog/<slug>` returns 404. Delete draft removes a draft; a published note must be unpublished first. Images: in the editor click Image, choose a PNG, JPEG, WebP or AVIF up to 5 MB, enter alt text and click Insert image. With `S3_PRIVATE_BUCKET` empty the row shows "Image storage is not configured" and the body is unchanged. With S3 configured, `![alt](/media/notes/<name>)` appears at the cursor, the Preview tab shows the image, and `notes/<name>` exists in the S3 console, encrypted. An SVG, or a file over 5 MB, is refused with a message. Credentials: admin login; S3 for images.

## Contract PDF downloads

`GET /api/contracts/<contractId>/download?doc=generated|signed` redirects to a
presigned URL that expires in five minutes. Authorization is server-side: a
verified admin from `ADMIN_EMAILS` may download any contract; anyone else must
hold an active `ClientUser` membership in the contract's relationship. The
caller picks only which document it wants, never an object key, and the bucket
stays private.

Requires `AWS_REGION` and `S3_PRIVATE_BUCKET`; without them the route answers
503. The IAM policy needs `s3:GetObject` on the bucket (the same permission
signed-PDF archival already needs).

Manual check, once S3 is configured:

1. As admin, open `/admin/relationships/<id>/contracts`. A contract with a
   stored PDF shows **Generated** (and **Signed** once archived) in the PDF
   column. Both download.
2. As the attached client user, open `/portal/contracts`. The same contract
   offers **Contract PDF** and, once archived, **Signed PDF**.
3. As a client user attached to a *different* relationship, request the first
   contract's download URL directly. Expected: 404, not the PDF.
4. Signed out, request the same URL. Expected: 401.
