# Remediation status — 22 November 2026

All 20 numbered findings below have been addressed. The original audit is retained as historical evidence; its “open” counts describe the pre-fix revision, not the current source.

| Findings | Repair |
| --- | --- |
| F01, F09, F17 | Shared session/role checks on every business API, protected page proxy, assignment/event scopes, session-derived comment authors, field filtering, no mock-admin fallback, public seed route removed |
| F02 | Next.js 16.4.6, Sharp 0.35.5 or later, patched transitive dependencies; full npm audit reports zero vulnerabilities |
| F03 | Database evaluation upserts, evaluation history and audit entries; final decisions remain separate |
| F04, F15 | Event-row locks serialize imports; database email uniqueness, explicit row error/duplicate accounting and safe CSV parsing |
| F05, F06 | User/selector deactivation preserves history; new memberships retain the original event and evaluation track |
| F07, F08, F20 | Missing schema migration, typed transactional role updates, normalized case-insensitive email uniqueness and guarded Google prompt |
| F10, F11 | Event locks protect closure and all candidate writes; missing events fail and repeated exports retain the closure timestamp |
| F12, F18, F19 | Real dashboard/selection counts and bounded assignment distribution; actual workloads are distinct from target quotas |
| F13, F14, F16 | Canonical candidate profile fields, all-status filtering including null decisions, explicit request errors and cancelled stale searches |

The legacy admin screens now reuse the maintained user/history pages. Read-side progress statistics use database aggregates rather than loading full evaluation graphs. CSV exports neutralize spreadsheet formula prefixes. PostgreSQL is bound to localhost, and `.nvmrc`/package engines declare the supported runtime.

Verification: type checking and lint pass; 17 unit/UI tests and 14 database regression tests pass; the default Turbopack production build succeeds; fresh migrations and v2 seeding succeed. Production HTTP probes returned 401 for anonymous business APIs, 403 for selector access to administrator APIs, 200 for authorized reads, 404 for the removed seed route, and a sign-in redirect for anonymous page access.

The integration suite uses a separate database. The app's existing seeded users, candidates and evaluations were retained. Real Google OAuth sign-in still requires `NEXT_PUBLIC_GOOGLE_CLIENT_ID` in the local environment and an authorized account; the OAuth round trip could not be tested without that external configuration. See [README.md](/home/bahaa/platforme-selection/README.md).

Subsequent local development access: an explicitly enabled `DEV_AUTH_BYPASS` resolves the active database user specified by `DEV_AUTH_EMAIL` when no valid session exists. It is restricted to `NODE_ENV=development`; production continues to require authentication. See README for configuration and sign-out behavior. Eight additional tests cover opt-in, production/test exclusion, configured identity, missing/inactive users and session precedence.

Core mechanism: signed cookies establish identity, current database permissions authorize each operation, and event-row locks keep related mutations consistent. Key syntax: `withApiAuth` wraps handlers and Prisma `$transaction` encloses lock, validation and persistence. A useful thought experiment is two imports starting together: the second waits for the first event lock, then reads the updated maximum row number, so both batches survive.

---

# Application audit — 22 November 2026

Reviewed revision: `449ada5`, plus the two login artwork path corrections made during this review.

**Result: 20 open findings: 2 critical, 8 high, and 10 medium.** The application runs in development, but authentication gaps, lost evaluations, import data loss, and a failing production build prevent a production release.

## Scope and verification

Reviewed the route handlers, authentication/session flow, Prisma schema and migrations, candidate services, dashboard/list/profile components, CSV import/export, selector management, user management, and history/log views. Exercised the local APIs and candidate/profile UI against the seeded PostgreSQL database. Findings marked **reproduced** have local runtime evidence; **source verified** findings were established from their code paths without invoking a destructive operation against seeded records.

