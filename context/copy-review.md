# Unit 17 copy review

How to use this sheet:

1. Read each row's "Current text". If it is fine, write `OK` in Decision.
2. If it is not, write the replacement text in Decision, exactly as it should appear. Keep the `{placeholders}`.
3. Hand the file back. Rows left blank are treated as not yet reviewed.

## What is in here

Every piece of user-facing copy on `unit-17-redesign` (at `0826052`) that no design board shows: the "copy written" and "confirm or replace" entries from the tracker's Open items (Unit 17), every email subject and body, and the empty states, errors, validation messages, notices, button labels, screen-reader labels and browser tab titles in the files this branch changed under `app`, `components` and `lib`.

- Text that appears word for word on a board under `design/redesign/html/` is approved already and is left out. Text built from a board sentence with live data in place of the board's example data is left out too. "Possibly on board" marks the rows where the match is uncertain.
- `{name}` marks a value filled in at run time. Everything else is quoted from the code as it stands.
- File:line points at the line that holds the start of the text. One row can list several places when the same sentence is repeated.
- Rows: Marketing site: 28. Client portal: 64. Admin: 311. Emails: 26. Sign-in: 2. Total: 431.

## Marketing site

### Work and case studies

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C001 | /work, AI agents filter, when no project matches (unreachable while that category has projects) | `No AI agent projects here yet.` | `lib/work.ts:15` |  |
| C002 | /work, Websites filter, when no project matches (unreachable while that category has projects) | `No website or web app projects here yet.` | `lib/work.ts:19` |  |
| C003 | /work, Tool setup filter, when no project matches. Reuses the board's Automation sentence with "tool setup" | `No tool setup projects here yet. Most of that work ships inside bigger builds.` | `lib/work.ts:31` |  |
| C004 | /work featured slide and /work/copper-ink, where "Visit the site" points for Copper & Ink. A fact, inferred from the board: confirm the address | `https://theolympiasalon.com` | `lib/work.ts:96` |  |
| C005 | /work/copper-ink, "What changed" placeholder. On board M04; listed because it names Tina-Marie: confirm the name | `[RESULT] A sentence from Tina-Marie, or one true number: online orders since launch, or what share of sales now happens online. Leave this section out until you have one.` | `app/(marketing)/work/copper-ink/page.tsx:102` |  |
| C006 | /work featured carousel, slide counter under the picture | `{slideNumber} of {slideCount}` | `components/marketing/work/FeaturedCarousel.tsx:120` |  |
| C007 | /work/copper-ink and /work/elatum, alt text of the lead picture (read by screen readers). Possibly on board M04, M05 | `{projectTitle} featured image` | `components/marketing/work/CaseStudy.tsx:59` |  |
| C008 | /work/copper-ink, screen-reader name of the screenshots group | `Screenshots` | `app/(marketing)/work/copper-ink/page.tsx:83` |  |
| C009 | /work/elatum, screen-reader name of the screenshot group | `Screenshot` | `app/(marketing)/work/elatum/page.tsx:91` |  |

### Notes (blog)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C010 | /blog, when no note is published | `No posts yet. Check back soon.` | `app/(marketing)/blog/page.tsx:48` |  |
| C011 | /blog, screen-reader name of the list of notes | `All notes` | `app/(marketing)/blog/page.tsx:46` |  |
| C012 | /blog, description in search results and link previews | `Writing from {siteName} on AI agents, software, and building for small business.` | `app/(marketing)/blog/page.tsx:12, 15` |  |
| C013 | /blog/feed.xml, feed title shown in RSS readers. Says "DLM Agency", not "Destin L Mincy" | `DLM Agency Blog` | `app/(marketing)/blog/feed.xml/route.ts:29` |  |
| C014 | /blog/feed.xml, feed description shown in RSS readers | `Writing from {siteName} on AI agents, software, and building for small business.` | `app/(marketing)/blog/feed.xml/route.ts:31` |  |

### Terms and Privacy

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C015 | /terms and /privacy, notice above the text (the boards show none; the spec requires the draft to be marked) | `Draft pending attorney review. Not yet in effect.` | `app/(marketing)/terms/legal-page.tsx:26` |  |
| C016 | /terms, description in search results | `Terms of service for {siteName}. Draft pending attorney review.` | `app/(marketing)/terms/page.tsx:9` |  |
| C017 | /privacy, description in search results | `Privacy policy for {siteName}. Draft pending attorney review.` | `app/(marketing)/privacy/page.tsx:9` |  |

### Search results, link previews and page chrome

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C018 | Every page, default browser tab title and link-preview title | `Destin L Mincy \| Software and AI Agency` | `lib/site.ts:4` |  |
| C019 | Every page, default description in search results and link previews | `Custom AI agents and software for small businesses. Built by one senior operator in Maryville, Tennessee.` | `lib/site.ts:6` |  |
| C020 | Company name used in page metadata | `Destin L Mincy Software and AI Agency` | `lib/site.ts:3` |  |
| C021 | Link previews, alt text of the preview image | `Destin L Mincy Software and AI Agency` | `app/layout.tsx:29` |  |
| C022 | /about, description in search results | `Destin L Mincy builds websites, web apps, automations and AI agents for small businesses in Maryville, Tennessee and the Smokies.` | `app/(marketing)/about/page.tsx:17` |  |
| C023 | /services, description in search results | `AI agents, websites and web apps, standard automation, and tool setup for small businesses around the Smokies. Every project is priced on its own.` | `app/(marketing)/services/page.tsx:72` |  |
| C024 | /contact, description in search results | `Tell me the task: an AI agent, a website or web app, an automation, or tool setup. I reply within two business days.` | `app/(marketing)/contact/page.tsx:17` |  |
| C025 | Any unknown address, browser tab title of the 404 page | `Page not found` | `app/not-found.tsx:9` |  |
| C026 | Every page, first Tab press: the skip link | `Skip to content` | `app/layout.tsx:79` |  |
| C027 | /, screen-reader name of the portal example picture | `Example of the client portal` | `app/(marketing)/page.tsx:106` |  |
| C028 | / and /contact forms and the case-study forms, label of the hidden spam-trap field (people should never see it) | `Leave this blank` | `components/marketing/home/FormspreeForm.tsx:81`<br>`components/marketing/work/CaseStudy.tsx:196` |  |

## Client portal

### Getting in (any /portal page)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C029 | /portal, signed in as an admin whose account is not attached to a client: heading | `You are signed in as an admin` | `app/portal/layout.tsx:51` |  |
| C030 | /portal, same state: body | `This account is not attached to a client relationship, so there is no portal to show. Manage clients from the admin console.` | `app/portal/layout.tsx:53` |  |
| C031 | /portal, same state: button | `Go to admin` | `app/portal/layout.tsx:58` |  |
| C032 | /portal, signed in but no client is linked, and Clerk has no email to show (P02 covers the version that names the email) | `No client is linked to that email. Sign in with the email on your proposal, or ask Destin to add this one.` | `app/portal/layout.tsx:70` |  |
| C033 | Portal header, screen-reader name of the logo link | `Portal overview` | `app/portal/layout.tsx:102` |  |

### Overview (/portal)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C034 | /portal, browser tab title | `Client Portal` | `app/portal/page.tsx:31` |  |
| C035 | /portal, when the overview data fails to load: heading | `Something went wrong.` | `components/portal/overview/OverviewPanels.tsx:120` |  |
| C036 | /portal, same state: body | `Your projects and payments did not load. Reload the page to try again, or email {email}.` | `components/portal/overview/OverviewPanels.tsx:123` |  |
| C037 | /portal, same state: button | `Reload` | `components/portal/overview/OverviewPanels.tsx:127` |  |
| C038 | /portal, greeting from 6 p.m. (the boards show morning and afternoon) | `Good evening` | `components/portal/overview/model.ts:75` |  |
| C039 | /portal, line under the greeting when exactly one thing needs the client | `{One} thing needs you. Everything else is on track.` | `components/portal/overview/model.ts:85` |  |
| C040 | /portal, same line for three or more things (P01 shows "Two things need you.") | `{Three} things need you. Everything else is on track.` | `components/portal/overview/model.ts:86` |  |
| C041 | /portal, the number words used in that line (a count above ten shows as digits) | `One, Two, Three, Four, Five, Six, Seven, Eight, Nine, Ten` | `components/portal/overview/model.ts:78` |  |
| C042 | /portal, "Your move", a payment that is due. Possibly on board P01 | `Pay {label}, {amount}` | `components/portal/overview/OverviewPanels.tsx:54` |  |
| C043 | /portal, "Last update from Destin" when the update was yesterday (P01 shows "today, {time}") | `yesterday, {time}` | `components/portal/overview/model.ts:201` |  |
| C044 | /portal, recent activity: a contract both sides have signed | `{templateName} signed by both.` | `components/portal/overview/model.ts:156` |  |
| C045 | /portal, recent activity: an approval with no approver name on record | `“{milestoneTitle}” approved.` | `components/portal/overview/model.ts:149` |  |

