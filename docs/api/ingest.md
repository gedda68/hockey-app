# API: ingest

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/ingest/match-suggestions

> POST /api/ingest/match-suggestions
> An outside service (video analysis, a live data provider) proposes match events. They are stored as "proposed"
> and only appear to the scorer, who confirms or rejects each one. Nothing here touches the match itself.
> Safe to send twice: a suggestion is identified by (fixture, source, externalId).

| | |
|---|---|
| Access | Public (no sign-in) |
| Body validated by | `IngestSchema` |
| Audit log | No |
| Source | `app/api/ingest/match-suggestions/route.ts` |

