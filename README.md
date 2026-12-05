# book-search

A MERN application for searching a catalogue of 100,000+ books by title. Type a prefix,
get matching books 12 at a time, and scroll through results with cursor-based server-side
pagination.

![Book search screenshot 1](screenshots/book_search_1.png)

![Book search screenshot 2](screenshots/book_search_2.png)

![Book search screenshot 3: exact title match](screenshots/book_search_3.png)

_Screenshots show the original UI; the rewritten client keeps the same search-and-paginate flow._

## Contents

- [Architecture](#architecture)
- [API reference](#api-reference)
- [Configuration](#configuration)
- [Local development](#local-development)
- [Docker Compose quickstart](#docker-compose-quickstart)
- [Seeding and migrations](#seeding-and-migrations)
- [Testing and CI](#testing-and-ci)
- [Search design](#search-design)
- [Caching](#caching)
- [Security](#security)
- [Security notice: leaked credentials](#security-notice-leaked-credentials)
- [Roadmap](#roadmap)

## Architecture

```
Browser (React 18 SPA, built with Vite)
   |
   v
nginx (client container)  -- serves static assets, proxies /api/* and /healthz
   |
   v
Express API (server container, Node 20)
   |-- Redis (response cache; falls back to an in-process LRU if REDIS_URL is unset)
   v
MongoDB (replica set; reads use readPreference=secondaryPreferred)
```

| Layer    | Technology                                                                |
| -------- | ------------------------------------------------------------------------- |
| Frontend | React 18, Vite, Vitest + React Testing Library                            |
| Web tier | nginx (SPA fallback, immutable asset caching, gzip, security headers)     |
| Backend  | Node.js 20, Express, Mongoose 8, helmet, express-rate-limit, pino logging |
| Cache    | Redis 7 (optional)                                                        |
| Database | MongoDB 7 / MongoDB Atlas                                                 |

Reads go to secondaries when available (`secondaryPreferred`), which spreads concurrent
search traffic across replica-set members and falls back to the primary when no secondary
is reachable. Writes always go to the primary.

## API reference

All responses are JSON. Every non-2xx response has the same shape:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "q must be 1-100 characters" } }
```

| Code               | Status | Meaning                                    |
| ------------------ | ------ | ------------------------------------------ |
| `VALIDATION_ERROR` | 400    | Bad query/body parameter or invalid cursor |
| `UNAUTHORIZED`     | 401    | Missing or wrong `x-api-key` on a write    |
| `NOT_FOUND`        | 404    | Unknown route                              |
| `CONFLICT`         | 409    | Duplicate `isbn`                           |
| `PAYLOAD_TOO_LARGE`| 413    | Request body over 10 kB                    |
| `RATE_LIMITED`     | 429    | Too many requests                          |
| `INTERNAL`         | 500    | Unexpected server error                    |
| `WRITES_DISABLED`  | 503    | `API_KEY` is not configured on the server  |
| `NOT_READY`        | 503    | MongoDB is not connected (`/readyz`)       |

### `GET /api/v1/books`

Case-insensitive prefix search on the book name.

| Param    | Required | Description                                      |
| -------- | -------- | ------------------------------------------------ |
| `q`      | yes      | Search prefix, trimmed, 1-100 characters         |
| `limit`  | no       | Page size, integer 1-50, default 12              |
| `cursor` | no       | Opaque `nextCursor` value from the previous page |

Results are sorted by lower-cased book name, then by id. There is no total count.

```bash
curl 'http://localhost:8080/api/v1/books?q=harry&limit=12'
```

```json
{
  "items": [{ "id": "65f0c0ffee...", "bookName": "Harry Potter", "authorName": "J. K. Rowling" }],
  "nextCursor": "eyJuIjoiaGFycnkgcG90dGVyIiwiaSI6IjY1ZjAuLi4ifQ"
}
```

`nextCursor` is `null` on the last page. Responses carry
`Cache-Control: public, max-age=<CACHE_TTL_SECONDS>`.

### `POST /api/v1/books`

Creates a book. Requires the `x-api-key` header (compared in constant time).

```bash
curl -X POST http://localhost:8080/api/v1/books \
  -H 'content-type: application/json' \
  -H "x-api-key: $API_KEY" \
  -d '{"bookName":"Dune","authorName":"Frank Herbert","isbn":"9780441013593"}'
```

Body: `bookName` (string, 1-300), `authorName` (string, 1-200), `isbn` (optional string).
Returns `201` with the created item. Book names are not unique; a duplicate `isbn` returns `409`.

### Health

- `GET /healthz`: liveness, `200 {"status":"ok"}`, does not touch the database.
- `GET /readyz`: readiness, `200` when MongoDB is connected, otherwise `503 NOT_READY`.

## Configuration

### Server (`server/.env`, see `server/.env.example`)

Configuration is validated at startup; the process exits with a clear message if it is invalid.

| Variable                | Required | Default                 | Description                                                   |
| ----------------------- | -------- | ----------------------- | ------------------------------------------------------------- |
| `MONGO_URI`             | yes      | (none)                  | MongoDB connection string. Never commit it.                   |
| `PORT`                  | no       | `3002`                  | HTTP port                                                     |
| `CORS_ORIGINS`          | no       | `http://localhost:5173` | Comma-separated list of allowed browser origins               |
| `API_KEY`               | no\*     | (none)                  | Secret for `POST /api/v1/books`. If unset, writes return 503. |
| `REDIS_URL`             | no       | (none)                  | Redis URL. If unset, an in-process LRU cache is used.         |
| `CACHE_TTL_SECONDS`     | no       | `60`                    | Search cache TTL and `Cache-Control` max-age                  |
| `MONGO_READ_PREFERENCE` | no       | `secondaryPreferred`    | Read preference for queries                                   |
| `LOG_LEVEL`             | no       | `info`                  | pino log level                                                |
| `NODE_ENV`              | no       | (none)                  | `production` in containers                                    |
| `RATE_LIMIT_WINDOW_MS`  | no       | `60000`                 | Rate-limit window                                             |
| `RATE_LIMIT_MAX`        | no       | `120`                   | Max requests per IP per window                                |
| `TRUST_PROXY`           | no       | `1`                     | Express `trust proxy` hops (1 behind nginx; needed for per-client rate limits) |

\* Required if you want to add books.

### Client (`client/.env`, see `client/.env.example`)

| Variable       | Default | Description                                                                                               |
| -------------- | ------- | --------------------------------------------------------------------------------------------------------- |
| `VITE_API_URL` | `""`    | API base URL. Empty means same origin: the Vite dev server and nginx both proxy `/api` to the API server. |

### Docker Compose (`.env` at the repo root, see `.env.example`)

`API_KEY` is required; the other server variables above can be overridden there too.
`MONGO_URI` and `REDIS_URL` are set by `docker-compose.yml` to point at the bundled services.

## Local development

Prerequisites: Node.js 20 (`nvm use` reads `.nvmrc`) and a MongoDB instance (local, Docker,
or Atlas). Redis is optional.

```bash
# API
cd server
cp .env.example .env        # set MONGO_URI, API_KEY, ...
npm ci
npm run migrate             # backfill bookNameLower + indexes on existing data (idempotent)
npm run seed                # optional: load sample data
npm run dev                 # http://localhost:3002 (node --watch)

# Web app (second terminal)
cd client
npm ci
npm run dev                 # http://localhost:5173, proxies /api -> http://localhost:3002
```

Need a throwaway database? `docker run -d -p 27017:27017 mongo:7` and set
`MONGO_URI=mongodb://localhost:27017/booksearch`.

## Docker Compose quickstart

```bash
cp .env.example .env
# edit .env and set API_KEY (e.g. openssl rand -hex 32)
docker compose up --build -d
docker compose exec server npm run seed   # optional: load sample books
open http://localhost:8080
```

Services: `mongo` (mongo:7, data in the `mongo-data` named volume), `redis` (redis:7-alpine),
`server` (API, not published to the host), and `client` (nginx on port 8080 proxying `/api/`
and `/healthz` to the API). Containers start in dependency order once health checks pass.
Images run as non-root users and include `HEALTHCHECK`s.

Tear down with `docker compose down` (add `-v` to delete the database volume).

## Seeding and migrations

These scripts replace the old approach of calling the API once per book from a Python loop.

- `npm run seed` (in `server/`): inserts generated books with batched `insertMany`. The
  count comes from `--count=N`, a bare number argument, or `SEED_COUNT` (default 100,000).
  Also supports `--batch-size=N` and `--drop`. Example: `npm run seed -- --count=500000`.
- `npm run migrate` (in `server/`): backfills the normalized `bookNameLower` field on
  existing documents in batches. It is idempotent, so it is safe to re-run. It then syncs indexes, which drops the old unique
  `bookName_1` index (skip with `--no-sync-indexes`). Run it once
  against any database created by an earlier version of this app.

## Testing and CI

```bash
cd server && npm test   # Jest + Supertest against mongodb-memory-server (no external DB needed)
cd client && npm test   # Vitest + React Testing Library
npm run lint            # ESLint, in either package
```

GitHub Actions (`.github/workflows/ci.yml`) runs on every push to `main` and every pull
request, for both packages: `npm ci`, `npm audit --omit=dev --audit-level=high`, lint, tests,
and the client production build. It then builds both Docker images (without pushing) and
validates `docker-compose.yml`. CodeQL scans the JavaScript weekly and on PRs, and Dependabot
keeps npm packages, base images and Actions up to date.

## Search design

**Index-backed prefix search.** Each book stores a normalized `bookNameLower` field with an
ascending index. A query for `q` becomes an anchored, regex-escaped prefix match
(`{ bookNameLower: /^<escaped q lower-cased>/ }`). MongoDB turns an anchored,
case-sensitive prefix regex into an index range scan, so the cost depends on the number of
matching keys read, not the collection size.

**Why not an unanchored or case-insensitive regex?** `/harry/i` or `/.*harry/` cannot use the
index bounds and forces a scan of every key or document: fine at 1,000 books, slow at 100,000,
and a denial-of-service vector at scale. User input is always regex-escaped so characters such
as `.*` or `(` are treated literally and cannot cause catastrophic backtracking.

**Keyset pagination.** Results are sorted by `(bookNameLower, _id)`. The `nextCursor` encodes
the last row's sort key, and the next page queries for rows after it. Unlike `skip`/`limit`
(used by the previous `mongoose-paginate` version), the cost of page N does not grow with N,
and pages stay stable when books are inserted concurrently. The trade-off is that there is
no total count and no jumping to an arbitrary page number.

**Upgrade path: Atlas Search.** Prefix search does not handle typos, word-in-the-middle
matches, stemming or relevance ranking. The search logic is isolated in a small service
module in the server, so it can be replaced by a MongoDB Atlas Search (`$search` with
`autocomplete`) implementation without changing the HTTP API.

## Caching

- **Server:** search responses are cached by normalized `(q, limit, cursor)` in Redis when
  `REDIS_URL` is set, otherwise in an in-process LRU with a TTL. TTL is `CACHE_TTL_SECONDS`
  (default 60s). Writes are not visible in cached pages until the TTL expires, which is an
  acceptable staleness window for a catalogue.
- **HTTP:** search responses send `Cache-Control: public, max-age=<TTL>`, so browsers and CDNs
  can cache them too.
- **Static assets:** nginx serves Vite's fingerprinted `/assets/*` files with
  `Cache-Control: public, max-age=31536000, immutable`, and `index.html` with `no-cache` so new
  deployments are picked up immediately.

## Security

- **Writes need an API key.** `POST /api/v1/books` requires `x-api-key`, compared in constant
  time. With no `API_KEY` configured, writes are disabled (503) rather than open.
- **Rate limiting** per client IP (`RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX`), returning 429.
- **helmet** sets secure HTTP headers on the API; nginx adds CSP, `X-Frame-Options`,
  `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy` on the SPA.
- **Strict CORS** allow-list via `CORS_ORIGINS`.
- **Input validation** on every query and body parameter; request bodies are size-limited.
- **No secrets in code.** All credentials come from environment variables; `.env` files are
  gitignored and only `.env.example` files are committed.
- **Containers** run as non-root users, with production-only dependencies in the API image.

## Security notice: leaked credentials

Earlier commits of this repository contained a hard-coded MongoDB Atlas connection string,
including a username and password, in the server configuration. Removing it from the current
code does **not** remove it from git history, so it should be treated as compromised.

If you operate that Atlas cluster:

1. **Rotate now.** In Atlas, delete or change the password of the exposed database user, and
   review _Network Access_ so the cluster is not open to `0.0.0.0/0`. Check the Atlas activity
   and access logs for unexpected use.
2. **Use the new credentials only via environment variables** (`MONGO_URI`), never in code.
3. **Optionally purge history.** Rotation is what actually protects you; purging only reduces
   exposure. With [git filter-repo](https://github.com/newren/git-filter-repo):

   ```bash
   # In a fresh mirror clone; this rewrites history for everyone
   git filter-repo --replace-text replacements.txt   # file lists the old secret ==> ***REMOVED***
   git push --force --mirror
   ```

   Then ask collaborators to re-clone, and ask GitHub Support to purge cached views if needed.
   Forks and existing clones keep the old history.

Consider enabling GitHub secret scanning and push protection on the repository.

## Roadmap

- **TypeScript** for both packages, with shared API types.
- **Atlas Search** (`autocomplete` + fuzzy matching) behind the existing search service.
- **OpenTelemetry tracing** across nginx, Express, Redis and MongoDB.
- **Prometheus metrics** (`/metrics`: request latency, cache hit ratio, Mongo pool stats).
- **Git LFS** for the images in `screenshots/` to keep clones small.

## References

- [books.json sample data](https://github.com/bvaughn/infinite-list-reflow-examples/blob/master/books.json)
- [MongoDB: regex and index use](https://www.mongodb.com/docs/manual/reference/operator/query/regex/#index-use)
- [MongoDB read preference](https://www.mongodb.com/docs/manual/core/read-preference/)
- [MongoDB Atlas Search autocomplete](https://www.mongodb.com/docs/atlas/atlas-search/autocomplete/)
