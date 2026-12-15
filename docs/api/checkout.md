# API: checkout

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/checkout

> POST /api/checkout
>
> Creates a payment session for a role-request that is in `pending_payment`
> status.  The caller is redirected to the returned `url`.
>
> ── Stripe mode (PAYMENT_GATEWAY_MODE=stripe) ─────────────────────────────────
>   • Creates a Stripe Checkout Session with one line item.
>   • Returns { url: checkoutSession.url } — the caller does
>     `window.location.href = url` to hand off to Stripe-hosted checkout.
>   • On success Stripe redirects back to
>     `{APP_URL}/admin/my-registrations?payment=success`.
>   • Stripe fires `checkout.session.completed` → `/api/webhooks/stripe`
>     which writes the payment record and advances the request.
>
> ── Simulate mode (PAYMENT_GATEWAY_MODE=simulate, default in dev) ─────────────
>   • Immediately performs the same DB writes as the webhook handler would.
>   • Returns { url: "/admin/my-registrations?payment=success" } so the UI
>     redirect works ident

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/checkout/route.ts` |

