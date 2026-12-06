# Undertone

[![CI](https://github.com/aformusatii/undertone/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/aformusatii/undertone/actions/workflows/ci.yml)
[![Docker image](https://github.com/aformusatii/undertone/actions/workflows/docker-image.yml/badge.svg?branch=main)](https://github.com/aformusatii/undertone/actions/workflows/docker-image.yml)
[![Latest release](https://img.shields.io/badge/release-latest-blue?logo=github)](https://github.com/aformusatii/undertone/releases/latest)
[![Container image](https://img.shields.io/badge/image-ghcr.io-2496ED?logo=docker&logoColor=white)](https://github.com/users/aformusatii/packages/container/package/undertone)
![Node.js 24](https://img.shields.io/badge/node-24-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-installable-5A0FC8?logo=pwa&logoColor=white)

Self-hosted personal music player.

Generated from the **tpl-node-webapp** template: a full-stack TypeScript app
(Hono API + React SPA in one npm workspaces monorepo) that is installable as
a PWA and runs in one Docker container. It was generated with a **Users**
example feature; Undertone replaced and removed it once the music domain owned
every pattern. The live reference implementation is now `features/playlists`
(API + web) and `features/tracks` (list, sort, paginate, test); copy those for
new entities (see [How to extend](#how-to-extend-adding-a-new-entity)).

---

## Contents

1. [Quick start](#quick-start)
2. [Architecture overview](#architecture-overview)
3. [How to run](#how-to-run): dev, prod, Docker, tests
4. [How to extend: adding a new entity](#how-to-extend-adding-a-new-entity)
5. [Reference notes](#reference-notes)
6. [Stack notes and surprises](#stack-notes-and-surprises)
7. [Dependencies](#dependencies)
8. [Template updates](#template-updates)

---

## Quick start

Requires **Node.js 24** (npm 11).

```bash
npm install
MUSIC_DIR=/absolute/path/to/music npm run dev   # http://localhost:5173
# the server applies migrations on start; db:migrate is available too
```

---

## Architecture overview

```
                 ┌──────────────── browser ────────────────┐
                 │ React 19 SPA (Vite)                      │
                 │  TanStack Router  ← URL is the state     │
                 │  TanStack Query   ← server cache         │
                 │  TanStack Table   ← headless table       │
                 │  React Hook Form + zod                   │
                 │  Service worker (Workbox) – shell only   │
                 └──────────────┬───────────────────────────┘
                                │  fetch('/api/...')  (same origin)
                 ┌──────────────▼───────────────────────────┐
                 │ Hono on @hono/node-server (Node 24)      │
                 │  secureHeaders · bodyLimit · cors(dev)   │
                 │  zod-validator → routes → repository     │
                 │  serveStatic(apps/web/dist) in prod      │
                 └──────────────┬───────────────────────────┘
                                │  Drizzle ORM
                         ┌──────▼──────┐
                         │ SQLite (WAL)│  ./data/app.db
                         └─────────────┘

        packages/shared: Zod schemas + types used by BOTH sides
```

It is an **npm workspaces monorepo**:

| Workspace | Role |
|---|---|
| `packages/shared` | Zod schemas (user, pagination/sort contract, error shape) and inferred TypeScript types. No build step: it exports its `.ts` source. |
| `apps/api` | Hono REST API. Node runs the `.ts` files directly (native type stripping), so there is no compile step. |
| `apps/web` | Vite + React SPA. |
| `e2e` | Playwright tests (not a workspace, just a folder). |

**Dev:** two processes. Vite (:5173) proxies `/api` to Hono (:3000), so the
browser only ever sees one origin.
**Production:** one process. Hono serves the API *and* the built SPA on :3000.
Any non-API `GET` falls back to `index.html`, so deep links like
`/users/12/edit` work after a reload.

### Request flow, end to end (GET /users?page=2&sortBy=email)

1. **Router**: `routes/users/index.tsx` validates the URL search params with
   the shared `usersListSearchSchema`. Invalid values fall back to defaults.
2. **Page**: `UsersListPage` reads them with `route.useSearch()` and calls
   `useQuery(usersListQueryOptions(search))`. The search object is part of
   the query key, so every page/sort combination is cached separately.
3. **API client**: `apiRequest('/api/users?page=2&...')` turns non-2xx
   responses into an `ApiError`.
4. **Hono**: `validate('query', usersListQuerySchema)` (the *strict* twin of
   the same schema) rejects bad input with a 400.
5. **Repository**: `listUsers()` maps `sortBy` to a column through a fixed
   object, orders by `(column, id)`, applies `LIMIT/OFFSET`, and counts.
6. **Table**: `useUsersTable()` derives TanStack Table state *from the URL*.
   Clicking a header calls `navigate({ search })`, which starts again at step 1.

---

## How to run

### Development

```bash
npm run dev
```

- Web: http://localhost:5173 (hot reload)
- API: http://localhost:3000/api/health (`node --watch` restarts on change)
- The service worker is **disabled in dev** on purpose. Test the PWA with
  the production build.

Optional: copy `.env.example` to `.env`. Every value has a default.

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_PATH` | `./data/app.db` | SQLite file. Relative paths resolve from the repo root. |
| `HOST` | `0.0.0.0` | Interface the API listens on (`127.0.0.1` = this machine only) |
| `PORT` | `3000` | API port (the whole app in production) |
| `NODE_ENV` | `development` | `production` enables static serving and disables CORS |

### Production (without Docker)

```bash
npm run build      # builds apps/web/dist (+ service worker)
npm start          # http://localhost:3000, migrations run on start
```

### Docker

```bash
MUSIC_DIR=/absolute/path/to/music docker compose up --build   # http://localhost:3000
```

- Multi-stage image on `node:24-slim`, runs as the non-root `node` user (uid 1000).
- `./data` is mounted at `/app/data`, so the database survives
  `docker compose down`, rebuilds and restarts.
- Migrations run automatically on container start.
- Healthcheck: `GET /api/health` (Docker reports `healthy`).
- Change the host port with `APP_PORT=8080 docker compose up`.
- `./data` must be writable by uid 1000. On a fresh clone it already exists
  (`data/.gitkeep`) and normally belongs to you. If your host uid differs,
  run `sudo chown 1000 data`.
- **Docker-outside-of-Docker** (e.g. running compose from inside a dev
  container that talks to the host's Docker daemon): `./data` is resolved on
  the *host's* filesystem, not the container's. Set `DATA_DIR` to the host
  path of this folder, e.g.
  `DATA_DIR=/home/me/repositories/undertone/data docker compose up`.
- **Machine-specific settings** (a fixed container name, joining an existing
  Docker network so a reverse proxy can reach the app by name) belong in
  `docker-compose.override.yml`, which compose merges automatically and git
  ignores. Start from the example:
  `cp docker-compose.override.example.yml docker-compose.override.yml`, then
  replace the placeholder names with your own.

#### Prebuilt image (GitHub Container Registry)

`.github/workflows/docker-image.yml` builds the image on every push to `main`
and pushes it to `ghcr.io/aformusatii/undertone` (`:latest` and
`:sha-<short>`). A `v1.2.3` git tag adds `:1.2.3` and `:1.2`. Pull requests
only build the image. No secrets are needed: the workflow uses the run's
built-in `GITHUB_TOKEN`.

#### Releases

Pushing a version tag builds and pushes the image, and once that succeeds a
GitHub Release is created with generated notes (commits and PRs since the
previous tag) and the `docker pull` command for that version:

```bash
git tag v1.2.3
git push origin v1.2.3
```

A tag with a hyphen (`v1.3.0-rc.1`) becomes a pre-release. Pushes to `main`
without a tag only update `:latest`; they never create a release.

The CI and Docker image badges at the top of this file show the latest
workflow runs on `main`. The other badges are static: while the repository is private,
shields.io cannot read it, so a dynamic "latest version" badge would show an
error. If the repository becomes public, the release badge can be replaced by
`https://img.shields.io/github/v/release/aformusatii/undertone`.

```bash
docker run -d -p 3000:3000 -v "$PWD/data:/app/data" ghcr.io/aformusatii/undertone:latest
```

While the repository is private, the image is private too. Run
`docker login ghcr.io` first (the password is a token with the `read:packages`
scope), or make the package public under GitHub → Packages → Package settings.

### Access from other devices (not only localhost)

Every mode listens on all network interfaces, so you can open the app from a
phone, tablet or another computer at `http://<machine-ip-or-hostname>:<port>`:

| Mode | URL from another device | Why it works |
|---|---|---|
| `npm run dev` | `http://<ip>:5173` | `server.host: true` + `allowedHosts: true` in `apps/web/vite.config.ts` (Vite prints the "Network" URL on start) |
| `npm start` | `http://<ip>:3000` | Hono listens on `HOST=0.0.0.0` |
| Docker | `http://<docker-host-ip>:3000` | Compose publishes the port on all interfaces |

Things that can still block access:

- **Firewall** on the machine: allow ports 5173 (dev) and 3000 (prod).
- **The machine is itself a container** (e.g. a code-server dev container):
  its ports must also be published by *that* container's own configuration.
  In code-server you can skip that and use its built-in port proxy instead:
  run `npm run dev` in a code-server terminal and open
  `https://<code-server-host>/absproxy/5173`. Vite sees `VSCODE_PROXY_URI`
  (set by code-server) and serves under `/absproxy/5173/`, and the router and
  API client follow its `base`. Set `DEV_BASE_PATH` to use another prefix
  (`DEV_BASE_PATH=/` turns it off). The shorter `/proxy/5173/` does not work
  with Vite: it strips the prefix, so the page asks for `/@vite/client` at
  code-server's root and gets a 404. Production builds always use `/`.
- **PWA features need HTTPS.** Browsers only allow service workers on
  `https://` or `http://localhost`. Over plain `http://<ip>` the app works
  normally, but it is not installable and has no offline shell. For the full
  PWA on other devices, put a TLS reverse proxy (Caddy, nginx, Traefik) in
  front of port 3000.
- To restrict instead: `HOST=127.0.0.1` (API), and in Vite set `host` to
  `'localhost'` or set `allowedHosts` to a list of hostnames.
  `allowedHosts: true` disables Vite's DNS-rebinding protection, which is
  fine for a dev server on a trusted network.

### Tests

```bash
npm run typecheck   # tsc --noEmit everywhere (TypeScript 7)
npm run lint        # Biome
npm test            # Vitest: shared schemas + API (64 tests)
npm run test:e2e    # Playwright (first time: npx playwright install chromium)
```

`test:e2e` builds the app, starts the production server on :3200 against a
fresh **separate** database (`data/e2e.db`) and temporary music folder, and
runs every flow at 375, 768 and 1280 px (plus explicit 390 × 844 checks).
Traces of failures are kept under `test-results/`.

**CI** (`.github/workflows/ci.yml`) runs all four on every push and pull
request to `main`. Traces of failed e2e tests are uploaded as a run artifact.

---

## How to extend: adding a new entity

Example: `projects`. Copy an existing entity (the playlist API + web feature
is the current worked example; the original Users example was removed once the
music domain replaced it) and rename. The steps, in order:

1. **Shared contract** (`packages/shared/src/project.schema.ts`):
   `projectInputSchema`, `projectSchema`, and a sort whitelist
   (`PROJECT_SORT_FIELDS`) plus a list query schema built like
   `track.schema.ts`'s list query. Export everything from `index.ts`, then add
   tests next to it.
2. **Database** (`apps/api/src/db/schema.ts`): add the `projects` table, then
   run `npm run db:generate` and commit the new file in `apps/api/drizzle/`.
3. **Repository** (`apps/api/src/features/projects/projects.repository.ts`):
   copy `tracks.repository.ts` / `playlists.repository.ts`, including the
   sort whitelist map and the `id` tie-breaker.
4. **Routes** (`projects.routes.ts`): use `validate('json' | 'query' | 'param', schema)`
   and throw `AppError` helpers. Mount them in `app.ts`:
   `app.route('/api/projects', createProjectsRoutes(db))`. Mount before the
   `/api/*` 404 handler.
5. **API tests** (`projects.routes.test.ts`): copy `playlists.routes.test.ts`
   (in-memory db + real migrations).
6. **Web data layer** (`apps/web/src/features/projects/api/`): query keys,
   `queryOptions`, mutation hooks that invalidate `['projects']`.
7. **Web UI**: `features/projects/{components,pages}`, plus thin route files
   in `src/routes/projects/` (`index.tsx` with `validateSearch`, `new.tsx`,
   `$projectId.edit.tsx`). The route tree is regenerated automatically by
   the Vite plugin.
8. **Navigation**: add a link in `components/AppShell.tsx`.
9. **E2E**: copy `e2e/us6-playlists.spec.ts` and adapt the flows.

New shadcn components: `npx shadcn@latest add <name> -c apps/web`.

---

## Reference notes

These notes describe the patterns established by the template's Users example,
which Undertone has since removed. The same patterns (URL-as-state sorting,
server-side pagination, whitelisted sort columns, in-memory API tests) live on
in `features/tracks` and `features/playlists`; substitute the entity names.
The patterns this app is built on, and why they look the way they do.

### 1. Pagination and sorting contract

- **Request:** `GET /api/users?page=1&pageSize=10&sortBy=createdAt&sortDir=desc`
  - `page` is an integer ≥ 1 (default 1)
  - `pageSize` is one of `10 | 25 | 50` (default 10)
  - `sortBy` comes from a whitelist: `firstName, lastName, email, role, status, createdAt` (default `createdAt`)
  - `sortDir` is `asc | desc` (default `desc`)
- **Response:** `{ data, page, pageSize, total, totalPages }`. `totalPages`
  is always ≥ 1. A page past the end returns `200` with `data: []` (not an
  error), and the UI offers "Go to last page".
- **One schema, two strictness levels** (`packages/shared/src/pagination.schema.ts`):
  - `usersListQuerySchema` (API): invalid values return **400**.
  - `usersListSearchSchema` (web URL): invalid values silently become defaults
    (`.catch()`), so a mangled link never shows an error page.
- **Whitelist → column map** in the repository: the user's string is a *key*
  into a fixed object, never part of the SQL.
- **Stable paging:** order by `(sortColumn, id)`. Without a unique
  tie-breaker, rows that share a value (e.g. role) can repeat or vanish
  between pages.
- **URL = state:** the page reads search params and writes them with
  `navigate({ search })`. Reload, Back/Forward and shared links just work.
  Default values are stripped from the URL (`stripSearchParams`), so
  `/users` means page 1, 10 rows, newest first.
- **TanStack Table in "controlled + manual" mode:** `state: { sorting, pagination }`
  is *derived from the URL* on every render, `manualSorting`/`manualPagination`
  are on, and no client row models are registered. The same table instance
  feeds the desktop table, the mobile cards, the mobile sort select and the
  pagination bar.
- `placeholderData: keepPreviousData` keeps the old page on screen (dimmed)
  while the next one loads, so the layout never jumps.

### 2. Form and validation

- One Zod schema (`userInputSchema`) is used by `zodResolver` in the form
  **and** by `zValidator` on the server. Messages are written once.
- The schema normalises input (trim, lower-case email), so
  `"  Ada@Example.COM "` and `"ada@example.com"` count as the same address.
- Server errors are mapped back onto the form: `UserForm` catches the
  `ApiError` from `mutateAsync`. For each key in `error.fields` it calls
  `form.setError(field, …, { shouldFocus })`. Anything else goes to a form-level alert.
- The **409 duplicate email** is checked twice on the server: a friendly
  pre-check (`findUserByEmail`), and the database `UNIQUE` constraint as a
  race-condition backstop (`isUniqueConstraintError`). Both produce the same
  409 response.
- Radix `Select` is not a native input, so it is wired with RHF's
  `<Controller>`. Text inputs use `register()`.
- Inputs have `<label htmlFor>`, `aria-invalid` and an inline
  `role="alert"` error (shadcn `Field` components).

### 3. Error format

Every non-2xx response, from every layer (validation, not found, conflicts,
body limit, malformed JSON, unknown `/api/*` path, unexpected crash), has
the same shape:

```json
{ "error": { "code": "EMAIL_TAKEN", "message": "A user with this email already exists.",
             "fields": { "email": "This email is already in use." } } }
```

| Status | code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Zod validation failed (`fields` lists each bad field), malformed JSON |
| 404 | `NOT_FOUND` | Unknown id or unknown API path |
| 409 | `EMAIL_TAKEN` | Duplicate email on create or update |
| 413 | `PAYLOAD_TOO_LARGE` | Body > 100 KB |
| 500 | `INTERNAL_ERROR` | A bug. Details are logged on the server, never sent to clients. |

Mechanics: routes `throw` an `AppError` (`apps/api/src/lib/errors.ts`), and a
single `app.onError` turns it into JSON. On the client, `apiRequest` turns it
back into an `ApiError` with `status`, `code` and `fields`.

### 4. PWA setup

- `vite-plugin-pwa` with `registerType: 'prompt'`. A new version waits for
  the user to click **Reload** in a toast (`PwaUpdateToast.tsx`). It never
  swaps code under someone mid-form. The app also checks for updates hourly.
- **Precache = the app shell** (HTML, JS, CSS, fonts, icons).
  `navigateFallback: 'index.html'` makes every client route open offline.
  `/api` is on the deny list.
- **API = `NetworkOnly`**: user data is never cached. Offline means "no
  data", never "stale data". `OfflineBanner` explains the situation, and
  every create/edit/delete control is disabled with `aria-describedby`
  pointing to that explanation.
- TanStack Query uses `networkMode: 'always'`. The default (`'online'`)
  *pauses* requests while offline, which would show a skeleton forever.
- Icons: an original `public/logo.svg` → `npm run icons`
  (`@vite-pwa/assets-generator`, `minimal-2023` preset, with a solid
  background for the maskable and Apple icons) → favicon.ico, 64/192/512
  PNGs, maskable 512, apple-touch-icon 180. The generated files are committed.
- The service worker is disabled in dev. Verify with `npm run build && npm start`.
- The production server sends `Cache-Control: no-cache` for `index.html`,
  `sw.js` and the manifest (so updates are noticed), and `immutable` for
  hashed `/assets/*`.

**Installability result** (Playwright, `e2e/pwa.spec.ts`, production build):
the manifest is linked and valid (name, short_name, `standalone`,
start_url/scope `/`, theme/background colours, 192, 512 and maskable 512
icons, all fetchable, plus apple-touch-icon and favicon). The service worker
registers and controls the page, and the cache holds no `/api` responses.
Offline, a deep link (`/users/1/edit`) and `/users` render the shell with the
offline banner, and "Add user" is disabled. Lighthouse was **not** run: it is
not installed, and adding it would be a new dependency.

### 5. Testing setup

- **Vitest projects** (root `vitest.config.ts`) run `packages/shared` and
  `apps/api` with one `npm test`.
- **API tests need no server and no file.** `createApp({ db })` is a factory,
  and each test opens `:memory:` SQLite, applies the **real migrations**, and
  calls `app.request(...)`. CHECK and UNIQUE constraints are exercised exactly
  as in production.
- **Playwright** runs against the *production build* on its own port and
  database. It uses three projects (mobile 375, tablet 768, desktop 1280) and
  role/label-based locators (which double as an accessibility check). Tests
  that create data use unique emails and clean up after themselves.
- `serviceWorkers: 'block'` everywhere except `pwa.spec.ts`, so a cached file
  can never hide a real failure.

### 6. Smaller patterns

- **`env.ts`** validates env vars once at startup and fails fast.
- **Graceful shutdown** (`server.ts`): on SIGTERM/SIGINT, stop accepting
  connections, finish in-flight requests, close SQLite. A 10 s timer
  forces exit if something hangs.
- **SQLite pragmas:** `journal_mode=WAL`, `foreign_keys=ON`, `busy_timeout=5000`.
- **CHECK constraints** back up the TypeScript-only `text({ enum })` columns.
- **Responsive:** cards + sort select below `md`, a table from `md`, and
  Status/Created columns only from `lg`. All buttons, inputs and selects are
  44 px tall (edited shadcn variants).
- **Accessibility:** sortable headers are `<button>`s inside
  `<th aria-sort>`, plus a skip link, labelled skeletons (`role="status"`),
  focus moved to the first invalid field, and status shown as colour **and** text.

---

## Stack notes and surprises

Collected while building the original reference app (October 2026). They
explain choices that may look odd, and what to watch for.

1. **Toolchain versions (October 2026).** TypeScript **7.0** (the native Go
   port) works with `erasableSyntaxOnly`, `allowImportingTsExtensions`,
   `verbatimModuleSyntax` and `noEmit`; no fallback to TS 6 was needed.
   Also new majors: Vite 8, Vitest 5, Zod 4, TanStack Table **v9**,
   `@hono/node-server` 2, `vite-plugin-pwa` 2.
2. **No tsx needed.** Node 24 strips types from `@app/shared` even though it
   is imported through `node_modules/@app/shared`. The workspace symlink
   resolves to `packages/shared/src`, which is outside `node_modules`.
3. **npm 11 gates install scripts.** `package.json` has an `allowScripts`
   block: `esbuild: true` (Vite needs its binary), `better-sqlite3: false`.
   better-sqlite3 13 **ships prebuilt binaries** inside the package, so
   compiling it would be pointless, and in `node:24-slim` (no Python/g++) it
   would fail. Result: no build tools in the Docker image.
4. **TanStack Table v9 API** differs from v8 and from shadcn's data-table
   examples. Features must be registered (`tableFeatures({ rowSortingFeature, rowPaginationFeature })`),
   `createColumnHelper<typeof features, User>()` takes two type parameters,
   and `useTable` replaces `useReactTable`. The option names for manual mode
   are unchanged.
5. **shadcn 4 (`radix-nova` style)**:
   - `cn()` now comes from the `cn` package (shadcn's own replacement for
     `clsx` + `tailwind-merge`, repo `shadcn-ui/cn`).
   - `src/index.css` imports `shadcn/tailwind.css`, so `shadcn` is a
     devDependency.
   - The default font is Geist (`@fontsource-variable/geist`). It is bundled
     and precached, so it works offline.
   - There is no `form` component any more. `field` + RHF `Controller` replace it.
   - The generated `sonner.tsx` imported `next-themes`. That import was
     removed (single light theme), so the dependency is gone.
   - Button/input/select sizes were edited to 44 px, and the theme tokens
     were replaced with a custom palette.
6. **Drizzle wraps driver errors** in `DrizzleQueryError`; the SQLite code
   (`SQLITE_CONSTRAINT_UNIQUE`) is on `error.cause`.
7. **Default sort values are stripped from the URL.** Sorting by email
   descending gives `/users?sortBy=email` (desc is the default). This is
   intended, but it surprised the first version of the e2e test.
8. **Docker bind mounts with Docker-outside-of-Docker.** In this dev
   environment, compose talks to the host daemon, so `./data` was resolved on
   the host and Docker created an empty root-owned folder there
   (`SQLITE_CANTOPEN`). Fix: the `DATA_DIR` override in `docker-compose.yml`.
   On a normal machine the default `./data` works.

---

## Dependencies

Everything on the spec's list, plus the dependencies it implies:

| Where | Package | Why |
|---|---|---|
| root (dev) | `typescript`, `@biomejs/biome`, `vitest`, `@playwright/test`, `concurrently`, `@types/node@24` | tooling from the spec |
| shared | `zod` | schemas |
| api | `hono`, `@hono/node-server`, `@hono/zod-validator`, `drizzle-orm`, `better-sqlite3`, `zod` | spec |
| api (Undertone) | `music-metadata`, `chokidar`, `busboy` | read-only tag/property parsing, music-folder watching, streaming multipart uploads (approved 2026-12-05) |
| api (dev) | `drizzle-kit`, `@types/better-sqlite3` | migrations; types |
| web | `react`, `react-dom`, `@tanstack/react-router`, `@tanstack/react-query`, `@tanstack/react-table`, `react-hook-form`, `@hookform/resolvers`, `sonner`, `zod` | spec |
| web (via shadcn CLI) | `radix-ui`, `class-variance-authority`, `cn`, `lucide-react`, `tw-animate-css`, `@fontsource-variable/geist` | pulled in by `shadcn init/add` |
| web (dev) | `vite`, `@vitejs/plugin-react`, `@tanstack/router-plugin`, `tailwindcss`, `@tailwindcss/vite`, `vite-plugin-pwa`, `@vite-pwa/assets-generator`, `workbox-window`, `shadcn`, `@types/react`, `@types/react-dom` | build tooling; `workbox-window` is required by `virtual:pwa-register/react` |

---

## Template updates

This app was generated with [Copier](https://copier.readthedocs.io) from the
`tpl-node-webapp` template. `.copier-answers.yml` records the answers and the
template version (never edit it by hand). To pull in later template
improvements:

```bash
pip install copier          # once
git status                  # must be clean
copier update --defaults    # three-way merge: your changes are kept
npm install && npm run typecheck && npm run lint && npm test
```

Where your changes and the template's touch the same lines, Copier leaves
conflict markers to resolve by hand.
