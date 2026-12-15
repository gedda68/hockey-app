# API: admin / shop

5 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/admin/shop/{scopeType}/{scopeId}/images

> POST /api/admin/shop/{club|association}/{id}/images   multipart "file"   upload a product photo; returns { imageId }
> Photos are kept in the database (so they work on any host) and served from /api/public/shop-images/{imageId}.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees POST` |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/shop/[scopeType]/[scopeId]/images/route.ts` |

## `GET | PATCH` /api/admin/shop/{scopeType}/{scopeId}/orders

> /api/admin/shop/{club|association}/{id}/orders
>   GET [?format=csv|totals]   orders (newest first); csv is the pick list, totals is what to order from the supplier
>   PATCH { orderId, action: "paid"|"fulfilled"|"cancelled"|"refunded", method? }   refunded gives the money back (through the provider for card and PayPal)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET`, `fees PATCH` |
| Path parameters | `scopeType`, `scopeId` |
| Query parameters | `format` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/shop/[scopeType]/[scopeId]/orders/route.ts` |

## `GET | PUT` /api/admin/shop/{scopeType}/{scopeId}/postage

> /api/admin/shop/{club|association}/{id}/postage   GET   PUT { zones: [{ label, states, bands: [{ upToGrams, price }], perExtraKg }], auspost? }
> How postage is worked out from the weight of an order. With no rates set, each product's flat postage fee is used.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET`, `fees PUT` |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/shop/[scopeType]/[scopeId]/postage/route.ts` |

## `GET | POST | PUT | DELETE` /api/admin/shop/{scopeType}/{scopeId}/products

> /api/admin/shop/{club|association}/{id}/products
>   GET           every product, with what has sold and what is left
>   POST          add a product        PUT ?productId=  change one        DELETE ?productId=  switch off (kept for past orders)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET`, `fees POST`, `fees PUT`, `fees DELETE` |
| Path parameters | `scopeType`, `scopeId` |
| Query parameters | `productId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/shop/[scopeType]/[scopeId]/products/route.ts` |

## `GET | POST` /api/admin/shop/{scopeType}/{scopeId}/tickets

> /api/admin/shop/{club|association}/{id}/tickets
>   GET [?productId=]         tickets with who is in, and counts
>   POST { code, action? }    check a ticket in by its scanned QR value or code ("undo" puts a ticket back to valid)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET`, `fees POST` |
| Path parameters | `scopeType`, `scopeId` |
| Query parameters | `productId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/shop/[scopeType]/[scopeId]/tickets/route.ts` |