| Check                        | Result                                                          |
| ---------------------------- | --------------------------------------------------------------- |
| Unit tests                   | 6 passed across 2 files                                         |
| TypeScript                   | Failed: 3 errors                                                |
| ESLint                       | Failed: 32 errors, 20 warnings                                  |
| Production build             | Failed during TypeScript checking, after successful compilation |
| Production dependency audit  | 9 affected package entries: 1 critical, 7 high, 1 moderate      |
| Login artwork                | Fixed; all 7 images loaded in browser                           |
| Database after probe cleanup | 7 users, 5 events, 24 candidates, 33 evaluations                |

The production build ran with `npm run build -- --webpack` in a temporary source copy to preserve the running development server. This establishes a build blocker; the default Turbopack production build was not separately tested. Google OAuth sign-in was not exercised because this local environment has no Google client ID. No exploit for a dependency advisory was attempted. This is a broad code and functional audit, not an exhaustive penetration test or browser/device matrix.

## Critical findings

### F01 — Business APIs lack authentication and authorization

**Reproduced.** Anonymous requests returned HTTP 200 for `/api/users`, `/api/events?all=true`, `/api/candidates/1`, and `/api/logs`. Anonymous requests also created temporary users/events and changed decisions. The import endpoint trusts a caller-supplied `x-user-role: SUPER_ADMIN` header. Comments accept a caller-supplied `userId` or `userEmail`; a temporary comment was successfully attributed to an existing administrator without a session.

The middleware matcher excludes `/api/*`, and the business handlers do not verify a session. Its page-only checks therefore provide no API protection in production either. Selector membership, active assignment, RH/Technique field visibility, and administrator-only final decisions are also not enforced. Candidate detail pages resolve only the candidate ID, allowing a different event ID in the URL to display that candidate.

Sources: [middleware](/home/bahaa/platforme-selection/src/middleware.ts:26), [user creation](/home/bahaa/platforme-selection/src/app/api/users/route.ts:124), [import role header](/home/bahaa/platforme-selection/src/app/api/candidates/import/route.ts:57), [comment attribution](/home/bahaa/platforme-selection/src/app/api/event-comments/route.ts:185), [candidate detail page](/home/bahaa/platforme-selection/src/app/events/[id]/candidatures/[candidateId]/page.tsx:26).

**Fix:** Require a verified session in every business handler. Fetch current permissions from the database, restrict each operation and event/candidate to the authenticated actor, and derive comment authors from that session. Never accept authority from a role header or request body.

### F02 — Locked dependencies include critical security advisories

**Dependency scan and maintainer advisory verified; exploitability not tested.** Installed versions include Next.js `16.3.6` and Sharp `0.35.4`. The maintainer's [image optimization advisory](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw) identifies possible remote code execution on glibc-based Linux and specifies Sharp `0.35.5` or later as the workaround. This machine uses Linux, but the full exploit conditions were not tested.

