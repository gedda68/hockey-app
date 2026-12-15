# API: webhooks

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/webhooks/stripe

> POST /api/webhooks/stripe
>
> Stripe webhook receiver.  Verifies the event signature and processes events
> to maintain payment records and role-request status in sync with Stripe.
>
> ── Security ──────────────────────────────────────────────────────────────────
>   Every request is verified with `stripe.webhooks.constructEvent()` using
>   STRIPE_WEBHOOK_SECRET.  Requests that fail verification receive a 400 and
>   are not processed.
>
> ── Audit trail ───────────────────────────────────────────────────────────────
>   Every verified event is upserted into the `stripe_events` collection
>   (keyed on `stripeEventId`) immediately after signature verification and
>   before handler dispatch.  This gives a full replay-ready log even if the
>   handler throws.  The upsert is non-fatal: a failure logs but does not
>   return 500 (Stripe would retry, creating duplicate audit entries).
>
> ── Idempotency ────────────────

| | |
|---|---|
| Access | Shared secret or signed request (own check) |
| Audit log | No |
| Source | `app/api/webhooks/stripe/route.ts` |

