# Unit 10: Clerk Subscriptions

> **Superseded for billing by Unit 18** (`18-stripe-subscriptions.md`, owner decision 2026-11-26): subscriptions are billed through Stripe and the Clerk subscription id and entitlement key were removed. The display-only decision below still holds.

## Goal

Add hosting and maintenance subscription visibility and entitlement modeling through Clerk.

## Design

Subscriptions represent ongoing service access. They are not the same as project payment gates. A client relationship can have multiple subscriptions, each optionally tied to an application/site or project.

## Implementation

### Subscription Model

- Reference Clerk subscription/customer identifiers.
- Classify service category: hosting, maintenance, other future category.
- Optionally attach subscription to application/site or project.
- Track entitlement status, current period end, canceled state, and admin override.

### Access Rules

- Default cancellation behavior: service access continues until paid period end.
- Admin override can extend or cut off access for edge cases.
- Overrides must be visible and logged.

### Decision: Display Only (Unit 17)

Subscriptions are display only; nothing is gated until the owner defines what a subscription unlocks.

- Clerk Billing in this app is per user (no Clerk organizations), so `has({ feature })` answers for the viewing user only. A second client user in the same relationship, who is not the payer, does not hold the feature.
- The portal therefore shows the relationship's own subscription record (admin-managed status and paid period end) and does not consult the viewer's Clerk plan. Every client user in the relationship sees the same state.
- The stored entitlement key stays on the record for when gating is defined. It does not change what the portal shows.

### Client/Admin UI

- Admin sees subscriptions under client relationship and related app/site/project.
- Client sees active, canceling, ended, and overridden subscription status.

## Dependencies

- Clerk auth/access.
- Client relationship core.
- Applications/sites and projects.

## Verify When Done

- [ ] Client relationship can have multiple subscriptions.
- [ ] Subscription can attach to an application/site or project.
- [ ] Cancellation keeps access until period end by default.
- [ ] Admin override changes access outcome and is visible.
- [ ] Subscription entitlement checks use trusted server-side Clerk data. (Deferred: display only since Unit 17, see the decision above. Applies once gating is defined.)
- [ ] Every client user in a relationship sees the same subscription state.