The separate [typed-array cache advisory](https://github.com/vercel/next.js/security/advisories/GHSA-673q-mjm6-r5xr) has additional `use cache` prerequisites; such functions were not identified in this app. The audit reports other affected transitive dependencies as well. Package severity is not proof that every advisory is reachable here.

Source: [package manifest](/home/bahaa/platforme-selection/package.json:25), `package-lock.json`, saved dependency audit JSON.

**Fix:** Upgrade Next.js and its matching ESLint configuration to a patched compatible release, refresh the lockfile, verify the resolved Sharp version, and rerun the audit and application checks. The registry currently suggests Next.js `16.4.6`; avoid relying on `npm audit fix --force` without reviewing its changes.

## High findings

### F03 — Selector evaluations are never persisted

**Reproduced.** `submitCandidateEvaluation()` only searches and modifies `MEMORY_CANDIDATES`. Submitting candidate 1 returned HTTP 200 with success, but PostgreSQL contained no submitted comment and its evaluation count stayed at 33. Submitting existing database candidate 5 returned HTTP 500, `Candidate not found`, because the memory fixture contains only IDs 1–4. Reloads, exports, and other users do not see successful-looking evaluations. The memory path also changes the candidate's final decision directly instead of preserving the separate administrator decision.

Source: [evaluation service](/home/bahaa/platforme-selection/src/services/candidateService.ts:228).

**Fix:** Resolve the authenticated selector's assignment and persist its evaluation, history, and audit entry transactionally. Keep final decisions separate.

### F04 — Concurrent CSV imports silently discard valid candidates

**Reproduced.** Three concurrent imports with 300 distinct emails each should have inserted 900 candidates. They inserted 0, 300, and 200 respectively; only 500 existed afterward. Every response reported `skipped: 0`, `failed: 0`, and `errors: []`.

Each request calculates the next CSV row number from the same current maximum. Overlapping requests allocate duplicate `(eventId, csvRowNumber)` values, and `skipDuplicates: true` silently drops conflicts. There is also no database unique constraint on event/email to enforce the importer’s email deduplication rule atomically.

Sources: [row allocation](/home/bahaa/platforme-selection/src/app/api/candidates/import/route.ts:204), [batch insertion](/home/bahaa/platforme-selection/src/app/api/candidates/import/route.ts:315).

**Fix:** Serialize imports per event or allocate row ranges under a database lock/transaction. Enforce the intended email uniqueness in the database and account for every input row in the response.

### F05 — Removing a selector permanently deletes their evaluations

**Reproduced.** The omission action hard-deletes `EventSelector`. Its assignments, evaluations, and evaluation history cascade away. A temporary selector with one persisted evaluation had zero remaining evaluations after removal. Promoting an assigned selector to administrator similarly calls `deleteMany` on event selectors.

Sources: [selector deletion](/home/bahaa/platforme-selection/src/app/api/events/[id]/selectors/[selectorId]/route.ts:201), [promotion deletion](/home/bahaa/platforme-selection/src/app/api/users/route.ts:361), [cascade relations](/home/bahaa/platforme-selection/prisma/schema.prisma:118).

**Fix:** Deactivate selectors with `isActive: false` and preserve their historical work. Handle any reassignment policy explicitly rather than deleting the audit trail.

### F06 — Editing a user's event corrupts assignment boundaries

**Reproduced.** The user PATCH handler takes `currentUser.eventSelectors[0]` and changes its `eventId`. Existing assignments still reference candidates belonging to the original event. After moving a temporary selector from event A to B, one assignment linked a selector in B to a candidate in A. For users assigned to several events, the first relation is also an arbitrary edit target.

Source: [selector event update](/home/bahaa/platforme-selection/src/app/api/users/route.ts:415).

**Fix:** Address an explicit event membership. Create a separate membership for the destination event, preserve the original membership/history, and ensure assignment candidate/event boundaries agree.

### F07 — Migration history cannot recreate the current schema

**Reproduced during initial setup.** All four committed migrations applied successfully to a fresh database, but seeding failed because `users.selector_type` did not exist. The field exists in `schema.prisma` without a corresponding migration. The local `db push` used to start this app only repaired this machine; a fresh deployment still fails. `target_candidates` is another unmanaged column, added by request-time `ALTER TABLE` rather than a migration or Prisma field.

Sources: [User schema](/home/bahaa/platforme-selection/prisma/schema.prisma:15), [request-time DDL](/home/bahaa/platforme-selection/src/app/api/events/[id]/selectors/route.ts:33), `prisma/migrations/`.

**Fix:** Commit the missing migrations, model quota data in Prisma, remove schema changes from HTTP handlers, and verify migration deployment plus seeding against a fresh database.

### F08 — Role updates silently fail and production compilation is blocked

**Reproduced.** `selectorType` is declared inside the role-handling block and referenced outside that scope. The resulting ReferenceError is caught and logged, so PATCH returns HTTP 200 without saving `users.selector_type`. Changing a temporary RH user to Dev left their stored type as `RH`.

TypeScript and the production build fail at `users/route.ts:450` and `:453`. A third error at `login/page.tsx:50` invokes an optional `prompt()` function without checking that the function exists.

Sources: [scoped declaration](/home/bahaa/platforme-selection/src/app/api/users/route.ts:373), [invalid reference](/home/bahaa/platforme-selection/src/app/api/users/route.ts:450), [Google prompt](/home/bahaa/platforme-selection/src/app/login/page.tsx:50).

**Fix:** Build a typed role update once, persist it and membership changes in a transaction, and return failures accurately. Guard the optional Google method. Require type checking in the release checks.

### F09 — A public GET endpoint rewrites the database and grants demo administrators

**Source verified; not invoked against seeded records.** `/api/seed` is an unguarded GET that upserts privileged accounts, overwrites fixed event/candidate IDs, deletes administrator selector memberships, and appends logs. A visit, prefetch, or external request can mutate application data and restore hardcoded administrator access.

Source: [seed route](/home/bahaa/platforme-selection/src/app/api/seed/route.ts:4).

**Fix:** Remove this HTTP endpoint from production. Keep seeding in a controlled CLI workflow against explicitly selected development databases.

### F10 — Closed events still accept imports and final decision changes

**Reproduced.** A temporary event was closed through the event PATCH handler. A subsequent CSV import still inserted a candidate, and PATCHing a candidate's final status returned HTTP 200. History and previously exported acceptance lists can therefore change after closure.

Sources: [import event lookup](/home/bahaa/platforme-selection/src/app/api/candidates/import/route.ts:128), [decision route](/home/bahaa/platforme-selection/src/app/api/candidates/[candidateId]/decision/route.ts:26), [decision persistence](/home/bahaa/platforme-selection/src/lib/candidates.ts:153).

**Fix:** Check event state inside the same transaction as every import/evaluation/decision mutation. Define a separate explicit administrative correction workflow if closed-event edits are required.

## Medium findings

### F11 — Closing an event reports success when the update failed

**Reproduced.** POST `/api/events/2147483000/close` returned HTTP 200 with `success: true` and a CSV for an event that does not exist. The handler catches the failed database update and continues. Database outages can similarly produce a success response without actually closing the event. Repeated closure also overwrites the original closure timestamp.

Source: [swallowed close failure](/home/bahaa/platforme-selection/src/app/api/events/[id]/close/route.ts:28).

**Fix:** Return 404 for missing events, propagate persistence failures, and make closure idempotent. Only report success once the required state is durable.

### F12 — Dashboard statistics and empty states show fabricated data

**Source verified.** The selector dashboard always shows 20 assigned, 12 evaluated, 60% progression, and hardcoded candidate names/dates. The administrator dashboard uses fixed rejection/pending counts, substitutes 120 candidates for an empty event, and subtracts all applicants rather than accepted candidates when calculating remaining places. Empty selector candidate views substitute demo profiles with IDs 190–194, whose evaluation requests cannot work with the current service.

Sources: [selector statistics](/home/bahaa/platforme-selection/src/components/SelectorDashboardView.tsx:25), [administrator statistics](/home/bahaa/platforme-selection/src/app/events/[id]/page.tsx:109), [demo candidate fallback](/home/bahaa/platforme-selection/src/components/SelectorCandidatesView.tsx:145).

**Fix:** Calculate metrics from actual assignments/evaluations/final decisions and render honest empty/error states. Keep design fixtures in development-only previews.

### F13 — Candidate profiles do not read the importer/seed's field names

**Browser reproduced.** A seeded candidate with populated `competences` displayed “Aucune compétence renseignée.” The profile expects accented `Compétences`/`compétences` or `Skills`, while the importer and seed use `competences`. Likewise it reads `cv`/`CV` and `github`/`Github` instead of `cvUrl` and `githubUrl`, and does not display canonical `education`. Seeded project objects are converted with `String()`, producing `[object Object]`.

Sources: [skills rendering](/home/bahaa/platforme-selection/src/components/candidates/CandidateProfile.tsx:76), [link rendering](/home/bahaa/platforme-selection/src/components/candidates/CandidateProfile.tsx:211), [canonical import fields](/home/bahaa/platforme-selection/src/app/api/candidates/import/route.ts:277).

**Fix:** Normalize one candidate view model and use it consistently in the profile, stories, lists, importer, and exports.

### F14 — The general candidate list's “All” filter hides new imports

**Reproduced.** `status=all` translates to `finalStatus: { not: null }`, while newly imported candidates have a null status. In a temporary event containing two candidates, the API reported only one under “All”. The separate to-review route can expose the omitted rows, but the general candidate list's label and behavior disagree.

Source: [status mapping](/home/bahaa/platforme-selection/src/lib/candidates.ts:10).

**Fix:** Leave `finalStatus` unconstrained for the general “All” list. If the decisions page needs only decided rows, give that filter a distinct explicit meaning.

### F15 — CSV rows with extra cells crash the entire import

**Reproduced.** Uploading `nom,prenom,email` followed by `Audit,Extra,extra-audit@example.invalid,unexpected` returned HTTP 500 with an empty response. PapaParse puts extra fields in an array under `__parsed_extra`; the unmapped-column loop calls `.trim()` on that array. Parse errors are ignored whenever any parsed data exists.

Source: [unmapped column handling](/home/bahaa/platforme-selection/src/app/api/candidates/import/route.ts:291).

**Fix:** Handle parser errors per row and validate value types before using string methods. Return structured row errors for malformed input.

### F16 — Decision controls display success after failed requests

**Source verified.** `handleDecisionChange()` awaits `fetch()` but never checks `res.ok`. An HTTP 400/403/500 still changes the displayed status or removes the candidate from the list and reduces the total, although nothing was saved. Selector evaluation failures are also largely invisible to the person submitting them.

Sources: [final decision UI](/home/bahaa/platforme-selection/src/components/candidates/CandidateList.tsx:117), [selector submission UI](/home/bahaa/platforme-selection/src/components/SelectorCandidatesView.tsx:231).

**Fix:** Confirm a successful response before changing state, display the server error, and disable duplicate submissions while a write is pending.

### F17 — Failed session checks create an administrator UI session

**Browser/source verified.** When `/api/auth/me` returns 401 or throws, `AuthProvider` restores a role from localStorage or defaults to `MOCK_PROFILES.SUPER_ADMIN`. This fallback is not restricted to development. An invalid/expired session or transient session-service failure therefore promotes the UI to an administrator view. Page middleware blocks some direct production entries, but cannot make this client-side identity trustworthy, especially during navigation or after a session expires.

Source: [session fallback](/home/bahaa/platforme-selection/src/context/AuthContext.tsx:79).

**Fix:** Set the user to null on an invalid session and handle network failures explicitly. Put any mock identity behind an explicit development-only mechanism that cannot become production authority.

### F18 — History selection rates count evaluations instead of people

**Reproduced.** A closed temporary event with one accepted candidate and two accepting evaluations returned `candidatesCount: 1` and `acceptedCount: 2`. The history UI divides acceptedCount by candidatesCount and would display a 200% selection rate. A candidate receiving one acceptance and one rejection can contribute to both outcome counts regardless of their final decision.

Sources: [history aggregation](/home/bahaa/platforme-selection/src/app/api/history/route.ts:116), [selection rate calculation](/home/bahaa/platforme-selection/src/app/history/page.tsx:1568).

**Fix:** Calculate accepted/rejected candidate counts from `finalStatus`. Publish evaluation sentiment under separate names if it is still useful.

### F19 — Selector targets are presented as assigned work without creating assignments

**Reproduced.** Adding a selector with targetCandidates 3 returned `assignedCount: 3`, but their actual assignment count was zero. The global selector API uses real assignments, so it reports a different workload. Candidate imports also create no assignments, and the selector candidate endpoint simply returns all event candidates.

Source: [selector creation and target response](/home/bahaa/platforme-selection/src/app/api/events/[id]/selectors/route.ts:218).

**Fix:** Keep target quota and actual assigned count distinct. Implement explicit assignment distribution/rebalancing and restrict selector queues to their assignments.

### F20 — User email normalization disagrees with Google sign-in

**Source verified; OAuth round trip not exercised.** User creation/editing and selector lookup trim email addresses but preserve case. Google sign-in lowercases the verified email before an exact unique lookup. An account entered as `Person@Example.com` will not match `person@example.com` in PostgreSQL, preventing sign-in; differently cased duplicate rows can also be created.

Sources: [user insert](/home/bahaa/platforme-selection/src/app/api/users/route.ts:215), [Google account lookup](/home/bahaa/platforme-selection/src/app/api/auth/google/route.ts:33).

**Fix:** Apply the same lowercase/trim normalization to every identity write and lookup, reconcile existing duplicates, and enforce case-insensitive uniqueness.

## Fixed during this audit

The login page requested `/group 90.png` and `/vector 39.svg`, while the actual public assets are `Group 90.png` and `Vector 39.svg`. Both lowercase paths returned 404 on Linux. Corrected the two `src` values in [login/page.tsx](/home/bahaa/platforme-selection/src/app/login/page.tsx:142). All seven login images subsequently loaded with nonzero natural dimensions in the browser. No other application fixes were made.

## Additional follow-up observations

- `/admin/users` initializes an empty user array and defines `loadUsers()` without calling it on mount. The newer `/users` page does fetch users. Consolidate duplicate legacy screens and ensure all retained admin routes are protected.
- Candidate search requests have no cancellation or sequence guard, so a slower old request can overwrite a newer search. “Show more” also has no active pending state and can issue duplicate requests.
- Several read paths turn database errors into empty/demo data with HTTP 200. This makes outages appear to be valid empty states and makes operational failures harder to detect.
- User/selector/history listing queries load broad nested data sets before filtering/pagination. Move filtering, counting, and pagination into database queries before using large production datasets.
- CSV export quotes fields but does not neutralize spreadsheet formula prefixes. Review this before exporting untrusted imported names, comments, or other cells to Excel/Sheets.
- `target_candidates` DDL on GET/POST requires excessive database privileges and can acquire schema locks. Manage it through migrations instead.
- The current six tests include two smoke assertions and memory-store evaluation assertions. They do not cover real persistence, HTTP authorization, concurrent imports, migrations, event closure, or browser workflows, which explains why these failures coexist with a passing test suite.
- The installed default shell Node 20 does not satisfy the engine requirements of several locked packages; audit checks used the installed Node 24. Declare and document the supported runtime.

## Repair order

1. Close API authorization and public seeding gaps; upgrade affected runtime dependencies.
2. Repair migrations and compilation so clean installations and production builds work.
3. Persist selector evaluations; preserve historical work; fix assignment/event integrity.
4. Make imports concurrency-safe and enforce closed-event rules.
5. Correct UI field mapping, real statistics, response/error handling, and assignment queues.
6. Add regression tests for the reproduced failures, especially no-session access, database evaluation persistence, parallel imports, selector removal, and fresh migration deployment.

## Evidence

Saved artifacts: [audit evidence directory](/home/bahaa/.codex/visualizations/2026/11/22/01a20237-17f2-7092-8fbe-107d1e646115/audit).

- `platform-selection-audit-probes.json`: anonymous access, evaluation persistence, role updates, selector deletion, closed-event writes, CSV parsing, and attribution probes.
- `platform-selection-audit-more.txt`: cross-event assignment and parallel import results.
- `platform-selection-audit-dependencies.json`: registry dependency audit output.
- `platform-selection-audit-lint.txt`: full lint diagnostics.

Temporary test database records were removed after each probe group. Auto-increment sequences advanced as expected; the original seeded rows and counts remain intact. The in-memory evaluation fixture was exercised, but no existing PostgreSQL evaluation was changed. The application remains running at http://localhost:3000/.
