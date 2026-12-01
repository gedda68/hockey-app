# Payments gateway (Epic J3)

## Mode

`lib/payments/paymentGateway.ts` reads **`PAYMENT_GATEWAY_MODE`**:

| Value | Behaviour |
|-------|-----------|
| `simulate` | Members may call **`POST /api/member/payments/simulate`** to mark demo/test items paid (same DB writes as today’s dev flow). |
| `stripe` | Simulate endpoint returns **403** — use Stripe Checkout / Payment Element + webhooks to create/update `payments` and related records (integrate in your deployment). |
| `none` | Simulate disabled; use when no self-service payment path is exposed yet. |

**Default:** `simulate` when `NODE_ENV=development`, otherwise **`none`** (dummy payments off in production until you set an explicit mode).

## Consistency

- All products (registration fees, role-request fees, tournament allocations) should converge on the same **`payments`** collection and statuses once Stripe is wired.
- After a real charge succeeds, perform the **same updates** that `simulate` does today (payment status, role-request advancement, etc.) from a **verified webhook** only.

## Paying by card, PayPal, PayID, bank transfer or cash (shared checkout)

Everything that becomes a record in `payments` (fees, shop orders, event tickets) can be paid the same way:

| Method | How it works | Needs |
|--------|--------------|-------|
| Card | Stripe Checkout; the verified webhook (`checkout.session.completed`, metadata `kind=payments`) marks the payments paid after checking the amount | `PAYMENT_GATEWAY_MODE=stripe`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` |
| PayPal | PayPal Orders v2; the payer returns to `/api/payments/paypal/return`, which captures and checks the amount | `PAYMENT_GATEWAY_MODE=stripe` (live providers), `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_ENV=live` (default sandbox) |
| PayID, bank transfer, cash | The payer is shown the organisation's details and a reference; the treasurer marks it paid in Books, Payments | The organisation fills in Books, Ways to pay |

- Members pay from My Fees (`/api/member/payments/checkout`). People without an account pay from the link in their shop order email (`/shop-order/{orderId}?t=...`).
- `PAYMENT_GATEWAY_MODE=simulate` (and every training site) offers a pretend card that settles instantly; `none` offers only PayID, transfer and cash.
- Card and PayPal money goes to the platform's Stripe / PayPal account. Paying clubs out of it is not automated; per-club Stripe Connect would be the next step.

### Refunds
Treasurers refund all or part of a payment in Books, Payments (or an order in Shop). Card and PayPal refunds go back through the provider; for cash, PayID and transfer the app records the refund and the treasurer pays the person back. A refund shows in the books as a negative line on the day it was made, so earlier periods are not changed. A full refund of a shop order closes it and puts the stock back.