### Projects (/portal/projects)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C046 | /portal/projects, when the client has no active project | `No active projects at the moment.` | `app/portal/projects/page.tsx:51` |  |
| C047 | /portal/projects/{id}, milestones panel when the project has none | `No milestones yet.` | `components/portal/project/ProjectPanels.tsx:24` |  |
| C048 | /portal/projects/{id}, after the client sends a change request | `Change request sent.` | `components/portal/ApprovalForm.tsx:176` |  |
| C049 | /portal/projects/{id}, approve or request changes fails with no specific reason | `Something went wrong. Try again.` | `components/portal/ApprovalForm.tsx:70, 116`<br>`lib/portal/actions.ts:101, 162` |  |
| C050 | /portal/projects/{id}, request changes fails with no specific reason (second fallback) | `Something went wrong.` | `lib/portal/actions.ts:216` |  |
| C051 | /portal/projects/{id}, approve or request changes after the session expired | `You must be signed in.` | `lib/portal/actions.ts:20` |  |
| C052 | /portal/projects/{id}, approve or request changes on a milestone of another client | `You do not have access to this relationship.` | `lib/portal/actions.ts:25` |  |
| C053 | /portal/projects/{id}, approve or request changes on a milestone that was removed | `That milestone is no longer available.` | `lib/portal/actions.ts:47` |  |
| C054 | /portal/projects/{id}, approve or request changes on a milestone that needs no approval | `This milestone does not need your approval.` | `lib/portal/actions.ts:49` |  |
| C055 | /portal/projects/{id}, approve or request changes on a milestone already approved | `This milestone has already been approved.` | `lib/portal/actions.ts:55` |  |
| C056 | /portal/projects/{id}, approve or request changes when changes were already requested | `Changes were already requested. We are working on them.` | `lib/portal/actions.ts:57` |  |
| C057 | /portal/projects/{id}, approve or request changes on a completed milestone | `This milestone is already complete.` | `lib/portal/actions.ts:59` |  |
| C058 | /portal/projects/{id}, approve or request changes on a milestone not yet in review | `This milestone is not up for review yet.` | `lib/portal/actions.ts:61` |  |
| C059 | /portal/projects/{id}, request changes sent with an empty note | `A note explaining the requested changes is required.` | `lib/portal/actions.ts:143` |  |

### Contracts (/portal/contracts)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C060 | /portal/contracts, when the client has no contract | `No contracts on file yet.` | `app/portal/contracts/page.tsx:86` |  |
| C061 | /portal/contracts, status pill for a contract still in draft. "Draft" is on admin boards, not on P06 | `Draft` | `app/portal/contracts/page.tsx:18` |  |
| C062 | /portal/contracts, status pill for a generated contract not yet sent | `Not sent yet` | `app/portal/contracts/page.tsx:19` |  |
| C063 | /portal/contracts, status pill once the client has signed and Destin has not | `Signed by you` | `app/portal/contracts/page.tsx:21` |  |
| C064 | /portal/contracts, status pill for a voided contract | `Voided` | `app/portal/contracts/page.tsx:23` |  |
| C065 | /portal/contracts, notice after "Review and sign" when the signed-in person is not the named signer | `Only the person named as the signer can sign this contract.` | `app/portal/contracts/page.tsx:29` |  |
| C066 | /portal/contracts, notice after "Review and sign" on a contract sent before in-portal signing | `This contract was sent before in-portal signing. Use the signing link in your DocuSign email.` | `app/portal/contracts/page.tsx:33` |  |
| C067 | /portal/contracts, notice after "Review and sign" when DocuSign fails to open | `DocuSign did not open. Try again in a minute.` | `app/portal/contracts/page.tsx:37` |  |
| C068 | /portal/contracts, document name when the contract's template is missing | `Unknown` | `lib/portal/queries.ts:43, 529` |  |
| C069 | /portal/contracts, screen-reader heading of the last table column | `Actions` | `app/portal/contracts/page.tsx:97` |  |
| C070 | "Download PDF" link, when the link is malformed (shown as a raw error in the browser) | `Unknown document type.` | `app/api/contracts/[contractId]/download/route.ts:43` |  |
| C071 | "Download PDF" link, when the session expired (raw error in the browser) | `Sign in required.` | `app/api/contracts/[contractId]/download/route.ts:50` |  |
| C072 | "Download PDF" and "Review and sign" links, when the contract is missing or belongs to someone else (raw error in the browser) | `Not found.` | `app/api/contracts/[contractId]/download/route.ts:70`<br>`app/api/contracts/[contractId]/sign/route.ts:54` |  |
| C073 | "Download PDF" link, when file storage is not set up (raw error in the browser) | `Document storage is not configured.` | `app/api/contracts/[contractId]/download/route.ts:75` |  |
| C074 | "Download PDF" link, when the download cannot be prepared (raw error in the browser) | `Could not prepare the download.` | `app/api/contracts/[contractId]/download/route.ts:90` |  |

### Contract PDF (what the client downloads and signs)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C075 | Contract PDF, label under the client's signature line. DocuSign places the signature by finding this exact text, so a change must be made in `lib/docusign/client.ts:207` too | `Client signature` | `lib/pdf/contract-pdf.tsx:319` |  |
| C076 | Contract PDF, label under Destin's signature line. Same DocuSign dependency (`lib/docusign/client.ts:225`) | `Admin signature` | `lib/pdf/contract-pdf.tsx:329` |  |
| C077 | Contract PDF, heading of the signature block when the template gives none | `Signature` | `lib/pdf/contract-pdf.tsx:314` |  |
| C078 | Contract PDF, milestone list block: target line under each milestone | `Target: {targetDate}` | `lib/pdf/contract-pdf.tsx:301` |  |
| C079 | Contract PDF, footer page counter | `Page {pageNumber} of {totalPages}` | `lib/pdf/contract-pdf.tsx:375` |  |
| C080 | Contract PDF, document properties: subject | `Contract for {signerEmail}` | `lib/pdf/contract-pdf.tsx:354` |  |
| C081 | Contract PDF, document properties: author. Reads "ELATUM" on every client's contract: confirm | `ELATUM` | `lib/pdf/contract-pdf.tsx:353` |  |

### Payments (/portal/payments)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C082 | /portal/payments, when the client has no payment | `No payment records on file yet.` | `app/portal/payments/page.tsx:157` |  |
| C083 | /portal/payments, Amount column when a payment has no amount | `See invoice` | `app/portal/payments/page.tsx:179` |  |
| C084 | /portal/payments, screen-reader name of a due-payment card | `{label} is due` | `app/portal/payments/page.tsx:112` |  |

### Subscriptions (/portal/subscriptions)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C085 | /portal/subscriptions, hosting card description when the subscription is not tied to a site (P08 shows the version that names the site) | `Hosting, backups and updates.` | `app/portal/subscriptions/page.tsx:29` |  |
| C086 | /portal/subscriptions, past-due card. Differs from board P08: the decline date is left out because it is not stored | `Your card was declined. Update it to keep {service} running.` | `app/portal/subscriptions/page.tsx:154` |  |
| C087 | /portal/subscriptions, status pill when the record is active but the Clerk plan does not include the service | `Not entitled` | `app/portal/subscriptions/page.tsx:123` |  |
| C088 | /portal/subscriptions, status pill for a subscription Destin switched on by hand. On admin board A22; the client sees the same words | `Admin override` | `app/portal/subscriptions/page.tsx:40` |  |
| C089 | /portal/subscriptions, date label on a canceled subscription | `Access until` | `app/portal/subscriptions/page.tsx:168` |  |
| C090 | /portal/subscriptions, notice when the Clerk plan does not include the service | `Your billing plan does not include this service right now.` | `app/portal/subscriptions/page.tsx:55` |  |
| C091 | /portal/subscriptions, notice when a canceled subscription's paid period has ended | `Access has ended.` | `app/portal/subscriptions/page.tsx:56` |  |
| C092 | /portal/subscriptions, notice when a subscription is paused or otherwise inactive | `This service is not active.` | `app/portal/subscriptions/page.tsx:57, 184` |  |

## Admin

Only you see these. Rows that quote the same sentence in several files are merged into one row.

