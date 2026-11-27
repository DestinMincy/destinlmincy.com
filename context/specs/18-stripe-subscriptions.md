# Unit 18: Stripe Subscriptions

## Goal

Set up and charge hosting and maintenance subscriptions from the admin
dashboard, billed by Stripe. This replaces Clerk Billing as the subscription
system (owner decision, 2026-11-26).

## Owner Decisions (2026-11-26)

1. **Card on file, auto-charged.** The client sets up payment once on
   Stripe Checkout and is charged automatically every period. Card details
   never touch this site.
2. **Price per subscription.** The admin types the amount and picks monthly or
   yearly when creating each subscription. There is no plan catalog. Currency
   is USD.
3. **Client self-service.** "Manage billing" opens Stripe's hosted billing
   portal to update the card and see invoices. **The client can cancel at any
   time** (owner rule, corrected 2026-11-26): the cancellation takes effect
   at the end of the paid period, with no proration, so the service runs
   until then. The admin can also cancel at period end, or undo a
   cancellation.
4. **Stripe replaces Clerk Billing.** The Clerk subscription id and
   entitlement key are removed. Subscriptions stay display only: nothing in
   the app is gated on them (Unit 10 decision, unchanged).

## Flow

1. The admin creates a subscription for a relationship: service (Hosting or
   Maintenance), an optional description, amount, interval, and an optional
   application/site or project. It is saved as **Awaiting payment**. Nothing
   is sent to Stripe yet.
2. Active client users are emailed: "Set up payment for <service>", with a
   link to `/portal/subscriptions`.
