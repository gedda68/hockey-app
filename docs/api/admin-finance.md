# API: admin / finance

10 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | PUT` /api/admin/finance/{scopeType}/{scopeId}/budget

> /api/admin/finance/{club|association}/{id}/budget   GET ?year=   PUT { year, lines: [{ categoryId, amountCents }] }
> The year's budget, in dollars excluding GST per category.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET`, `fees PUT` |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/finance/[scopeType]/[scopeId]/budget/route.ts` |

## `GET | POST` /api/admin/finance/{scopeType}/{scopeId}/credit-notes

> /api/admin/finance/{club|association}/{id}/credit-notes
>   GET                                           credit notes this organisation has issued
>   POST { action:"issue", memberId, amountCents, reason, paymentId? }
>   POST { action:"void", creditNoteId, reason }  (only while nothing has been taken off it)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET`, `fees POST` |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/finance/[scopeType]/[scopeId]/credit-notes/route.ts` |

## `GET | POST | DELETE` /api/admin/finance/{scopeType}/{scopeId}/entries

> /api/admin/finance/{club|association}/{id}/entries
>   GET ?year=   the year's transactions from every source, newest first (only "manual" ones can be voided)
>   POST         add income or an expense by hand
>   DELETE ?entryId=  void a manual entry (it stays on record, and drops out of the reports)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET`, `fees POST`, `fees DELETE` |
| Path parameters | `scopeType`, `scopeId` |
| Query parameters | `entryId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/finance/[scopeType]/[scopeId]/entries/route.ts` |

## `GET | PATCH` /api/admin/finance/{scopeType}/{scopeId}/fines

> /api/admin/finance/association/{id}/fines
>   GET                                       the fines this association has issued and the fines it has been billed, with totals
>   PATCH { invoiceId, action: "paid"|"waived", paidDate?, note? }   the issuer records payment (cash is booked then) or waives it

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET`, `fees PATCH` |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/finance/[scopeType]/[scopeId]/fines/route.ts` |

## `GET | POST | PATCH` /api/admin/finance/{scopeType}/{scopeId}/paid-services

> /api/admin/finance/{club|association}/{id}/paid-services
>   GET                                   the services this organisation owes or has paid for
>   POST  { payeePersonId, kind, description, amountCents, serviceDate }   record work to be paid for
>   PATCH { serviceLineId, status: "approved"|"paid"|"cancelled" }

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET`, `fees POST`, `fees PATCH` |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/finance/[scopeType]/[scopeId]/paid-services/route.ts` |

## `GET` /api/admin/finance/{scopeType}/{scopeId}/paid-services/people

> GET /api/admin/finance/{club|association}/{id}/paid-services/people?q=sam
> Finds people this organisation could pay: its own members (a club's, or an association's clubs') and, for an
> association, the officials on its register. Returns the id to record the work against.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET` |
| Path parameters | `scopeType`, `scopeId` |
| Query parameters | `q` |
| Source | `app/api/admin/finance/[scopeType]/[scopeId]/paid-services/people/route.ts` |

## `GET | PUT` /api/admin/finance/{scopeType}/{scopeId}/payment-settings

> /api/admin/finance/{club|association}/{id}/payment-settings   GET   PUT { stripe, paypal, other, payid, transfer, cash }
> How this organisation gets paid. Card and PayPal use the platform's providers but pay into the organisation's own
> Stripe Connect account / PayPal business account when set; PayID, bank transfer, cash and "other" are the organisation's own.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET`, `fees PUT` |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/finance/[scopeType]/[scopeId]/payment-settings/route.ts` |

## `GET | POST` /api/admin/finance/{scopeType}/{scopeId}/payments

> /api/admin/finance/{club|association}/{id}/payments
>   GET                 payments waiting to be confirmed (PayID, transfer, cash) and recent paid ones that can be refunded
>   POST { paymentId, action: "paid", method? }                      confirm money received
>   POST { paymentId, action: "refund", amountCents?, reason? }      refund all or part; card and PayPal go back through the provider

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET`, `fees POST` |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/finance/[scopeType]/[scopeId]/payments/route.ts` |

## `POST` /api/admin/finance/{scopeType}/{scopeId}/reconcile

> POST /api/admin/finance/{club|association}/{id}/reconcile
>   { csv }                                  match a bank statement or Stripe payout file to payments; nothing is changed
>   { csv, confirm: true, paymentIds: [] }   also mark the chosen waiting payments (matched by the file) as paid

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees POST` |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/finance/[scopeType]/[scopeId]/reconcile/route.ts` |

## `GET` /api/admin/finance/{scopeType}/{scopeId}/report

> GET /api/admin/finance/{club|association}/{id}/report?year=2026[&format=xero|transactions]
> Profit and loss against budget, GST and BAS figures for a financial year; or the Xero statement / full transactions CSV.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET` |
| Path parameters | `scopeType`, `scopeId` |
| Query parameters | `format` |
| Source | `app/api/admin/finance/[scopeType]/[scopeId]/report/route.ts` |