### Shared messages

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C093 | Any admin form, submitted after the admin session expired or by a non-admin | `You are not authorized to do that.` | `app/admin/relationships/actions.ts:23`<br>`app/admin/relationships/work-actions.ts:19`<br>`lib/contracts/actions.ts:40`<br>`lib/milestones/actions.ts:23`<br>`lib/notes/actions.ts:16`<br>`lib/notifications/reminders.ts:21`<br>`lib/payment-gates/actions.ts:22` |  |
| C094 | Contract, send and subscription actions, same state (shorter wording) | `Not authorized.` | `lib/contracts/actions.ts:541`<br>`app/admin/relationships/[id]/subscriptions/actions.ts:37, 130` |  |
| C095 | Any admin form, when saving fails for an unexpected reason | `Something went wrong while saving. Try again.` | `app/admin/relationships/actions.ts:169, 179, 223, 268, 322, 389, 436, 498, 555`<br>`app/admin/relationships/work-actions.ts:20`<br>`lib/contracts/actions.ts:41`<br>`lib/milestones/actions.ts:24`<br>`lib/notes/actions.ts:17`<br>`lib/payment-gates/actions.ts:23`<br>`components/admin/RelationshipForm.tsx:69` |  |
| C096 | New and edit subscription, when saving fails for an unexpected reason (shorter wording) | `Something went wrong. Try again.` | `app/admin/relationships/[id]/subscriptions/actions.ts:114, 186` |  |
| C097 | Any admin form on a relationship that was deleted meanwhile | `That relationship no longer exists.` | `app/admin/relationships/actions.ts:215, 261, 331`<br>`app/admin/relationships/work-actions.ts:70, 210`<br>`lib/contracts/actions.ts:394`<br>`lib/payment-gates/actions.ts:272`<br>`app/admin/relationships/[id]/subscriptions/actions.ts:92` |  |
| C098 | Save buttons while the form is being saved (site, deliverable, milestone, payment, project, subscription, template draft) | `Saving` | `components/admin/ApplicationSiteForm.tsx:157`<br>`components/admin/DeliverableForm.tsx:79`<br>`components/admin/MilestoneForm.tsx:177`<br>`components/admin/PaymentGateForm.tsx:239`<br>`components/admin/ProjectForm.tsx:225`<br>`components/admin/billing/NewSubscriptionForm.tsx:120`<br>`app/admin/relationships/[id]/subscriptions/[subId]/edit/EditSubscriptionForm.tsx:160`<br>`components/admin/ContractTemplateEditor.tsx:221, 228` |  |
| C099 | Archive buttons while archiving (relationship, site, project, template) | `Archiving` | `components/admin/ArchiveButton.tsx:65, 79` |  |
| C100 | List tables, screen-reader heading of the last column | `Actions` | `app/admin/contracts/page.tsx:53`<br>`app/admin/contracts/templates/page.tsx:65`<br>`app/admin/notes/page.tsx:88`<br>`app/admin/payments/page.tsx:69`<br>`app/admin/subscriptions/page.tsx:46`<br>`app/admin/relationships/[id]/contracts/page.tsx:102`<br>`app/admin/relationships/[id]/page.tsx:289`<br>`app/admin/relationships/[id]/subscriptions/page.tsx:80`<br>`components/admin/StructuredBlockFields.tsx:155, 234, 332` |  |
| C101 | List tables and detail panels, a cell with no value (amount, due date, start, target, renewal) | `Not set` | `app/admin/payments/page.tsx:86, 94`<br>`app/admin/projects/page.tsx:76`<br>`app/admin/subscriptions/page.tsx:73`<br>`app/admin/relationships/[id]/payment-gates/page.tsx:107, 116`<br>`app/admin/relationships/[id]/projects/page.tsx:26`<br>`app/admin/relationships/[id]/subscriptions/page.tsx:123`<br>`app/admin/relationships/[id]/projects/[projectId]/page.tsx:214, 217`<br>`app/admin/relationships/[id]/projects/[projectId]/milestones/[milestoneId]/page.tsx:247`<br>`components/admin/work/MilestoneTable.tsx:93` |  |
| C102 | Loading placeholder on a relationship's Contracts, Payments and Milestones tabs | `Loading...` | `app/admin/relationships/[id]/contracts/loading.tsx:5`<br>`app/admin/relationships/[id]/payment-gates/loading.tsx:5`<br>`app/admin/relationships/[id]/projects/[projectId]/milestones/loading.tsx:5` |  |
| C103 | Same placeholder, screen-reader name on Contracts | `Loading contracts` | `app/admin/relationships/[id]/contracts/loading.tsx:4` |  |
| C104 | Same placeholder, screen-reader name on Payments | `Loading payments` | `app/admin/relationships/[id]/payment-gates/loading.tsx:4` |  |
| C105 | Same placeholder, screen-reader name on Milestones | `Loading milestones` | `app/admin/relationships/[id]/projects/[projectId]/milestones/loading.tsx:4` |  |

### Today (/admin, A01)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C106 | /admin, "Waiting on you" when empty | `Nothing is waiting on you.` | `app/admin/page.tsx:85` |  |
| C107 | /admin, "Waiting on clients" when empty | `Nothing is waiting on clients.` | `app/admin/page.tsx:116` |  |
| C108 | /admin, "Milestones due this week" when empty | `Nothing due this week.` | `app/admin/page.tsx:212` |  |
| C109 | /admin, Signals when no Stripe key is set | `Stripe: not set up` | `app/admin/page.tsx:35` |  |
| C110 | /admin, Signals when Stripe rejects the key | `Stripe: key rejected` | `app/admin/page.tsx:36` |  |
| C111 | /admin, Signals when Stripe cannot be reached | `Stripe: could not reach Stripe` | `app/admin/page.tsx:37` |  |
| C112 | /admin, Signals before any DocuSign webhook event has arrived | `DocuSign webhook: no events yet` | `app/admin/page.tsx:242` |  |
| C113 | /admin, Signals, age of the last DocuSign event under a minute (A01 shows "2 h ago") | `just now` | `lib/admin/format.ts:33` |  |
| C114 | /admin, Signals, age under an hour | `{minutes} min ago` | `lib/admin/format.ts:34` |  |
| C115 | /admin, Signals, age of one day | `1 day ago` | `lib/admin/format.ts:38` |  |
| C116 | /admin, Signals, age of two days or more | `{days} days ago` | `lib/admin/format.ts:38` |  |
| C117 | /admin and relationship overview, step heading for an unpaid payment that is not a deposit (A01 shows "Deposit unpaid") | `{label} unpaid` | `lib/admin/steps.ts:273` |  |
| C118 | /admin, reminder line under a client wait when a reminder went out earlier today | `{Resent or Reminded} today` | `lib/reminders.ts:45` |  |
| C119 | /admin, reminder line after one reminder on an earlier day | `{Resent or Reminded} 1 time, last on {date}` | `lib/reminders.ts:46` |  |
| C120 | /admin, reminder line after several reminders | `{Resent or Reminded} {count} times, last on {date}` | `lib/reminders.ts:46` |  |
| C121 | /admin, the verb in that line: payments read "Reminded", contracts and milestones read "Resent" (the board shows it for a contract and a deposit only) | `Reminded / Resent` | `lib/admin/steps.ts:333` |  |

### Relationships list, new and edit (A02, A03, A05)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C122 | /admin/relationships, count under the title when there is exactly one | `1 client or lead` | `app/admin/relationships/page.tsx:76` |  |
| C123 | /admin/relationships, table when there are no relationships at all | `No relationships yet.` | `app/admin/relationships/page.tsx:95` |  |
| C124 | /admin/relationships, table when the filters match nothing | `No relationships match these filters.` | `app/admin/relationships/page.tsx:95` |  |
| C125 | /admin/relationships, Next step column while a contract is out for signature. Possibly on board A02 | `Sign contract` | `lib/admin/steps.ts:289` |  |
| C126 | /admin/relationships, Next step column for an unpaid payment that is not a deposit (A02 shows "Pay deposit") | `Pay {label}` | `lib/admin/steps.ts:291` |  |
| C127 | /admin/relationships, Next step column while a milestone waits on the client | `Approve “{milestoneTitle}”` | `lib/admin/steps.ts:293` |  |
| C128 | /admin/relationships/{id}/edit, browser tab title | `Edit relationship` | `app/admin/relationships/[id]/edit/page.tsx:13` |  |
| C129 | Relationship stage control, when the submitted stage is not in the list | `Pick a lifecycle state from the list.` | `app/admin/relationships/actions.ts:247` |  |

### Relationship overview (/admin/relationships/{id}, A04)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C130 | Overview, "Next steps" when nothing is waiting | `Nothing is waiting.` | `app/admin/relationships/[id]/page.tsx:132` |  |
| C131 | Overview, Projects panel when the client has no project | `No projects yet.` | `app/admin/relationships/[id]/page.tsx:176` |  |
| C132 | Overview, Projects panel, Milestones column | `{done} of {total}` | `app/admin/relationships/[id]/page.tsx:203` |  |
| C133 | Overview, activity: a client asked for changes (A04 shows the approved sentence) | `{who} requested changes on “{milestoneTitle}”.` | `lib/admin/relationship.ts:101` |  |
| C134 | Overview, activity: a payment was paid. Possibly on board A04 | `{label} paid, {amount}.` | `lib/admin/relationship.ts:115` |  |
| C135 | Overview, activity: a contract signed by the client only | `{contractName} signed by the client.` | `lib/admin/relationship.ts:127` |  |
| C136 | Overview, activity: a contract sent out | `{contractName} sent for signature.` | `lib/admin/relationship.ts:128` |  |
| C137 | Overview, activity: the oldest entry | `Relationship created.` | `lib/admin/relationship.ts:132` |  |
| C138 | Overview, activity: name used when the approver's name is not on record. On board A12 in another place | `The client` | `lib/admin/relationship.ts:94` |  |
| C139 | Overview, Invite: the email is empty | `Email is required.` | `app/admin/relationships/actions.ts:295` |  |
| C140 | Overview, Invite: the email is malformed | `Enter a valid email address.` | `app/admin/relationships/actions.ts:303` |  |
| C141 | Overview, Invite: the person is already attached to this client | `That person is already attached to this relationship.` | `app/admin/relationships/actions.ts:28` |  |
| C142 | Overview, Invite: the email was invited before and has not signed up yet | `That email already has an invitation.` | `app/admin/relationships/actions.ts:454` |  |
| C143 | Overview, Invite: Clerk cannot be reached while looking the email up | `Could not reach the account service. Try again in a moment.` | `app/admin/relationships/actions.ts:367` |  |
| C144 | Overview, Invite: Clerk refuses or fails to send the invitation | `Could not send the invitation. Try again in a moment.` | `app/admin/relationships/actions.ts:477` |  |
| C145 | Overview, Remove on a user who was already removed | `That membership was already removed or does not exist.` | `app/admin/relationships/actions.ts:562` |  |

