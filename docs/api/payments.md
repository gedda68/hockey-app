# API: payments

4 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/payments

> Payment records — scope-aware access control enforced on every request.
>
> Scope rules (see lib/auth/scopeGuard.ts for detail):
>   super-admin          → all payments; may pass ?memberId= to narrow
>   association-admin /
>   assoc-registrar      → payments for clubs under their association
>   club-admin /
>   registrar            → payments for their club only
>   any other auth user  → their own payments only
>
> GET query params:
>   ?memberId=     narrow to a specific member (scope rules still apply)
>   ?status=       "paid" | "pending" | "refunded" | "cancelled" | etc.
>   ?seasonYear=   e.g. "2025"
>   ?search=       fuzzy member name / email search (admin callers only —
>                  ignored when scope already pins to a single memberId)
>   ?limit=        max results (default 50, cap 200)
>
> POST (create manual payment record) → requires club.fees or system.manage

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `club.fees`, `association.fees`, `system.manage` |
| Query parameters | `memberId`, `status`, `seasonYear`, `search`, `limit` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/payments/route.ts` |

## `GET | PATCH | DELETE` /api/payments/{paymentId}

> Single payment operations — all methods require authentication.
> Members may only read their own payment; mutations require club.fees or above.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `club.fees`, `association.fees`, `system.manage` |
| Path parameters | `paymentId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/payments/[paymentId]/route.ts` |

## `POST` /api/payments/{paymentId}/refund

> POST /api/payments/[paymentId]/refund
>
> Initiates a refund against a completed payment.  Supports both Stripe-gateway
> refunds and manual adjustment records (for cash / bank-transfer payments).
>
> ── Auth ──────────────────────────────────────────────────────────────────────
>   Requires club.fees, association.fees, or system.manage permission.
>   Scope-guarded: the caller must have mutation access to the payment's scope
>   (same guard as PATCH /api/payments/[paymentId]).
>
> ── Anti-nepotism ─────────────────────────────────────────────────────────────
>   `reason` is MANDATORY — an empty or missing reason is rejected with 400.
>   The reason, admin name, role, and timestamp are stored in a `refundAudit`
>   sub-document on the payment record, mirroring the fee-waiver audit trail.
>   The reason is also surfaced verbatim in the confirmation email sent to the
>   member, creating a visible paper trail.
>
> ── S

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `club.fees`, `association.fees`, `system.manage` |
| Path parameters | `paymentId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/payments/[paymentId]/refund/route.ts` |

## `GET` /api/payments/paypal/return

> GET /api/payments/paypal/return?attempt=ATT-...   where PayPal sends the payer back after approving. Takes the money,
> marks the payments paid, and sends the payer on to the page they started from.

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `attempt` |
| Source | `app/api/payments/paypal/return/route.ts` |

