# End-to-end tests

`full-flow.spec.ts` drives the whole app in order: public pages, admin client
setup and invitation, projects, milestones, payments, the work-start gate,
client approvals and change requests, reminders, delete rules, cross-client
lists, contract templates, contract PDFs in S3, DocuSign signing, Notes with an
image upload, subscriptions and the contact form.

It runs against `next dev` with the dev-only Clerk stand-in
(`tests/visual/clerk-server-stub.ts`), so the admin and client identities come
from a `vh_user` cookie instead of a real sign-in. Everything else is real: the
database, S3, the DocuSign demo account, Amazon SES and Formspree.

## Run it

1. Create and migrate a dedicated database named `destinlmincy_e2e` on the
   local Postgres server. The spec empties it before every run and refuses any
   other database name.
2. Start the server (one terminal), with the URL of that database:

   ```
   DATABASE_URL=<destinlmincy_e2e url> VISUAL_AUTH_STUB=1 \
   ADMIN_EMAILS=admin@visual.test VISUAL_CLIENT_EMAIL=<client inbox> \
   NOTIFY_FROM_EMAIL="Destin Mincy <notifications@destinlmincy.com>" \
   NOTIFY_ADMIN_EMAIL=<admin inbox> NEXT_PUBLIC_APP_URL=http://localhost:3219 \
   npx next dev -p 3219
   ```

   Set the notification variables only here, never in `.env`.
3. Run the spec:

   ```
   E2E_DATABASE_URL=<destinlmincy_e2e url> E2E_CLIENT_EMAIL=<client inbox> \
   npx playwright test tests/e2e/full-flow.spec.ts
   ```

## Steps that reach real services

| Variable | Turns on | Side effect |
| --- | --- | --- |
| always | contract PDF generation, Notes image upload | objects in the private S3 bucket (`contracts/`, `notes/`) |
| `E2E_DOCUSIGN=1` | send and sign a DocuSign demo envelope | a demo envelope; DocuSign emails the admin to countersign |
| `E2E_EMAIL_READY=1` | expect notification emails to send | SES emails to the client and admin inboxes |
| `E2E_STRIPE=1` | set up payment on Stripe Checkout with the test card; the client cancels in Stripe's portal; admin keeps and cancels | a test-mode Customer and subscription (left set to end at period end) |
| `E2E_CONTACT=1` | submit the contact form | one Formspree message to the site inbox |

Without `E2E_EMAIL_READY=1` the reminder step expects SES to refuse and checks
that nothing is recorded as sent.

Locally DocuSign cannot reach the webhook (it only calls https listeners), so
the envelope is sent without one and the test uses Sync status instead.