### Sites and apps (A06, A07)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C146 | /admin/relationships/{id}/applications, add button (the board has none) | `Add site or app` | `app/admin/relationships/[id]/applications/page.tsx:55` |  |
| C147 | /admin/relationships/{id}/applications, when the client has none | `No sites or apps yet. Add the assets this relationship owns or operates, so projects can attach to them.` | `app/admin/relationships/[id]/applications/page.tsx:62` |  |
| C148 | /admin/relationships/{id}/applications/new, tab title, breadcrumb, page title and submit button | `Add site or app` | `app/admin/relationships/[id]/applications/new/page.tsx:14, 41, 43, 50` |  |
| C149 | /admin/relationships/{id}/applications/{siteId}/edit, browser tab title | `Edit site or app` | `app/admin/relationships/[id]/applications/[applicationSiteId]/edit/page.tsx:20` |  |
| C150 | Edit site or app, when the site was removed meanwhile | `That application or site no longer exists.` | `app/admin/relationships/work-actions.ts:130` |  |
| C151 | Archive site or app, when it was already archived or removed | `That application or site was already archived or does not exist.` | `app/admin/relationships/work-actions.ts:165` |  |

### Projects (A08, A09, A10, A24)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C152 | /admin/projects, when there are no projects | `No projects yet.` | `app/admin/projects/page.tsx:32` |  |
| C153 | /admin/projects/new, line under the title (page built in R4, no board) | `Pick the client this project is for.` | `app/admin/projects/new/page.tsx:36` |  |
| C154 | /admin/projects/new, when there is no relationship to pick | `Create a relationship first.` | `app/admin/projects/new/page.tsx:41` |  |
| C155 | /admin/projects/new, first entry of the Client list | `Choose a client` | `app/admin/projects/new/page.tsx:48` |  |
| C156 | /admin/projects/new, submit button. "Continue" is on the sign-up boards only | `Continue` | `app/admin/projects/new/page.tsx:58` |  |
| C157 | /admin/relationships/{id}/projects, when the client has no project | `No projects yet. Add a scoped piece of work for this relationship.` | `app/admin/relationships/[id]/projects/page.tsx:58` |  |
| C158 | /admin/relationships/{id}/projects/{projectId}/edit, browser tab title | `Edit project` | `app/admin/relationships/[id]/projects/[projectId]/edit/page.tsx:22` |  |
| C159 | Project detail, notice when one required payment is unpaid | `1 required payment is unpaid. This project cannot start until it is paid or waived.` | `app/admin/relationships/[id]/projects/[projectId]/page.tsx:109` |  |
| C160 | Project detail, notice when several required payments are unpaid | `{count} required payments are unpaid. This project cannot start until they are paid or waived.` | `app/admin/relationships/[id]/projects/[projectId]/page.tsx:110` |  |
| C161 | Project detail, Milestones panel when empty | `No milestones yet.` | `app/admin/relationships/[id]/projects/[projectId]/page.tsx:126` |  |
| C162 | Project detail, Deliverables panel when empty | `No deliverables yet.` | `app/admin/relationships/[id]/projects/[projectId]/page.tsx:149` |  |
| C163 | Project detail, Approvals row when the project has no milestone | `No milestones yet` | `app/admin/relationships/[id]/projects/[projectId]/page.tsx:32` |  |
| C164 | Project detail, Approvals row when only some milestones need approval | `{required} of {total} milestones need client approval` | `app/admin/relationships/[id]/projects/[projectId]/page.tsx:35` |  |
| C165 | New project, "new site or app" ticked while an existing one is also selected | `A new-asset project cannot attach to an existing application or site yet.` | `app/admin/relationships/work-actions.ts:220` |  |
| C166 | New project, same conflict, message on the other field | `Clear the existing application or site before selecting this option.` | `app/admin/relationships/work-actions.ts:222` |  |
| C167 | New and edit project, the selected site or app is archived or belongs to another client | `Pick an active application or site from this relationship.` | `app/admin/relationships/work-actions.ts:233, 296` |  |
| C168 | Edit project, when the project was removed meanwhile | `That project no longer exists.` | `app/admin/relationships/work-actions.ts:286` |  |
| C169 | Edit project, moving it to Active or In progress while a required payment is unpaid | `A required payment gate on this project is still unpaid. Mark it paid or waived before starting work.` | `app/admin/relationships/work-actions.ts:307` |  |
| C170 | Archive project, when it was already archived or removed | `That project was already archived or does not exist.` | `app/admin/relationships/work-actions.ts:343` |  |

### Milestones and deliverables (A11, A12, A13, A14)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C171 | /admin/relationships/{id}/projects/{projectId}/milestones, add button (the board has none). Also on project detail | `Add milestone` | `app/admin/relationships/[id]/projects/[projectId]/milestones/page.tsx:63`<br>`app/admin/relationships/[id]/projects/[projectId]/page.tsx:100` |  |
| C172 | /admin/.../milestones/new, tab title, breadcrumb and page title | `Add milestone` | `app/admin/relationships/[id]/projects/[projectId]/milestones/new/page.tsx:17, 56, 58` |  |
| C173 | /admin/.../milestones, when the project has no milestone | `No milestones yet. Milestones show the client where the project stands.` | `app/admin/relationships/[id]/projects/[projectId]/milestones/page.tsx:71` |  |
| C174 | Milestone detail, Deliverables panel when empty | `No deliverables on this milestone.` | `app/admin/relationships/[id]/projects/[projectId]/milestones/[milestoneId]/page.tsx:152` |  |
| C175 | Milestone detail, Approval history when empty | `No approvals or change requests yet.` | `app/admin/relationships/[id]/projects/[projectId]/milestones/[milestoneId]/page.tsx:206` |  |
| C176 | Milestone detail and milestone tables, Approval value when approval is off | `Not required` | `app/admin/relationships/[id]/projects/[projectId]/milestones/[milestoneId]/page.tsx:250`<br>`components/admin/work/MilestoneTable.tsx:74` |  |
| C177 | Milestone form, title is empty | `Title is required.` | `lib/milestones/actions.ts:58` |  |
| C178 | Milestone form, title is too long | `Title must be 200 characters or fewer.` | `lib/milestones/actions.ts:60` |  |
| C179 | Milestone form, the chosen payment belongs to another client or project | `Choose a payment gate from this relationship and this milestone's project.` | `lib/milestones/actions.ts:80` |  |
| C180 | Milestone form, saved after someone else changed the milestone | `This milestone changed after you opened it. Reloading discards your unsaved edits here, so copy anything you need, then reload and save again.` | `lib/milestones/actions.ts:82` |  |
| C181 | Milestone form, the project was removed meanwhile | `That project no longer exists.` | `lib/milestones/actions.ts:103` |  |
| C182 | Milestone form, the milestone was removed meanwhile | `That milestone no longer exists.` | `lib/milestones/actions.ts:110` |  |
| C183 | Deliverable form, label is empty | `Label is required.` | `lib/milestones/actions.ts:237` |  |
| C184 | Deliverable form, label is too long | `Label must be 200 characters or fewer.` | `lib/milestones/actions.ts:239` |  |
| C185 | Milestone "Nudge", email is not configured | `Email is not set up (NOTIFY_FROM_EMAIL and AWS_REGION), so nothing was sent.` | `lib/notifications/reminders.ts:28` |  |
| C186 | "Nudge" and "Send reminder", the client has no user with an active account | `No client user with an active account to email, so nothing was sent.` | `lib/notifications/reminders.ts:30` |  |
| C187 | "Nudge" and "Send reminder", the email could not be sent | `Could not send the email, so nothing was sent. Try again.` | `lib/notifications/reminders.ts:33, 59, 104` |  |
| C188 | "Nudge", the milestone was removed meanwhile | `Milestone not found.` | `lib/notifications/reminders.ts:109` |  |
| C189 | "Nudge" on a milestone that is not waiting on approval | `Only a milestone waiting on the client's approval can be nudged.` | `lib/notifications/reminders.ts:113` |  |
| C190 | "Nudge" pressed twice within 24 hours | `Already nudged in the last 24 hours. Try again tomorrow.` | `lib/notifications/reminders.ts:118` |  |
| C191 | "Nudge" sent | `Nudge sent.` | `lib/notifications/reminders.ts:132` |  |

