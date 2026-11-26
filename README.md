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
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID`: your Google OAuth web client ID. Configure `http://localhost:3000` as an authorized JavaScript origin in that client.

```bash
npm run prisma:generate
npm run db:migrate:deploy
npm run db:seed:v2
npm run dev
```

Open [localhost:3000](http://localhost:3000). Sign in with a Google account whose email is registered in the users table. The v2 seed prints its administrator email addresses; adjust those addresses in `prisma/seed_v2.ts` for your local accounts before seeding a new database. There is no public HTTP seed endpoint. Without a Google client ID, Google sign-in is unavailable.

For local development without Google, set `DEV_AUTH_BYPASS="true"` and `DEV_AUTH_EMAIL="admin@etic-club.net"` in `.env`, then restart `npm run dev` and open `/`. This uses that existing active user's database permissions when no valid session exists. The role dropdown switches to an existing active seeded admin, RH or technical selector account; an HttpOnly development cookie keeps that identity after reloads and applies its database permissions to APIs as well. The dropdown is disabled outside this development mode. Set the flag to `false` to restore sign-in. The bypass is ignored outside `NODE_ENV=development`, including `npm run build` and `npm start`; signing out cannot disable a configured development bypass.

Seed scripts are development fixtures. Do not run them against a production database. The older `db:seed` script creates an additional test event on every run; `db:seed:v2` maintains the richer demonstration dataset.

## Permissions and selection rules

Every business API requires a signed session and reloads the user's current active account and permissions. Administrators manage users, events, final decisions, imports, and exports. Selectors can read only events with an active membership and candidates assigned to that membership. They submit evaluations under their own identity; evaluation updates never change the administrator's final decision.

An event's RH/technical evaluation requirements (at least one in total) determine assignment distribution. A selector's capacity (`targetCandidates`) is optional: empty means automatic. Assignments are spread fairly, and while no evaluation has been recorded they are also trimmed and rebalanced after every configuration change. Once evaluations exist, assignments are only added.

Candidates are never silently left without evaluators: a CSV import is rejected entirely unless every candidate can receive the required number, and configuration or capacity changes that would create a shortage are refused with the reason. Before the selection starts, removing a selector without a possible replacement is refused too; afterwards it is allowed and returns a warning.

Removing a selector deactivates their membership. Removing a user deactivates their account and memberships, revokes existing sessions on subsequent requests, and preserves evaluation history. Role changes preserve old memberships and create new memberships for another event/track. Closed-event candidate imports, evaluations, and final decisions are rejected.

Configure RH/Technique field allowlists in the administrator event dashboard → Configuration. All profile fields, including names, are filtered by the API; administrators see all fields. Legacy events without a policy use restricted track defaults (contact fields hidden). Clearing every checkbox explicitly denies all profile fields. Candidate IDs and workflow status remain available for navigation.

The administrator event dashboard also controls evaluation requirements, selector workload caps, redistribution, and displays missing assignments per candidate and track. Final acceptance is serialized against the event quota, including concurrent requests. Reviewed candidates leave the selector queue only after a successful save; **Mes évaluations** retains their decisions, comments and change history. Closed events are read-only. Archiving retains database records and audit history.

## Imports and Google Sheets exports

Import CSV files from the administrator event dashboard. Each import retains its filename, columns, batch and original record number (header = 1, blank records included). Historical imports without this information are labelled unknown. A quoted multiline CSV field is one logical record. The sample `candidats-import.csv` contains fictitious candidates.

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
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/platforme_selection_regression DATABASE_URL=postgresql://postgres:postgres@localhost:5433/platforme_selection_regression npm run test:integration
```

The suite creates uniquely named temporary users/events and removes its own records afterward. It checks concurrent imports, assignment distribution, persisted evaluations/history, session/role enforcement, field visibility, closed events, email normalization, and selector deactivation. Ordinary `npm test` runs the unit suite and skips database tests unless the explicit test database variables are set.

The lockfile includes a patched Effect 3 override for Prisma's configuration package, whose upstream dependency was pinned to an affected version. Keep that override until the upstream pin moves to a patched release, and revalidate it when upgrading Prisma.


## Implementation notes

**Core mechanism:** event-level database locks serialize imports, configuration and acceptance checks. API field allowlists control what selectors receive; hiding fields in React alone would not protect the data. Each saved evaluation has a distinct assignment and retains a change history.

**Key syntax and idioms:** Prisma `$transaction` keeps related writes and audit records consistent. `withApiAuth` applies shared identity/origin checks to handlers; Express adapts HTTP requests to those same handlers. React queue state changes only after the server confirms persistence.

**Gotchas and alternatives:** Google calls run outside database transactions to avoid holding locks during network waits. Retry records reuse their tab identity. Local tests mock Google transport, so credentials, sharing and live Google behavior still need deployment verification.

**Knowledge check:** if two administrators accept candidates for the last remaining place simultaneously, what prevents overbooking? The event row lock makes the second transaction recount accepted candidates after the first commits.