3. In the portal, any client user of the relationship can press **Set up
   payment**. The server:
   - creates the relationship's Stripe Customer, once, if it has none
     (email: the primary contact email, else the viewer's);
   - opens a Checkout Session in subscription mode with an inline price
     (`price_data` with `product_data`, `recurring.interval`), the customer,
     `client_reference_id` and `subscription_data.metadata` naming the
     subscription record and relationship;
   - redirects to Stripe's hosted page.
4. Back on `/portal/subscriptions?checkout=<session id>`, the server reads the
   session from Stripe and syncs the record, so the page is right without
   waiting for the webhook. The return from the billing portal
   (`?billing=updated`) re-syncs the relationship's subscriptions the same
   way (canceled ones are final and skipped). After a sync the page
   redirects to a URL that does not sync (`?billing=set-up` after Checkout,
   the bare page after the billing portal), so a refresh does not call
   Stripe again.
5. From then on the Stripe webhook keeps the record current: renewals, failed
   payments, cancellation.

## Data

- `ClientRelationship.stripeCustomerId` (unique, nullable): one Stripe
  Customer per relationship, shared by every client user.
- `SubscriptionReference` gains:
  - `description`;
  - `amountCents` and `currency` (USD);
  - `billingInterval` (`MONTH` or `YEAR`);
  - `stripeSubscriptionId` (unique);
  - `stripeCheckoutSessionId` (the open setup session);
  - `cancelAtPeriodEnd`;
  - `stripeSyncedAt`.

  It loses `clerkSubscriptionId` and `entitlementKey`.
- New status `AWAITING_PAYMENT`. Stripe status mapping:

  | Stripe | Record |
  | --- | --- |
  | `incomplete` | `AWAITING_PAYMENT` |
  | `active`, `trialing` | `ACTIVE` |
  | `past_due`, `unpaid` | `PAST_DUE` |
  | `paused` | `PAUSED` |
  | `canceled`, `incomplete_expired` | `CANCELED` |

  `currentPeriodEndsAt` is the latest `current_period_end` across the
  subscription's items, because API `2026-11-18` keeps the period on the
  items. `cancelAtPeriodEnd` is true when `cancel_at_period_end` or
  `cancel_at` is set.
- Records with no amount are **legacy**: hand-entered before this unit. They
  keep the old status and period edit form, and show no Stripe buttons. The
  client can still cancel one at any time ("Cancel subscription", with an
  inline confirm): the app sets `cancelAtPeriodEnd`, the card reads Ending
  until the period end (then Access has ended), and the admin is emailed to
  stop billing it. The admin can Keep or Cancel at period end on these too.
- **Cancel is offered for every running subscription** (`clientCancelRoute`):
  Stripe-billed ones through Stripe's cancel step, including when past due;
  legacy ones directly. Not for Awaiting payment (nothing runs or is charged
  until the client sets up payment).

## Safety Rules

- Stripe state is written only from data read back from Stripe (session,
  subscription), never from the browser.
- The webhook verifies `Stripe-Signature` with `STRIPE_WEBHOOK_SECRET` over the
  raw body and fails closed. It re-reads the subscription from Stripe instead
  of trusting the event body, so event order does not matter.
- A record is matched by `stripeSubscriptionId`, else by the metadata
  `subscriptionReferenceId`, and only when the metadata relationship matches
  the record's. A record that already holds a different subscription id is
  never overwritten: the mismatch is logged.
- **One setup at a time.** Creating a Checkout Session first checks the
  record's previous session. If that one completed, it syncs it and refuses
  a new one; if it is still open, it expires it. The new session id is
  claimed with a conditional update, so two quick clicks cannot both leave a
  session that can be paid.
- Customer creation uses an idempotency key per relationship and a
  conditional write, so concurrent setups share one Customer.
- A client can act only on records of their own relationship.
- The billing portal uses a configuration created by the app (metadata
  `app=destinlmincy`): payment method update, invoice history, and
  cancellation at period end without proration on; plan changes and
  customer updates off. A found configuration is updated to these features
  once per process.

## Admin

- **New subscription form:** service, description, amount, interval, and the
  optional site or project.
- **Subscription list.** Each row shows the service, amount and interval,
  status, and the next charge (or "Ends <date>"). The row actions depend on
  its state:

  | State | Actions |
  | --- | --- |
  | Awaiting payment | Delete (expires any open session) |
  | Stripe-backed | Sync from Stripe; Cancel at period end, or Keep subscription to undo |
  | Legacy | Edit, the old form without the Clerk fields |

- Changing the price of a live subscription is out of scope: cancel it and
  create a new one.

## Portal

| Status | What the client sees |
| --- | --- |
| Awaiting payment | The amount and interval, and **Set up payment** |
| Active | "Renews <date>"; "Billed $X monthly by card"; **Manage billing** and **Cancel subscription**, which opens Stripe's portal on that subscription's cancel step |
| Ending | "Ends <date>" and "Canceled. <Service> continues until <date>, and you won't be charged again."; **Manage billing** |
| Past due | The declined-card alert and **Update card**, which opens the billing portal |
| Canceled | "Access until <date>" while in the paid period, then "Access has ended" |

## Environment

- `STRIPE_SECRET_KEY` (already in use for the Today signal).
- `STRIPE_WEBHOOK_SECRET`, new: needed in production; locally optional.
- Webhook endpoint: `/api/webhooks/stripe`. Events:
  - `checkout.session.completed`;
  - `customer.subscription.created`, `customer.subscription.updated` and
    `customer.subscription.deleted`.

  Invoice events are not needed: a paid or failed invoice changes the
  subscription, which arrives as `customer.subscription.updated`.

## Cost

Stripe charges per payment, with no monthly fee. Card processing is 2.9% +
30¢ per charge (US cards), plus Stripe Billing's recurring-billing fee of
about 0.7% of subscription volume. See stripe.com/pricing for the current
rates. Test mode is free.

## Verify When Done

- [ ] Admin creates a subscription; it shows Awaiting payment and the client
  is emailed.
- [ ] The client completes Checkout with a Stripe test card; the record
  becomes Active with the next charge date.
- [ ] The client can cancel from the portal at any time; it shows Ending
  until the paid period ends, and the admin's Keep subscription undoes it.
- [ ] Admin Cancel at period end shows "Ends <date>" in admin and portal;
  Keep subscription undoes it.
- [ ] The webhook rejects a bad signature and syncs a signed event.
- [ ] A second Set up payment never results in two Stripe subscriptions for
  one record.
- [ ] Legacy records still display and edit.
