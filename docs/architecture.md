# Architecture

```
browser ──HTTPS──> nginx (frontend container)
                    ├─ static files (precompressed, immutable /assets)
                    └─ /graphql, /export ──> Go API (backend container) ──> PostgreSQL
```

## Backend (`backend/`)

| Package | Role |
| --- | --- |
| `cmd/server`, `cmd/migrate` | entry points (server; migrations up/status/create) |
| `internal/app` | wiring: storage, services, middleware chain, routes (also used by integration tests) |
| `internal/config` | environment variables, checked at start-up |
| `internal/middleware` | request id, access log, recovery, security headers, CORS, CSRF header, body limit, client IP, session, stale-page check (`X-MyUta-User`) |
| `internal/session`, `internal/auth` | server-side sessions in a signed cookie; JWT and bcrypt helpers |
| `internal/graph` | GraphQL schema implementation, limits, error presenter, dataloaders |
| `internal/service` | business rules (accounts, library, takes, media, import/export) |
| `internal/storage/postgres` | SQL through Bun; tenant (user) filter on every query |
| `internal/domain`, `internal/validator`, `internal/apperror` | registries, input rules, error codes/reasons |
| `internal/ocr`, `internal/youtube`, `internal/mail` | optional external services |
| `internal/database` | connection pool and goose migrations (advisory lock) |

Errors: services return `apperror.AppError` (code + reason + field); the presenter shows those
and GraphQL validation errors, everything else is logged and masked.

## Frontend (`frontend/src/`)

| Folder | Role |
| --- | --- |
| `graphql/` | all operations; types are generated into `gql/` from `backend/schema.graphql` |
| `lib/` | Apollo client, error translation, machine registry, dates, YouTube, uploads, score card |
| `contexts/` | auth (session expiry without reloads), theme, the global player |
| `components/` | shared UI, review table and dialogs, song/artist/profile parts, layout |
| `pages/` | lazily loaded routes |
| `i18n/` | translations; each language/namespace is loaded on demand |

Lists are paginated, filtered and sorted on the server. After a mutation that changes a list,
the affected queries are refetched by name; updates of single objects come back in the
mutation result and update the normalised cache.

## Optional identity and retry boundaries

React reads Google availability through a client-header-protected POST. Only the exact OAuth callback accepts a provider GET. Both are wired in internal/app and internal/service/google.go. They share request context, Bun, the rate limiter and session manager. PostgreSQL is consulted for every session, including across replicas. A rotated cookie is issued after commit. Password proof is mandatory for password users. A nullable password argument requests consumption of a fresh Google-only session proof. A missing proof fails closed. See [Google sign-in](GOOGLE_SIGN_IN.md).

The React form keeps a request UUID in memory for an unchanged pending submission. The optional SongRefInput.requestId travels through generated Apollo and gqlgen types to LogReview. A transaction-scoped lock, payload digest and partial per-user unique index make retries converge. A changed payload cannot reuse the same ID. An intentional next take gets a fresh ID even at the same time. There is no calendar uniqueness. Deleting the take also deletes this retry record.

Imports serialize by user. A pre-import count of each normalized observation preserves repeated identical rows within one backup. Inserts run in batches of 200 inside the transaction. The snapshot costs memory proportional to existing takes. CSV is for take exchange and JSON also carries library relationships. Neither format restores login methods, sessions or account ownership.