### Contracts for a client (A15, A19, A25)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C192 | /admin/contracts, when there are no contracts | `No contracts yet.` | `app/admin/contracts/page.tsx:43` |  |
| C193 | /admin/contracts and a relationship's Contracts tab, Contract column when the template is gone | `No template` | `app/admin/contracts/page.tsx:70`<br>`app/admin/relationships/[id]/contracts/page.tsx:139` |  |
| C194 | /admin/relationships/{id}/contracts, when the client has no contract | `No contracts yet. Generate one from a published template.` | `app/admin/relationships/[id]/contracts/page.tsx:91` |  |
| C195 | Generate contract, opened with a template that is not published: heading | `Cannot generate contract` | `app/admin/relationships/[id]/contracts/generate/page.tsx:81` |  |
| C196 | Generate contract, same state: body | `Only published templates can be used to generate contracts. Publish a version first.` | `app/admin/relationships/[id]/contracts/generate/page.tsx:83` |  |
| C197 | Generate contract, same state: button back | `Back to template` | `app/admin/relationships/[id]/contracts/generate/page.tsx:95` |  |
| C198 | Generate contract, button while generating | `Generating` | `components/admin/GenerateContractForm.tsx:143` |  |
| C199 | Generate contract, no template version chosen | `Choose a published template version.` | `lib/contracts/actions.ts:382` |  |
| C200 | Generate contract, signer email is empty | `Signer email is required.` | `lib/contracts/actions.ts:383` |  |
| C201 | Generate contract, signer email is malformed | `Enter a valid signer email.` | `lib/contracts/actions.ts:384` |  |
| C202 | Generate contract, the version was unpublished or its template archived meanwhile | `That template version is not published, or its template is archived.` | `lib/contracts/actions.ts:413` |  |
| C203 | Generate contract, the template version's stored content is unreadable | `This template version cannot be used: {reason}` | `lib/contracts/actions.ts:418` |  |
| C204 | Generate contract, required fields left empty | `Fill in the required fields: {fieldNames}.` | `lib/contracts/actions.ts:426` |  |
| C205 | Generate contract, file storage is not set up | `PDF storage is not configured. Set AWS_REGION and S3_PRIVATE_BUCKET, then generate the contract again.` | `lib/contracts/actions.ts:431` |  |
| C206 | Generate contract, the PDF could not be rendered | `The contract PDF could not be generated. No contract was created.` | `lib/contracts/actions.ts:445` |  |
| C207 | Generate contract, the PDF could not be stored | `The contract PDF could not be stored in S3. Check the bucket and AWS credentials. No contract was created.` | `lib/contracts/actions.ts:458` |  |
| C208 | Contract row, pill after "Send to DocuSign" succeeds | `Sent` | `components/admin/SendToDocuSignButton.tsx:29` |  |
| C209 | Contract row, "Send to DocuSign" button while sending | `Sending` | `components/admin/SendToDocuSignButton.tsx:45` |  |
| C210 | Send to DocuSign, the admin signer email is not configured | `DOCUSIGN_ADMIN_EMAIL is not configured.` | `lib/contracts/actions.ts:548` |  |
| C211 | Send to DocuSign, the site address is not configured | `NEXT_PUBLIC_APP_URL is not configured.` | `lib/contracts/actions.ts:551` |  |
| C212 | Send, Resend, Recover send and Sync status, when the contract was removed meanwhile | `Contract not found.` | `lib/contracts/actions.ts:564, 628, 709, 776` |  |
| C213 | Send to DocuSign, pressed on a contract already sent | `Contract has already been sent to DocuSign.` | `lib/contracts/actions.ts:566` |  |
| C214 | Send to DocuSign, the contract has no stored PDF | `No PDF on file. Check the AWS_REGION and S3_PRIVATE_BUCKET configuration and create the contract again.` | `lib/contracts/actions.ts:571` |  |
| C215 | Resend, DocuSign cannot be reached | `Could not reach DocuSign, so nothing was sent. Try again.` | `lib/contracts/actions.ts:622` |  |
| C216 | Resend on a contract that is not out for signature | `Only a contract out for signature can be resent.` | `lib/contracts/actions.ts:632` |  |
| C217 | Resend pressed twice within 24 hours | `Already resent in the last 24 hours. Try again tomorrow.` | `lib/contracts/actions.ts:637` |  |
| C218 | Resend succeeded | `Resent through DocuSign.` | `lib/contracts/actions.ts:646` |  |
| C219 | Contract row, "Recover send" button (shown when a send was interrupted) | `Recover send` | `components/admin/DocuSignRecoveryButton.tsx:26` |  |
| C220 | "Recover send" button while working | `Checking DocuSign` | `components/admin/DocuSignRecoveryButton.tsx:27` |  |
| C221 | "Recover send" button, tooltip | `Check DocuSign and resolve the unfinished send` | `components/admin/DocuSignRecoveryButton.tsx:28` |  |
| C222 | Contract row, "Sync status" button (kept next to Resend; the board shows only Resend) | `Sync status` | `components/admin/DocuSignRecoveryButton.tsx:32` |  |
| C223 | "Sync status" button while working | `Syncing` | `components/admin/DocuSignRecoveryButton.tsx:33` |  |
| C224 | "Sync status" button, tooltip | `Pull the current signature status from DocuSign` | `components/admin/DocuSignRecoveryButton.tsx:34` |  |
| C225 | Recover send, DocuSign cannot be reached | `Could not reach DocuSign, so the claim was left in place. Try again.` | `lib/contracts/actions.ts:701` |  |
| C226 | Recover send on a contract with no interrupted send | `This contract is not waiting on a send. Nothing to recover.` | `lib/contracts/actions.ts:713` |  |
| C227 | Recover send while a send started in the last few minutes | `A send started recently and may still be running. Wait a few minutes, then try again.` | `lib/contracts/actions.ts:719` |  |
| C228 | Recover send, DocuSign had created the envelope | `DocuSign had created envelope {envelopeId} ({docusignStatus}). The contract now points at it.` | `lib/contracts/actions.ts:724` |  |
| C229 | Recover send, DocuSign has no envelope | `DocuSign has no envelope for this contract, so the send was cleared. You can send it again.` | `lib/contracts/actions.ts:730` |  |
| C230 | Recover send, DocuSign has more than one envelope | `DocuSign reports {count} envelopes for this contract ({envelopeIds}). Void the extras in DocuSign, then try again.` | `lib/contracts/actions.ts:735` |  |
| C231 | Sync status, DocuSign cannot be reached | `Could not reach DocuSign. Nothing was changed.` | `lib/contracts/actions.ts:768` |  |
| C232 | Sync status on a contract never sent | `This contract has not been sent to DocuSign yet.` | `lib/contracts/actions.ts:780` |  |
| C233 | Sync status while a send is unresolved | `A send is unresolved. Recover the send first.` | `lib/contracts/actions.ts:785` |  |
| C234 | Sync status, nothing to change | `Already {status}. Nothing changed.` | `lib/contracts/actions.ts:790` |  |
| C235 | Sync status, the contract status was updated | `DocuSign reports "{docusignStatus}". Contract set to {status}.` | `lib/contracts/actions.ts:795` |  |
| C236 | Sync status, DocuSign reports a status the app does not map | `DocuSign reports "{docusignStatus}", which does not change the contract status.` | `lib/contracts/actions.ts:800` |  |
| C237 | Sync status, the signed PDF was stored and the contract completed | `Signed PDF archived and the contract is complete.` | `lib/contracts/actions.ts:805` |  |
| C238 | Today "Retry" and Sync status, the signed PDF could not be stored: storage for signed PDFs is off | `Signed PDF archival is not configured.` | `lib/docusign/recovery.ts:238` |  |
| C239 | Same, another process is storing it right now | `Another delivery is archiving the signed PDF right now.` | `lib/docusign/recovery.ts:259` |  |
| C240 | Same, private storage is not set up | `Private document storage is not configured.` | `lib/docusign/recovery.ts:264` |  |
| C241 | Same, the download or upload failed | `The signed PDF could not be downloaded or stored.` | `lib/docusign/recovery.ts:269` |  |
| C242 | Contract status label for a voided contract (search results and contract lists) | `Voided` | `components/admin/contracts/format.ts:37`<br>`app/admin/search/page.tsx:22` |  |

