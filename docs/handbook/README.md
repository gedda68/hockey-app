# Handbook

Formal supporting documents. Each is written for a different reader.

| Document | For | Contents |
|---|---|---|
| [Architecture and data model](ARCHITECTURE_AND_DATA_MODEL.md) | Developers, technical reviewers | How the system fits together, tenants, access, data collections, where to find things |
| [Security and privacy](SECURITY_AND_PRIVACY.md) | Administrators, privacy officers, reviewers | What is protected and how, children's data, audit, retention, breaches, known gaps |
| [Administration and operations](ADMIN_AND_OPERATIONS_GUIDE.md) | Platform operators | Settings, deployment, scheduled jobs, backups, support, routines |
| [User guides by role](USER_GUIDES.md) | Members, coaches, umpires, administrators | Task-based guides for each role |
| [API reference](../api/README.md) | Developers | Every route, generated from the code (`npm run docs:api`) |

Keep these current: when a feature changes who can see data, a setting, or a job, update the matching document in the same pull request.
