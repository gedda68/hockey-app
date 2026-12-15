# API: admin / umpire / payments

3 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/umpire-payments/central

> GET /api/admin/umpire-payments/central?status=approved|pending|paid&associationId=…
> What the central system owes each umpire, one statement per person across every association that pays centrally.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET` |
| Query parameters | `status`, `associationId` |
| Source | `app/api/admin/umpire-payments/central/route.ts` |

## `GET | POST` /api/admin/umpire-payments/central/batches

> GET  /api/admin/umpire-payments/central/batches[?batchId=…&format=csv]   payout batches, or one batch's payment file
> POST /api/admin/umpire-payments/central/batches  { associationIds?: string[] }
>   Gathers every approved, priced, not-yet-batched central line into one payout batch (one payment per person).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET`, `fees POST` |
| Query parameters | `batchId`, `format` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/umpire-payments/central/batches/route.ts` |

## `PATCH` /api/admin/umpire-payments/central/batches/{batchId}

> PATCH /api/admin/umpire-payments/central/batches/[batchId]  { action: "mark-paid" | "cancel" }
> mark-paid: every line in the batch becomes paid and is mirrored into its association's expense ledger.
> cancel:    an open batch is released; its lines go back to waiting.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees PATCH` |
| Path parameters | `batchId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/umpire-payments/central/batches/[batchId]/route.ts` |

