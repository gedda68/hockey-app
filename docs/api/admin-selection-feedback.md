# API: admin / selection / feedback

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | PUT` /api/admin/selection-feedback

> /api/admin/selection-feedback
>   GET ?view=mine          feedback for me or my children, only for published squads where the chair switched feedback on
>   GET ?windowId=          the panel and window administrators: who isn't selected, and feedback written so far
>   PUT { windowId, nominationId, text }   chair or a panel member writes (or edits) feedback for an unselected player

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams PUT` |
| Query parameters | `windowId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/selection-feedback/route.ts` |