### Contract templates (A16, A17, A18, A28)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C243 | /admin/contracts/templates, browser tab title | `Contract templates` | `app/admin/contracts/templates/page.tsx:11` |  |
| C244 | /admin/contracts/templates, when there are no templates | `No contract templates yet. Create one to start building your contract library.` | `app/admin/contracts/templates/page.tsx:52` |  |
| C245 | /admin/contracts/templates, "New template" button (the board has none; it is the only way into A16) | `New template` | `app/admin/contracts/templates/page.tsx:37` |  |
| C246 | New template, submit button | `Create template` | `components/admin/CreateContractTemplateForm.tsx:63` |  |
| C247 | New template, submit button while creating | `Creating` | `components/admin/CreateContractTemplateForm.tsx:63` |  |
| C248 | New template, name is empty | `Template name is required.` | `lib/contracts/actions.ts:74` |  |
| C249 | New template, name is too long | `Template name must be 200 characters or fewer.` | `lib/contracts/actions.ts:81` |  |
| C250 | /admin/contracts/templates/{id}, browser tab title | `Contract template` | `app/admin/contracts/templates/[templateId]/page.tsx:23` |  |
| C251 | Template detail, button on a published template with no draft | `Start new draft version` | `app/admin/contracts/templates/[templateId]/page.tsx:92` |  |
| C252 | Template detail, notice on an archived template | `This template is archived and cannot be used to generate new contracts.` | `app/admin/contracts/templates/[templateId]/page.tsx:114` |  |
| C253 | Template detail, Preview panel when no version is published | `No published version yet.` | `app/admin/contracts/templates/[templateId]/page.tsx:172` |  |
| C254 | Template detail, Preview panel when the version has no blocks | `This version has no content blocks.` | `components/admin/contracts/TemplatePreview.tsx:24` |  |
| C255 | Template detail and editor preview, milestone list block: target line under each milestone | `Target: {targetDate}` | `components/admin/contracts/TemplatePreview.tsx:124` |  |
| C256 | Archive template, when it was already archived or removed | `That template was already archived or does not exist.` | `lib/contracts/actions.ts:257` |  |
| C257 | /admin/contracts/templates/{id}/edit, browser tab title | `Edit contract template` | `app/admin/contracts/templates/[templateId]/edit/page.tsx:13` |  |
| C258 | Template editor, line under the title | `Draft v{version}. Signed contracts keep the version they were made from.` | `app/admin/contracts/templates/[templateId]/edit/page.tsx:56` |  |
| C259 | Template editor, status next to Save after a save | `Draft saved.` | `components/admin/ContractTemplateEditor.tsx:221` |  |
| C260 | Template editor, when the draft has no blocks | `No blocks yet. Choose a block type below and add it.` | `components/admin/ContractTemplateEditor.tsx:245` |  |
| C261 | Template editor, screen-reader heading of the blocks column | `Content blocks` | `components/admin/ContractTemplateEditor.tsx:242` |  |
| C262 | Template editor, label of the caption field on table, fee and milestone blocks | `Caption` | `components/admin/ContractTemplateEditor.tsx:287` |  |
| C263 | Template editor, placeholder of that caption field | `{blockType} heading shown above the rows` | `components/admin/ContractTemplateEditor.tsx:297` |  |
| C264 | Template editor, placeholder of a variable block (the double braces are literal text here, not a placeholder) | `Variable key (e.g. {{clientName}})` | `components/admin/ContractTemplateEditor.tsx:321` |  |
| C265 | Template editor, block type name in the "add block" list | `Fee/payment schedule` | `lib/contracts/types.ts:52` |  |
| C266 | Template editor, block type name in the "add block" list | `Signature placeholder` | `lib/contracts/types.ts:54` |  |
| C267 | Template editor, Variables panel when empty | `No custom variables. Add variables that contract generators will fill in per contract.` | `components/admin/ContractTemplateEditor.tsx:391` |  |
| C268 | Template editor, Add variable with an empty key | `Enter a variable key.` | `components/admin/ContractTemplateEditor.tsx:157` |  |
| C269 | Template editor, Add variable or save with a key that already exists | `The variable key "{key}" is used more than once.` | `components/admin/ContractTemplateEditor.tsx:161`<br>`lib/contracts/template-validation.ts:302` |  |
| C270 | Template editor, screen-reader name of a variable's label field | `Label for {key}` | `components/admin/ContractTemplateEditor.tsx:429` |  |
| C271 | Template editor, screen-reader name of a variable's Remove button | `Remove variable {labelOrKey}` | `components/admin/ContractTemplateEditor.tsx:450` |  |
| C272 | Template editor, table block: heading of the column list | `Columns` | `components/admin/StructuredBlockFields.tsx:111` |  |
| C273 | Template editor, table block: label of each column field and screen-reader name of its cells | `Column {number}` | `components/admin/StructuredBlockFields.tsx:116, 151, 163` |  |
| C274 | Template editor, table block: placeholder of a column field | `Header` | `components/admin/StructuredBlockFields.tsx:124` |  |
| C275 | Template editor, table block: add-column button | `Add column` | `components/admin/StructuredBlockFields.tsx:132` |  |
| C276 | Template editor, table block: remove-column button | `Remove column` | `components/admin/StructuredBlockFields.tsx:142` |  |
| C277 | Template editor, table block: screen-reader name of that button | `Remove the last table column` | `components/admin/StructuredBlockFields.tsx:140` |  |
| C278 | Template editor, table block: screen-reader name of a body cell | `{columnName}, row {number}` | `components/admin/StructuredBlockFields.tsx:170` |  |
| C279 | Template editor, table block: screen-reader name of a row's Remove button | `Remove table row {number}` | `components/admin/StructuredBlockFields.tsx:187` |  |
| C280 | Template editor, fee schedule block: screen-reader names of a row's three fields | `Label, row {number}` | `components/admin/StructuredBlockFields.tsx:246` |  |
| C281 | Same | `When, row {number}` | `components/admin/StructuredBlockFields.tsx:257` |  |
| C282 | Same | `Amount, row {number}` | `components/admin/StructuredBlockFields.tsx:268` |  |
| C283 | Template editor, fee schedule block: screen-reader name of a row's Remove button | `Remove fee schedule row {number}` | `components/admin/StructuredBlockFields.tsx:282` |  |
| C284 | Template editor, milestone list block: screen-reader names of an entry's three fields | `Title, milestone {number}` | `components/admin/StructuredBlockFields.tsx:344` |  |
| C285 | Same | `Detail, milestone {number}` | `components/admin/StructuredBlockFields.tsx:355` |  |
| C286 | Same | `Target, milestone {number}` | `components/admin/StructuredBlockFields.tsx:366` |  |
| C287 | Template editor, milestone list block: placeholder of the title field | `Discovery complete` | `components/admin/StructuredBlockFields.tsx:347` |  |
| C288 | Template editor, milestone list block: placeholder of the detail field | `What the client receives` | `components/admin/StructuredBlockFields.tsx:358` |  |
| C289 | Template editor, milestone list block: placeholder of the target field | `2 weeks after kickoff` | `components/admin/StructuredBlockFields.tsx:369` |  |
| C290 | Template editor, milestone list block: screen-reader name of an entry's Remove button | `Remove milestone {number}` | `components/admin/StructuredBlockFields.tsx:380` |  |
| C291 | Template editor, milestone list block: add button | `Add milestone` | `components/admin/StructuredBlockFields.tsx:395` |  |
| C292 | Save draft, the submitted data is malformed | `Invalid snapshot data.` | `lib/contracts/actions.ts:139` |  |
| C293 | Save draft, the draft was published meanwhile | `No draft version found. The template may have been published.` | `lib/contracts/actions.ts:165` |  |
| C294 | Save draft, someone else saved the template first | `This template changed after you opened it. Reloading discards your unsaved edits here, so copy anything you need, then reload and save again.` | `lib/contracts/actions.ts:174` |  |
| C295 | Publish, there is no draft to publish | `No unpublished draft version found.` | `lib/contracts/actions.ts:211` |  |
| C296 | Save draft, a cell or field is not text | `{field} must be text.` | `lib/contracts/template-validation.ts:35` |  |
| C297 | Save draft, a cell or field is too long | `{field} must be {max} characters or fewer.` | `lib/contracts/template-validation.ts:40` |  |
| C298 | Save draft, how a table cell, column or fee and milestone field is named inside the two messages above | `Block {position} column {number}` | `lib/contracts/template-validation.ts:80` |  |
| C299 | Same | `Block {position} row {row} cell {cell}` | `lib/contracts/template-validation.ts:105` |  |
| C300 | Same | `Block {position} fee row {number} label` | `lib/contracts/template-validation.ts:140` |  |
| C301 | Same | `Block {position} fee row {number} amount` | `lib/contracts/template-validation.ts:145` |  |
| C302 | Same | `Block {position} fee row {number} due date` | `lib/contracts/template-validation.ts:150` |  |
| C303 | Same | `Block {position} milestone {number} title` | `lib/contracts/template-validation.ts:190` |  |
| C304 | Same | `Block {position} milestone {number} detail` | `lib/contracts/template-validation.ts:195` |  |
| C305 | Same | `Block {position} milestone {number} target date` | `lib/contracts/template-validation.ts:200` |  |
| C306 | Save draft, table block problems | `Block {position} is missing its table content.` | `lib/contracts/template-validation.ts:50` |  |
| C307 | Same | `Block {position} needs at least one table column.` | `lib/contracts/template-validation.ts:56` |  |
| C308 | Same | `Block {position} may have at most {max} table columns.` | `lib/contracts/template-validation.ts:62` |  |
| C309 | Same | `Block {position} table rows could not be read.` | `lib/contracts/template-validation.ts:68` |  |
| C310 | Same | `Block {position} may have at most {max} table rows.` | `lib/contracts/template-validation.ts:74` |  |
| C311 | Same | `Block {position} row {row} could not be read.` | `lib/contracts/template-validation.ts:90` |  |
| C312 | Same | `Block {position} row {row} must have {count} cells.` | `lib/contracts/template-validation.ts:98` |  |
| C313 | Save draft, fee schedule block problems | `Block {position} is missing its fee schedule rows.` | `lib/contracts/template-validation.ts:120` |  |
| C314 | Same | `Block {position} may have at most {max} fee schedule rows.` | `lib/contracts/template-validation.ts:126` |  |
| C315 | Same | `Block {position} fee schedule row {number} could not be read.` | `lib/contracts/template-validation.ts:135` |  |
| C316 | Save draft, milestone list block problems | `Block {position} is missing its milestone entries.` | `lib/contracts/template-validation.ts:170` |  |
| C317 | Same | `Block {position} may have at most {max} milestone entries.` | `lib/contracts/template-validation.ts:176` |  |
| C318 | Same | `Block {position} milestone {number} could not be read.` | `lib/contracts/template-validation.ts:185` |  |
| C319 | Save draft, a block's data does not fit its type | `Block {position} content does not match its {type} type.` | `lib/contracts/template-validation.ts:226` |  |
| C320 | Save draft, the template content is unreadable | `The template content could not be read.` | `lib/contracts/template-validation.ts:246` |  |
| C321 | Save draft, the blocks are missing | `The template content blocks are missing.` | `lib/contracts/template-validation.ts:249` |  |
| C322 | Save draft, the variables are missing | `The template variables are missing.` | `lib/contracts/template-validation.ts:252` |  |
| C323 | Save draft, other block problems | `Block {position} could not be read.` | `lib/contracts/template-validation.ts:259` |  |
| C324 | Same | `Block {position} has an unsupported type.` | `lib/contracts/template-validation.ts:262` |  |
| C325 | Same | `Block {position} is missing its id.` | `lib/contracts/template-validation.ts:265` |  |
| C326 | Same | `Block {position} content must be text.` | `lib/contracts/template-validation.ts:268` |  |
| C327 | Save draft, variable problems | `Variable {position} could not be read.` | `lib/contracts/template-validation.ts:295` |  |
| C328 | Same | `Variable {position} needs a key.` | `lib/contracts/template-validation.ts:299` |  |
| C329 | Same | `Variable "{key}" label must be text.` | `lib/contracts/template-validation.ts:306` |  |
| C330 | Same | `Variable "{key}" required flag must be true or false.` | `lib/contracts/template-validation.ts:309` |  |

