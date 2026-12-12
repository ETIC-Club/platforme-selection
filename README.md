# ETIC Platform Selection

React/Next.js frontend with an Express API and PostgreSQL database for managing selection events, candidate imports, RH/technical evaluations, administrator decisions, and historical exports.

## Local setup

Use Node.js 24 (`nvm use`; the minimum supported version is 22.12).

```bash
npm ci
docker compose up -d postgres
cp .env.example .env
```

Set these values in `.env`:

- `DATABASE_URL`: the local database URL shown in `.env.example`.
- `SESSION_SECRET`: a random secret of at least 32 characters, for example generated with `openssl rand -hex 32`.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`: your Google OAuth web client. Sign-in uses the redirect (authorization code) flow, so add `${APP_URL}/api/auth/google/callback` — locally `http://localhost:3000/api/auth/google/callback` — as an authorized redirect URI in that client.
- `APP_URL`: the public address of the app without a trailing slash (`http://localhost:3000` locally, your HTTPS domain in production). It builds the redirect URI, which must match the one registered at Google exactly.

```bash
npm run prisma:generate
npm run db:migrate:deploy
npm run db:seed:v2
npm run dev
```

Open [localhost:3000](http://localhost:3000). Sign in with a Google account whose email is registered in the users table. The v2 seed prints its administrator email addresses; adjust those addresses in `prisma/seed_v2.ts` for your local accounts before seeding a new database. There is no public HTTP seed endpoint. Without a Google client ID and secret, Google sign-in is unavailable.

For local development without Google, set `DEV_AUTH_BYPASS="true"` and `DEV_AUTH_EMAIL="admin@etic-club.net"` in `.env`, then restart `npm run dev` and open `/`. This uses that existing active user's database permissions when no valid session exists. The role dropdown switches to an existing active seeded admin, RH or technical selector account; an HttpOnly development cookie keeps that identity after reloads and applies its database permissions to APIs as well. The dropdown is disabled outside this development mode. Set the flag to `false` to restore sign-in. The bypass is ignored outside `NODE_ENV=development`, including `npm run build` and `npm start`; signing out cannot disable a configured development bypass.

Seed scripts are development fixtures. Do not run them against a production database. The older `db:seed` script creates an additional test event on every run; `db:seed:v2` maintains the richer demonstration dataset.

## Permissions and selection rules

Every business API requires a signed session and reloads the user's current active account and permissions. Administrators manage users, events, final decisions, imports, and exports. Selectors can read only events with an active membership and candidates assigned to that membership. They submit evaluations under their own identity; evaluation updates never change the administrator's final decision.

An event’s RH/technical requirements (at least one in total) determine available evaluation slots in the shared queue. A selector’s capacity (`targetCandidates`) is optional: empty means unlimited. Candidatures are reserved on demand, one per selector at a time; completed reviews are preserved.

Candidates are never silently left without evaluators: a CSV import is rejected entirely unless every candidate can receive the required number, and configuration or capacity changes that would create a shortage are refused with the reason. Before the selection starts, removing a selector without a possible replacement is refused too; afterwards it is allowed and returns a warning.

Removing a selector deactivates their membership. Removing a user deactivates their account and memberships, revokes existing sessions on subsequent requests, and preserves evaluation history. Role changes preserve old memberships and create new memberships for another event/track. Closed-event candidate imports, evaluations, and final decisions are rejected.

Configure RH/Technique field allowlists in the administrator event dashboard → Configuration. All profile fields, including names, are filtered by the API; administrators see all fields. Legacy events without a policy use restricted track defaults (contact fields hidden). Clearing every checkbox explicitly denies all profile fields. Candidate IDs and workflow status remain available for navigation.

The administrator event dashboard also controls evaluation requirements, selector workload caps and queue capacity, and displays completed and reserved slots per candidate and track. Final acceptance is serialized against the event quota, including concurrent requests. Reviewed candidates leave the selector queue only after a successful save; **Mes évaluations** retains their decisions, comments and change history. Closed events are read-only. Archiving retains database records and audit history.

## Imports and Google Sheets exports

Import CSV files from the administrator event dashboard. Each import retains its filename, columns, batch and original record number (header = 1, blank records included). Historical imports without this information are labelled unknown. A quoted multiline CSV field is one logical record. The sample `candidats-import.csv` contains fictitious candidates.

The CSV is the source of truth for candidate fields. Every column is kept under its own header (whitespace cleaned, repeated headers numbered `Lien GitHub (2)`), so a Google Forms export imports as-is. Name, first name, e-mail and phone are recognised whatever their accents or wording (`Adresse e-mail`, `Numéro de téléphone`…) and copied into dedicated columns; only an e-mail column is required, for deduplication. A new event shares nothing with selectors: once a CSV is imported, the administrator chooses, per selector type, which of its columns are visible (the import popup leads straight to that choice). Granting a header such as `Adresse e-mail` also reveals the e-mail read from it.

### Groups and final selection

In the event configuration, a multiple-choice CSV column (for a training camp, the chosen formation) can split the participants, with a quota per value: 64 places over 4 formations are pre-filled as 16 each. The **Sélection finale** page lists every candidate, one tab per group, ranked by evaluation score (Accepter = 100, En attente = 50, Refuser = 0, averaged; ties by number of favourable decisions, then registration order). Coordinators accept candidates by hand; the server refuses an acceptance once the group quota or the event maximum is reached, under the event lock, so concurrent acceptances cannot overfill a group. The closing CSV export adds the group column.

Set the initial Google Sheet URL in event Configuration before closing the event. To enable live Sheets export:

1. Enable the Google Sheets API in your Google Cloud project and create a service account.
2. Share the initial spreadsheet with the service account email as an editor.
3. Set `GOOGLE_APPLICATION_CREDENTIALS` to its private JSON key file outside the repository, or inject `GOOGLE_SERVICE_ACCOUNT_JSON` from a secret manager. Restart the server.
4. Close the event, then use **Exporter vers Google Sheets** on its administrator dashboard.

The export creates a new tab in that spreadsheet with exactly Nom, Prénom, Email, Téléphone for finally accepted candidates. Values are written as literal strings. Failed exports retain a retry action and reuse the same destination tab; a retry does not create duplicate tabs. CSV download remains available. Google OAuth sign-in and service-account Sheets export require separate configuration. Without credentials, export returns a configuration error and remains retryable; live Google integration has not been verified in this local environment.

## Production server

```bash
npm run build
npm start
```

Both development and production use the Express entry point in `server.ts`; the API adapter invokes shared authenticated handlers and Next.js renders the frontend. The default binds are loopback `127.0.0.1` and `::1`, port 3000. Configure `HOSTNAME_BIND` and `PORT` for your deployment. Keep the source API modules with the build because the Express router loads them at startup. Local auth bypass is always disabled in production.

## Validation

```bash
npm run validate
npm run build
npm audit
```

The database regression suite requires a separate PostgreSQL database. It refuses to run unless `DATABASE_URL` and `TEST_DATABASE_URL` explicitly match. Never point these at production. For example, create a local `platforme_selection_regression` database and run:

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/platforme_selection_regression npm run db:migrate:deploy
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/platforme_selection_regression DATABASE_URL=postgresql://postgres:postgres@localhost:5433/platforme_selection_regression npx vitest run src/__tests__/integration.test.ts src/__tests__/selection-queue.test.ts
```

The suite creates uniquely named temporary users/events and removes its own records afterward. It checks concurrent imports, shared queue concurrency and reservation expiry, persisted evaluations/history, session/role enforcement, field visibility, closed events, email normalization, and selector deactivation. Ordinary `npm test` runs the unit suite and skips database tests unless the explicit test database variables are set.

The lockfile includes a patched Effect 3 override for Prisma's configuration package, whose upstream dependency was pinned to an affected version. Keep that override until the upstream pin moves to a patched release, and revalidate it when upgrading Prisma.


## Implementation notes

**Core mechanism:** event-level database locks serialize imports, configuration and acceptance checks. API field allowlists control what selectors receive; hiding fields in React alone would not protect the data. Each saved evaluation has a distinct assignment and retains a change history.

**Key syntax and idioms:** Prisma `$transaction` keeps related writes and audit records consistent. `withApiAuth` applies shared identity/origin checks to handlers; Express adapts HTTP requests to those same handlers. React queue state changes only after the server confirms persistence.

**Gotchas and alternatives:** Google calls run outside database transactions to avoid holding locks during network waits. Retry records reuse their tab identity. Local tests mock Google transport, so credentials, sharing and live Google behavior still need deployment verification.

**Knowledge check:** if two administrators accept candidates for the last remaining place simultaneously, what prevents overbooking? The event row lock makes the second transaction recount accepted candidates after the first commits.

## Shared selection queue

Selectors open an event’s **Mes candidatures** screen to claim the first eligible candidature in their RH or Technical track. There is one active reservation per selector/event. A candidature stays available to other distinct selectors until completed evaluations plus live reservations reach the configured requirement. **En attente counts as a completed evaluation**, exactly like accept/reject. Completed evaluations remain counted if their author later leaves the event.

Reservations expire after five minutes. The visible workspace renews them every thirty seconds while there has been recent user activity. An empty queue checks for available work every ten seconds. Closing a tab or remaining idle stops renewal; expired work returns to the pool on the next claim. Reloading or opening another tab resumes the same active reservation. Manual per-selector capacities remain workload limits; an empty capacity means unlimited.

`POST /api/events/:id/queue` claims/resumes a candidate, `PATCH` renews it, and `DELETE` releases it. Renewal/release accept `candidateId` and `leaseToken`. A first evaluation must include the matching unexpired `leaseToken`; existing reviews can still be edited from **Mes évaluations** while the event is open. The API scopes fields and candidates to the authenticated selector.

**Core mechanism:** event-row locks and database transactions serialize claims, submissions, configuration changes and closure. First submissions recount completed evaluations; retries of an unchanged decision do not duplicate its history. No background worker or Redis is needed: eligibility is derived from persistent reviews and expiring reservations.

**Key syntax and idioms:** Prisma `$transaction` and PostgreSQL `FOR UPDATE` protect the slot count; a random lease token prevents a stale tab from submitting after its slot has been reclaimed. The UI only advances after the decision is saved.

**Gotchas and alternatives:** an empty queue may mean others currently hold the remaining slots. The migration returns unfinished preassignments to the shared pool while preserving completed reviews and their histories. Polling is only for discovery/renewal; it does not grant permission to evaluate without a reservation.

**Knowledge check:** if two selectors request the last slot together, why does only one get it? The event-row lock makes the second request count the first reservation before choosing a candidate.

## UUID identifiers

All internal primary keys and references (including import batches, audit entities and session user IDs) use native PostgreSQL UUID columns. API bodies and URL parameters carry UUID strings. Quantities, original CSV row numbers and external Google sheet IDs remain numeric. New records receive Prisma UUID defaults.

The `20261130120000_uuid_identifiers` migration runs atomically: it maps each existing key once, rewrites foreign keys and known audit-detail references, then restores foreign-key constraints. It preserves records and evaluation histories. Existing numeric bookmarks must be replaced by links from the event list; old numeric sessions must sign in again. In local bypass mode the configured account is resolved by email automatically.

Queue ordering uses the event’s CSV row number; audit-log pagination uses creation time plus UUID as a tie-breaker. Random UUID order must not be used as a substitute for import or chronological order.

**Core mechanism:** one temporary mapping per table keeps a record’s new UUID identical across every reference. **Key idiom:** `String @id @default(uuid()) @db.Uuid` keeps TypeScript and PostgreSQL aligned. **Gotcha:** converting only the primary key leaves broken relationships and numeric URL parsing. **Knowledge check:** what happens to an evaluation if its assignment gets a different UUID in two places? The foreign key fails; the shared mapping prevents that mismatch.