### Payments (A20, A21, A26)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C331 | /admin/payments, when there are no payments | `No payments yet.` | `app/admin/payments/page.tsx:56` |  |
| C332 | /admin/relationships/{id}/payment-gates, add button (the board has none) | `Add payment` | `app/admin/relationships/[id]/payment-gates/page.tsx:58` |  |
| C333 | /admin/relationships/{id}/payment-gates, when the client has no payment | `No payments yet. Add one to link a Stripe invoice or payment link to this client’s work.` | `app/admin/relationships/[id]/payment-gates/page.tsx:64` |  |
| C334 | /admin/relationships/{id}/payment-gates/new, tab title and page title | `New payment` | `app/admin/relationships/[id]/payment-gates/new/page.tsx:14, 51` |  |
| C335 | /admin/relationships/{id}/payment-gates/new, submit button | `Add payment` | `app/admin/relationships/[id]/payment-gates/new/page.tsx:59` |  |
| C336 | Payment form, label is empty | `Label is required.` | `lib/payment-gates/actions.ts:111` |  |
| C337 | Payment form, label is too long | `Label must be {max} characters or fewer.` | `lib/payment-gates/actions.ts:113` |  |
| C338 | Payment form, status is not in the list | `Pick a status from the list.` | `lib/payment-gates/actions.ts:117` |  |
| C339 | Payment form, payment type is not in the list | `Pick a payment type from the list.` | `lib/payment-gates/actions.ts:121` |  |
| C340 | Payment form, amount is negative or not a number | `Amount must be zero or a positive number.` | `lib/payment-gates/actions.ts:127` |  |
| C341 | Payment form, amount is too large | `Amount is too large.` | `lib/payment-gates/actions.ts:129` |  |
| C342 | Payment form, amount has more than two decimals | `Amount can have at most two decimal places.` | `lib/payment-gates/actions.ts:131` |  |
| C343 | Payment form, currency is not a three-letter code | `Currency must be a three-letter code like USD.` | `lib/payment-gates/actions.ts:136` |  |
| C344 | Payment form, due date is malformed | `Enter the due date as YYYY-MM-DD.` | `lib/payment-gates/actions.ts:140` |  |
| C345 | Payment form, Stripe URL is too long | `Stripe URL is too long.` | `lib/payment-gates/actions.ts:145` |  |
| C346 | Payment form, Stripe URL does not start with https | `Stripe URL must start with https://.` | `lib/payment-gates/actions.ts:147` |  |
| C347 | Payment form, Stripe ID is too long | `Stripe ID must be {max} characters or fewer.` | `lib/payment-gates/actions.ts:152` |  |
| C348 | Payment form, status set to Attached with no Stripe URL | `Add the Stripe invoice or payment link URL before marking this attached.` | `lib/payment-gates/actions.ts:157` |  |
| C349 | Payment form, the chosen project is archived or belongs to another client | `Pick an active project from this relationship.` | `lib/payment-gates/actions.ts:280, 348` |  |
| C350 | Payment form, the payment was removed meanwhile | `That payment gate no longer exists.` | `lib/payment-gates/actions.ts:333, 361` |  |
| C351 | Payment status change, unknown status | `Invalid status value.` | `lib/payment-gates/actions.ts:398` |  |
| C352 | Payment status change, the payment was removed meanwhile | `Payment gate not found.` | `lib/payment-gates/actions.ts:409, 425` |  |
| C353 | Payment status change to Attached with no Stripe URL | `Add a Stripe URL before marking this gate attached.` | `lib/payment-gates/actions.ts:416` |  |
| C354 | "Send reminder", the payment was removed meanwhile | `Payment not found.` | `lib/notifications/reminders.ts:64` |  |
| C355 | "Send reminder" on a payment that is not attached or has no Stripe link | `Only an attached invoice with a Stripe link can be reminded.` | `lib/notifications/reminders.ts:68` |  |
| C356 | "Send reminder" pressed twice within 24 hours | `Already reminded in the last 24 hours. Try again tomorrow.` | `lib/notifications/reminders.ts:73` |  |
| C357 | "Send reminder" sent | `Reminder sent.` | `lib/notifications/reminders.ts:84` |  |

### Subscriptions (A22, A23, A27)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C358 | /admin/subscriptions, when there are no subscriptions | `No subscriptions yet.` | `app/admin/subscriptions/page.tsx:36` |  |
| C359 | /admin/relationships/{id}/subscriptions, add button (the board has none) | `New subscription` | `app/admin/relationships/[id]/subscriptions/page.tsx:61` |  |
| C360 | /admin/relationships/{id}/subscriptions, when the client has no subscription | `No subscriptions yet. Add one to track hosting or maintenance service access.` | `app/admin/relationships/[id]/subscriptions/page.tsx:67` |  |
| C361 | /admin/relationships/{id}/subscriptions/new, tab title and page title | `New subscription` | `app/admin/relationships/[id]/subscriptions/new/page.tsx:12, 40` |  |
| C362 | New subscription, submit button | `Create subscription` | `components/admin/billing/NewSubscriptionForm.tsx:120` |  |
| C363 | Edit subscription, "Cancel subscription" button while canceling | `Canceling` | `app/admin/relationships/[id]/subscriptions/[subId]/edit/EditSubscriptionForm.tsx:177` |  |
| C364 | Subscription form, service type is empty | `Service type is required.` | `app/admin/relationships/[id]/subscriptions/actions.ts:60` |  |
| C365 | Subscription form, status is not in the list | `Invalid subscription status.` | `app/admin/relationships/[id]/subscriptions/actions.ts:67, 146` |  |
| C366 | Subscription form, period end is not a date | `Invalid date for period end.` | `app/admin/relationships/[id]/subscriptions/actions.ts:78, 157` |  |
| C367 | Edit subscription, the subscription was removed meanwhile | `Subscription not found.` | `app/admin/relationships/[id]/subscriptions/actions.ts:178` |  |

### Notes (A29, A30, A31)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C368 | /admin/notes, All tab when there are no notes | `No notes yet.` | `app/admin/notes/page.tsx:24` |  |
| C369 | /admin/notes, Drafts tab when empty | `No drafts.` | `app/admin/notes/page.tsx:25` |  |
| C370 | /admin/notes, Scheduled tab when empty | `No scheduled notes.` | `app/admin/notes/page.tsx:26` |  |
| C371 | /admin/notes, Published tab when empty | `No published notes.` | `app/admin/notes/page.tsx:27` |  |
| C372 | Note editor, left button on a published note (a draft shows "Save draft") | `Unpublish` | `app/admin/notes/NoteEditor.tsx:392` |  |
| C373 | Note editor, right button on a published note (a draft shows "Publish") | `Save changes` | `app/admin/notes/NoteEditor.tsx:401` |  |
| C374 | Note editor, label of the date field | `Publish date` | `app/admin/notes/NoteEditor.tsx:190` |  |
| C375 | Note editor, browser confirmation when deleting a draft | `Delete this draft? This cannot be undone.` | `app/admin/notes/NoteEditor.tsx:180` |  |
| C376 | Note editor, screen-reader name of the Write and Preview tabs | `Editor view` | `app/admin/notes/NoteEditor.tsx:241` |  |
| C377 | Note editor, "Saved" time under a minute (A30 shows "{n} minutes ago") | `just now` | `lib/notes/time.ts:116` |  |
| C378 | Note editor, "Saved" time of one minute | `1 minute ago` | `lib/notes/time.ts:117` |  |
| C379 | Note editor, "Saved" time of one hour | `1 hour ago` | `lib/notes/time.ts:119` |  |
| C380 | Note editor, "Saved" time of several hours | `{hours} hours ago` | `lib/notes/time.ts:119` |  |
| C381 | Note editor, neither Save draft nor Publish was submitted | `Choose Save draft or Publish.` | `lib/notes/validation.ts:122` |  |
| C382 | Note editor, title is empty | `Title is required.` | `lib/notes/validation.ts:126` |  |
| C383 | Note editor, title is too long | `Title must be {max} characters or fewer.` | `lib/notes/validation.ts:128` |  |
| C384 | Note editor, slug is empty | `Slug is required.` | `lib/notes/validation.ts:132` |  |
| C385 | Note editor, slug has other characters | `Use lowercase letters, numbers and single hyphens.` | `lib/notes/validation.ts:134` |  |
| C386 | Note editor, summary is empty | `Summary is required.` | `lib/notes/validation.ts:138` |  |
| C387 | Note editor, summary is too long | `Summary must be {max} characters or fewer.` | `lib/notes/validation.ts:140` |  |
| C388 | Note editor, Publish with an empty body | `Write the note before publishing it.` | `lib/notes/validation.ts:144` |  |
| C389 | Note editor, publish date is empty or malformed | `Enter a date and time.` | `lib/notes/validation.ts:150` |  |
| C390 | Note editor, slug changed on a published note | `The slug is locked once a note is published.` | `lib/notes/rules.ts:82` |  |
| C391 | Note editor, another note has the same slug | `Another note already uses this slug.` | `lib/notes/actions.ts:18` |  |
| C392 | Note editor, the note was removed meanwhile | `That note no longer exists.` | `lib/notes/actions.ts:19` |  |
| C393 | Note editor, saved after the note changed elsewhere | `This note changed while you were editing. Reload and try again.` | `lib/notes/actions.ts:120` |  |
| C394 | Note editor, Delete on a published note | `Only a draft can be deleted. Unpublish this note first.` | `lib/notes/actions.ts:168` |  |
| C395 | Note editor, Delete fails for an unexpected reason | `Something went wrong while deleting. Try again.` | `lib/notes/actions.ts:172` |  |
| C396 | Note editor, Preview with an empty body | `Nothing to preview.` | `lib/notes/actions.ts:185` |  |
| C397 | Note editor, Preview fails to render | `The preview could not be rendered. Try again.` | `lib/notes/actions.ts:191` |  |

### Search (/admin/search, built in R4, no board)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C398 | /admin/search, line under the title for one result | `1 result for “{query}”` | `app/admin/search/page.tsx:44` |  |
| C399 | /admin/search, line under the title for several results | `{total} results for “{query}”` | `app/admin/search/page.tsx:44` |  |
| C400 | /admin/search, label of the search field | `Client, contract or invoice` | `app/admin/search/page.tsx:52` |  |
| C401 | /admin/search, placeholder of the search field | `Name, email, template or Stripe ID` | `app/admin/search/page.tsx:60` |  |
| C402 | /admin/search, when nothing matches | `Nothing matches that search.` | `app/admin/search/page.tsx:68` |  |
| C403 | /admin/search, Relationships table column | `Contact email` | `app/admin/search/page.tsx:85, 100` |  |

## Emails

All new in R9. Each email is plain text plus an HTML copy with the same words. The body is: greeting, paragraph, link line, sign-off.

### Shared pieces

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C404 | Client emails, greeting when the client user's first name is known | `Hi {firstName},` | `lib/notifications/events.ts:122` |  |
| C405 | Client emails, greeting when no name is on record | `Hi,` | `lib/notifications/events.ts:122` |  |
| C406 | Client emails, sign-off (three emails use it) | `Destin` | `lib/notifications/events.ts:196, 279, 352` |  |
| C407 | Every email, plain-text version: how the link line is written | `{linkLabel}: {url}` | `lib/notifications/events.ts:98` |  |

### To the client: milestone ready for review

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C408 | Email sent when a milestone that needs approval enters review: subject | `Ready for your review: {milestoneTitle}` | `lib/notifications/events.ts:201` |  |
| C409 | Same email: body | `“{milestoneTitle}” on {projectName} is ready for your review. Take a look, then approve it or tell me what to change.` | `lib/notifications/events.ts:190` |  |
| C410 | Same email and the reminder below: link text | `Review it here` | `lib/notifications/events.ts:195` |  |

### To the client: milestone reminder (admin presses Nudge)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C411 | Nudge email: subject | `Reminder: {milestoneTitle} is waiting for your review` | `lib/notifications/events.ts:202` |  |
| C412 | Nudge email: body | `A quick reminder: “{milestoneTitle}” on {projectName} is still waiting for your review. Approve it or tell me what to change.` | `lib/notifications/events.ts:193` |  |

### To the client: invoice ready

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C413 | Email sent the first time a payment is attached with a Stripe link: subject | `Invoice ready: {label}` | `lib/notifications/events.ts:284` |  |
| C414 | Same email: body. `{what}` is the payment label, then amount and due date in brackets when set, for example "Deposit ($2,500.00, due Nov 21)" | `Your invoice for {what} is ready. You can pay it from your portal.` | `lib/notifications/events.ts:276` |  |
| C415 | Same email and the reminder below: how the due date is written inside `{what}` | `due {date}` | `lib/notifications/events.ts:269` |  |
| C416 | Same email and the reminder below: link text | `Pay it here` | `lib/notifications/events.ts:278` |  |

### To the client: invoice reminder (admin presses Send reminder)

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C417 | Reminder email: subject | `Reminder: {label} is still open` | `lib/notifications/events.ts:285` |  |
| C418 | Reminder email: body | `A quick reminder: your invoice for {what} is still open. You can pay it from your portal.` | `lib/notifications/events.ts:277` |  |

### To the client: contract ready to sign

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C419 | Email sent when a contract first goes out through DocuSign: subject | `Ready to sign: {templateName}` | `lib/notifications/events.ts:345` |  |
| C420 | Same email: body | `Your contract, {templateName}, is ready to sign. You can read and sign it in your portal. DocuSign also emails the signer a link.` | `lib/notifications/events.ts:349` |  |
| C421 | Same email: link text | `Open your contracts` | `lib/notifications/events.ts:351` |  |
| C422 | Same email: the name used when the contract's template is missing | `Contract` | `lib/notifications/events.ts:342` |  |
| C423 | DocuSign's own signing email to the signer: subject (cut at 100 characters). The rest of that email is DocuSign's wording | `Please sign: {templateName}` | `lib/docusign/client.ts:237` |  |

### To Destin: the client approved a milestone

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C424 | Email to NOTIFY_ADMIN_EMAIL when a client approves: subject | `Approved: {milestoneTitle} ({clientName})` | `lib/notifications/events.ts:399` |  |
| C425 | Same email: body (no greeting, no sign-off) | `{actor} approved “{milestoneTitle}” ({projectName}, {clientName}).` | `lib/notifications/events.ts:405` |  |
| C426 | Same email and the one below: the name used when the client user's name is not on record | `The client` | `lib/notifications/events.ts:391` |  |
| C427 | Same email and the one below: link text | `Open the milestone` | `lib/notifications/events.ts:410` |  |

### To Destin: the client asked for changes

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C428 | Email to NOTIFY_ADMIN_EMAIL when a client requests changes: subject | `Changes requested: {milestoneTitle} ({clientName})` | `lib/notifications/events.ts:400` |  |
| C429 | Same email: body. " Their note:" is added only when the client wrote a note; the note follows as a quote | `{actor} asked for changes on “{milestoneTitle}” ({projectName}, {clientName}). Their note:` | `lib/notifications/events.ts:406` |  |

## Sign-in

The headings and intro lines on /sign-in and /sign-up are on boards M12 and M13. The form itself is Clerk's and its wording is set in the Clerk dashboard, not in this repository (see the notes at the end).

| ID | Where the owner sees it | Current text | File:line | Decision |
| --- | --- | --- | --- | --- |
| C430 | /sign-in, browser tab title | `Sign In` | `app/(marketing)/sign-in/[[...sign-in]]/page.tsx:9` |  |
| C431 | /sign-up, browser tab title | `Sign Up` | `app/(marketing)/sign-up/[[...sign-up]]/page.tsx:9` |  |

## Em dash and en dash check

None found. Searched every `.ts`, `.tsx`, `.md`, `.json` and `.sql` file under `app`, `components`, `lib` and `prisma` for the em dash, the en dash, their HTML entities and their `\u` escapes. The only hit is a code comment (`app/api/webhooks/docusign/route.ts:143`), which no one sees. The email test suite also asserts that no subject or body contains either dash (`__tests__/lib/notifications/events.test.ts:367`).

Not covered by this check: note bodies and contract template text stored in the database, and Clerk's own wording.

## Notes

Copy the owner sees that is not in this repository:

- /sign-in and /sign-up: the form is Clerk's. The Clerk instance has Apple, Facebook and Google sign-in enabled, so three provider buttons show where boards M12 and M13 show only "Continue with Google". Clerk's sign-up button reads "Continue"; the board reads "Create account". Both are changed in the Clerk dashboard or through Clerk localization.
- The DocuSign signing email: only its subject is ours (in Emails). The body is DocuSign's.
- Notes (blog) posts live in the database. The tracker records one difference from the boards: the description of "agents-as-a-service-explained" ends "how DLM Agency builds them" where board M08 reads "how they get built".
- The Olympia slide art shows "Book Now" buttons although the salon takes no online bookings. It is stand-in art, already listed for replacement.

Left out on purpose:

- Messages written only to the server log, and errors thrown for missing configuration. Visitors and clients never see them.
- The DocuSign webhook's replies (`app/api/webhooks/docusign/route.ts`). Only DocuSign reads them.
- `app/admin/relationships/[id]/applications/actions.ts` and `app/admin/relationships/[id]/projects/actions.ts`. Nothing imports them; the forms use `app/admin/relationships/work-actions.ts`. Their messages never reach the screen.
- "Home" in `lib/site.ts:21`. The `navItems` list it belongs to is not used anywhere.
- Features the tracker lists as left out for lack of data (for example "Next update by Friday"). There is no text to review.
