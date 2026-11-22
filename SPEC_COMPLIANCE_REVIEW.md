# Specification compliance review — 22 November 2026

**Remediation update:** All eleven findings below now have implementation changes. The original audit is retained as a baseline; its findings describe the pre-fix behavior.

- S01/S10: administrator event configuration and API field permissions, with restricted defaults and explicit deny-all.
- S02/S06: import batches and source record provenance, complete authorized candidate responses/projects/CV/GitHub.
- S03: retryable atomic Google Sheets export to the original spreadsheet, four contact columns. Mocked transport and database retry tests pass; live Google verification requires credentials and a shared spreadsheet.
- S04/S05: concurrent quota enforcement and archival that preserves history.
- S07/S08: capacity controls, assignment shortfalls, live per-track metrics and candidate completion.
- S09/S11: paginated searchable audit logs, evaluation change history and selector archive.
- Stack: Express now serves the shared API handlers alongside the React/Next.js frontend.

Verification: 49 unit/UI tests and 18 separate PostgreSQL/API tests pass; lint and TypeScript checks pass. Dependency audit reports zero vulnerabilities. Production build and runtime checks pass (login 200, anonymous API 401, protected page redirects, development bypass ignored). Mobile scrolling and fixed controls were visually verified at 375×667. Tests verify the behaviors they cover, not every possible production condition.

Baseline: [supplied specification](</home/bahaa/.codex/attachments/baadb75f-65d2-4932-bb19-1cb01a735f8f/Pasted text.txt>). Later user instructions take precedence: the desktop spreadsheet, mobile candidate card with fixed actions, removal of reviewed candidates from the queue, local development auth bypass, and CSV import on the administrator's full event dashboard are intentional adaptations.

Scope: current source, existing unit/UI and database suites, and additional real-handler/database probes. The original review was read-only; the remediation update above records subsequent implementation work. Probe fixtures were created only in `platforme_selection_regression` and removed afterward. [Recorded probe results](/home/bahaa/platforme-selection/audits/spec-compliance-2026-11-22/probe-results.json) contain fictional data only.

## Findings, in recommended repair order

### S01 — Field permissions cannot be configured through the app and default to unrestricted access [P1]

**Requirements:** pages 2, 3 and 8: administrator configures which candidate information each selector type may view; selectors see only authorized fields.

There is an `EventFieldVisibility` table and read-side filtering, but no production UI or API to create/update its rules. New events have no rules. `visibleFields()` returns `null` for that case, and the filter treats `null` as unrestricted access. In addition, filtering handles email, telephone and extra data but always preserves first/last name; there is no general allowlist across candidate fields.

**Reproduced:** with zero visibility rules, an assigned RH selector received the candidate's email and bio. With an explicit `bio`-only rule, email was hidden, but the name was still returned.

**Needed:** an admin permissions editor and mutation API, explicit defaults per event/type, a deliberate policy for public identity fields, and tests covering every configurable field. Distinguish “no policy configured,” “allow all,” and “deny all.”

Sources: [permission resolution/filter](/home/bahaa/platforme-selection/src/lib/auth.ts:106), [visibility schema](/home/bahaa/platforme-selection/prisma/schema.prisma:54), [candidate identity serialization](/home/bahaa/platforme-selection/src/lib/candidate-detail.ts:91).

### S02 — Original CSV row correspondence is not preserved [P1]

**Requirements:** pages 1 and 3: retain the relationship between each candidate and its original file row.

The parser tracks source row numbers, but import discards those numbers and stores `++rowNumber`, starting after the event's previous maximum. Rejected, duplicate or blank records and subsequent imports break the source mapping. Only the event's most recent filename is retained; there is no per-import source identity.

**Reproduced:** after one invalid record, candidates from physical CSV lines 2, 4 and 5 were stored as rows 1, 2 and 3. This is more than a header-offset difference: gaps disappear.

**Needed:** retain an import/batch identifier and the original source row or record index separately from any internal event-wide sequence. Expose the mapping to admins. Define whether the index counts physical lines or CSV records, including multiline cells.

Sources: [parser source row](/home/bahaa/platforme-selection/src/lib/csv-import.ts:115), [import renumbering](/home/bahaa/platforme-selection/src/app/api/candidates/import/route.ts:31), [filename replacement](/home/bahaa/platforme-selection/src/app/api/candidates/import/route.ts:65).

### S03 — Google Sheets export is missing [P1]

**Requirements:** pages 1, 7 and 10: export accepted candidates into a new tab in the original Google Sheet, with Nom, Prénom, Email and Téléphone.

The app stores a Google Sheet URL, but no code writes to Sheets or creates a tab. Closure generates a downloadable CSV. The CSV also includes skills, bio and internal evaluation comments beyond the four requested contact fields.

**Reproduced:** closing the probe event returned CSV content with 11 columns and no Sheets result/tab identifier.

**Needed:** authorized Sheets access, spreadsheet identification, tab creation and row writing, retry/error handling, and an explicit policy for any extra exported information. Keep CSV as an optional fallback if desired; it does not fulfill the Sheets requirement.

Sources: [stored Sheet URL](/home/bahaa/platforme-selection/src/app/api/events/route.ts:55), [CSV-only export and columns](/home/bahaa/platforme-selection/src/app/api/events/[id]/close/route.ts:39), [download UI](/home/bahaa/platforme-selection/src/components/CloseEventModal.tsx:55).

### S04 — Maximum participant quota is not enforced [P1]

**Requirements:** page 3 specifies a maximum number of participants; page 6 requires remaining places.

Final acceptance updates the candidate without checking the event quota. The dashboard clamps remaining places to zero, hiding overbooking.

**Reproduced:** an event with a maximum of 1 accepted 2 candidates. Both decision requests returned 200, and export included both.

**Needed:** check acceptance capacity under the event lock; account for candidates already accepted, reversals, and concurrent requests. If overbooking is intentional, require an explicit override and display the excess instead of silently treating it as zero places remaining.

Sources: [final decision update](/home/bahaa/platforme-selection/src/lib/candidates.ts:163), [clamped remaining places](/home/bahaa/platforme-selection/src/app/events/[id]/page.tsx:130).

### S05 — A closed event can be deleted together with its evaluation history [P1]

**Requirements:** pages 5, 7 and 9: decision changes and history are retained after closure.

`DELETE /api/events/[id]` permits closed events and performs a hard delete. Cascading relations remove assignments, evaluations, evaluation histories and export records. This requires admin access, but there is no archive-only protection or closed-event retention rule.

**Reproduced:** deleting a closed probe event returned 200; its evaluation history count dropped from 2 to 0. Generic log rows do not replace the lost detailed history.

**Needed:** archive events, forbid deletion of closed/audited events, or define an explicit retention workflow. Keep historical records independently recoverable and audit any destructive operation.

Sources: [event deletion](/home/bahaa/platforme-selection/src/app/api/events/[id]/route.ts:87), [cascade relationships](/home/bahaa/platforme-selection/prisma/schema.prisma:66).

### S06 — Required candidate content is missing from the live selector workspace [P1]

**Requirements:** page 4 includes CV, GitHub, skills, projects and responses. The later layout changes replace Stories presentation, not the underlying candidate content.

The active workspace renders a fixed set of fields and projects, but never renders `cvUrl` or `githubUrl`, even though the service supplies both. Arbitrary imported response columns also are not shown. CSV project values are retained as strings, whereas the service only accepts project arrays, so an imported project column is not automatically usable as project cards.

A `CandidateStoriesModal` with CV/GitHub steps exists but has no callers; it is not the active selection flow.

**Needed:** display authorized CV/GitHub links and full responses in desktop/mobile views; map imported project data; ensure permission configuration and field visibility govern the rendered content.

Sources: [workspace columns and rendering](/home/bahaa/platforme-selection/src/components/SelectorCandidatesView.tsx:11), [service content mapping](/home/bahaa/platforme-selection/src/services/candidateService.ts:75), [unused Stories component](/home/bahaa/platforme-selection/src/components/CandidateStoriesModal.tsx:26).

### S07 — Under-assignment is silent and the administrator lacks a coverage-management workflow [P2]

**Requirements:** pages 3 and 4: allocate the configured number of distinct evaluators per track to each candidate.

Automatic distribution respects track counts, distinct assignments and selector workload caps when enough eligible capacity exists. When it cannot fulfill the configured counts, it simply stops. The import result does not report uncovered candidates/evaluation slots. There is no normal admin allocation/reassignment screen, and the event-selector PATCH endpoint does not update `targetCandidates`, so administrators cannot readily increase an active selector's workload cap.

**Reproduced:** importing 3 valid candidates with one RH selector capped at 1 left 2 candidates unassigned. Import returned 200 with inserted/error counts but no coverage warning. In a second probe, sufficient capacity successfully produced 3 RH and 3 Technique assignments per candidate, with 6 distinct users; running allocation twice did not create duplicates.

**Needed:** report assigned, partially assigned and unassigned candidates; expose missing slots by track; provide an admin workload/assignment adjustment flow and rerun distribution safely.

Sources: [capacity-limited distribution](/home/bahaa/platforme-selection/src/lib/assignments.ts:24), [import response](/home/bahaa/platforme-selection/src/app/api/candidates/import/route.ts:80), [selector PATCH fields](/home/bahaa/platforme-selection/src/app/api/events/[id]/selectors/[selectorId]/route.ts:32).

### S08 — Admin dashboard is incomplete and contains misleading/static metrics [P2]

**Requirements:** page 6 lists candidate count, assigned count, required/completed/remaining evaluations, acceptances, rejections, pending, selector progression, RH/Technique progression, fully evaluated candidates and remaining places.

Implemented: final-status counts used in calculations, remaining places, aggregate RH/Technique progress, candidate total progress, and per-selector reviewed/assigned progress on the selector screen.

Gaps:

- The card labelled “Affectées” uses `candidates.length`, including unassigned candidates. The capacity probe demonstrates that these can differ (3 candidates versus 1 assigned).
- `+6% aujourd'hui` and `-2% aujourd'hui` are literal strings, not calculated trends.
- The dashboard lacks a complete explicit summary of required/completed/remaining evaluation slots, fully evaluated candidates, and accepted candidates.
- Candidate lists expose total completed/required counts, but not the requested per-candidate RH 2/3, Technique 3/3, total 5/6 breakdown.
- Aggregate progress can include historical evaluations of inactive memberships; its active-versus-historical interpretation is not defined.

**Needed:** aggregate metrics from a shared definition of assignment/evaluation coverage, separate candidate outcomes from selector votes, remove uncomputed trends, and show per-track candidate completion.

Sources: [dashboard calculations](/home/bahaa/platforme-selection/src/app/events/[id]/page.tsx:126), [static trend strings](/home/bahaa/platforme-selection/src/app/events/[id]/page.tsx:235), [candidate total progress](/home/bahaa/platforme-selection/src/lib/candidates.ts:124), [real selector progression](/home/bahaa/platforme-selection/src/app/events/[id]/selectors/page.tsx:333).

### S09 — Audit history is only partially recorded and exposed [P2]

**Requirements:** pages 5 and 9: login, event changes, CSV imports, selector creation/modification, assignments, evaluations, decision/comment changes, closure and exports, each with actor/entity/time.

Implemented: generic log records for event creation/modification, CSV import, user changes, evaluations, final decisions, selector removal and closure. Evaluation upserts also store previous/new decisions and comments in `EvaluationHistory`.

Missing/incomplete:

- Google login updates `lastLoginAt` but writes no login log.
- Adding selectors, PATCHing memberships and creating assignments do not write the corresponding logs.
- Re-export creates an `Export` record but no separate export log in the central log feed.
- `EvaluationHistory` is not included in candidate-detail responses, so the profile's history tab does not expose the actual sequence of decision/comment edits.
- `/api/logs` returns only the latest 50 records and provides no pagination to reach older actions. Badge classification also looks for French substrings while actions use English constants, so several badges are misclassified.

**Reproduced:** two evaluation edits generated two retained history records. Recorded probe logs contained imports, final decisions, evaluation submissions and closure, but no assignment/export action records.

**Needed:** record all required events transactionally, expose detailed decision/comment histories, and paginate/search the complete log feed.

Sources: [Google login without log](/home/bahaa/platforme-selection/src/app/api/auth/google/route.ts:72), [assignment creation](/home/bahaa/platforme-selection/src/lib/assignments.ts:45), [selector creation](/home/bahaa/platforme-selection/src/app/api/events/[id]/selectors/route.ts:82), [evaluation history persistence](/home/bahaa/platforme-selection/src/services/candidateService.ts:152), [limited log feed](/home/bahaa/platforme-selection/src/services/dataService.ts:24), [candidate-detail payload](/home/bahaa/platforme-selection/src/lib/candidate-detail.ts:48).

### S10 — Existing event configuration is API-only [P2]

**Requirements:** pages 2 and 3: the administrator manages events and configures required evaluation counts and permissions.

The creation modal captures name, quota, Sheet URL and RH/Technique evaluation counts. A PATCH API can update event fields, but the maintained admin event dashboard has no normal edit/configuration UI. The development API tester is the only frontend caller of that event PATCH route. Field-permission mutation is absent entirely (S01).

**Needed:** an administrator configuration screen for existing events, with current values, validation, closed-event restrictions and clear assignment consequences when evaluation requirements change.

Sources: [creation form](/home/bahaa/platforme-selection/src/components/AddEventModal.tsx:38), [event PATCH](/home/bahaa/platforme-selection/src/app/api/events/[id]/route.ts:26), [development-only caller](/home/bahaa/platforme-selection/src/app/dev/api-tester/page.tsx:181).

### S11 — Removing completed candidates leaves no separate selector review/history view [P2]

**Requirements:** pages 5 and 7 describe retained decisions/history and accessible decisions after closure. Your subsequent instruction requires candidates to leave the active selector list after a saved decision.

Queue removal is correctly implemented and intentional. However, the same workspace is used by the selector's direct candidate-detail page and filters out all previously decided candidates, including `en_attente`. The dashboard candidate list does the same. Closed events disappear from the normal active-event list and the History page is admin-only. The API retains a selector's own evaluation data, but there is no separate user-facing view to read past decisions or modify an evaluation/comment.

**Needed:** retain the pending-only review queue while adding a separate “Mes évaluations”/archive view for authorized past decisions and, if permitted by product policy, edits before closure. Closed events should remain read-only.

Sources: [reviewed-candidate filtering](/home/bahaa/platforme-selection/src/components/SelectorCandidatesView.tsx:60), [selector detail reuses queue](/home/bahaa/platforme-selection/src/components/candidates/CandidateProfile.tsx:69), [active-only event list](/home/bahaa/platforme-selection/src/services/dataService.ts:85), [protected history page](/home/bahaa/platforme-selection/src/proxy.ts:10).

## Requirement coverage matrix

| Specification area | Status | Assessment |
| --- | --- | --- |
| Multiple events and SQL data model | Implemented | PostgreSQL models cover users/events/candidates/memberships/assignments/evaluations/history/exports. |
| Event creation | Implemented with workflow adaptation | Name, quota, Sheet URL and evaluation counts captured; CSV import now occurs on the full admin dashboard at your request. |
| Manage existing event configuration | Partial | Mutation API exists; normal admin editing UI missing (S10). |
| CSV import and duplicate/error handling | Implemented | Required headers, parsing, normalization, per-row errors, duplicate checks, transaction/locking and automatic allocation are present. |
| Original file/row correspondence | Incorrect | Internal sequence replaces original rows; no batch-level provenance (S02). |
| RH/Technique users and admin restrictions | Substantially implemented | Signed sessions, active-user checks, API role restrictions and assigned-candidate scope; field policy gaps remain (S01). |
| Google authentication | Implemented in source, externally unverified | ID-token verification and database roles exist. Local Google client ID is unset; an actual OAuth round trip was not tested. |
| Development role switching | Intentional local-only adaptation | Requested bypass is enabled locally and gated to `NODE_ENV=development`; tests cover production exclusion. |
| Field configuration and visibility | Partial / unsafe default | Filtering exists, but editor/API, explicit defaults and complete field coverage are missing (S01). |
| Distinct configured evaluators | Works with adequate capacity | Probe confirmed 3 RH + 3 Technique distinct users and idempotent allocation; shortage management missing (S07). |
| Desktop/mobile selection layout | Intentional adaptation | Spreadsheet with pinned per-row actions; mobile card, scroll and fixed bottom buttons follow your newer instructions instead of Stories. |
| Full authorized candidate content | Partial | Skills, fixed fields, notes and array projects render; CV/GitHub and arbitrary responses are missing from live workspace (S06). |
| Save three decisions, comment, actor, track, timestamp | Implemented | Transactional DB upsert linked to actor assignment; verified by real-handler tests and probes. |
| Persist changes to decision/comment history | Backend implemented, UI partial | Old/new values stored; detailed history not exposed (S09). |
| Remove saved candidates from review queue | Implemented | All three decisions disappear and stay absent after reload; failed saves retain the candidate/comment. |
| Dashboard and per-track tracking | Partial | Core computed progress exists, but assignment count is incorrect and several required summaries are missing (S08). |
| Participant maximum | Not enforced | Probe accepted 2 for quota 1 (S04). |
| Closure blocks further evaluations | Implemented | Probe returned 409 after closure; regression suite also covers later imports/final decisions. |
| Decisions/history retained after closure | Partial | Records survive closure, but closed-event deletion destroys them (S05); selector archive UI missing (S11). |
| Accepted-candidate export | CSV only | Accepted-only CSV works; Google Sheets tab export missing (S03). |
| Complete user/action/entity/time log | Partial | Multiple required actions absent; only latest 50 exposed (S09). |
| React frontend / SQL database | Implemented | React with PostgreSQL. |
| Express backend | Architecture deviation | Backend uses Next.js Route Handlers, not Express. Functional acceptance can allow this, but literal stack compliance requires explicit agreement. |

## Verification and limits

- `npm run validate`: type checking and lint pass; **41 unit/UI tests pass**, with database tests skipped by default.
- Isolated `npm run test:integration`: **15 database/API tests pass**.
- Additional real-handler probes confirm import gaps, permission defaults, over-quota acceptance, closed-event history deletion, adequate-capacity 3+3 distribution, evaluation-history persistence and closed-event write blocking. See recorded JSON.
- No production build was rerun for this audit. No app source was changed.
- OAuth sign-in and Google Sheets writes were not exercised: local Google client configuration is absent, and no Sheets write integration exists.
- Existing regression tests do not establish browser compatibility across every device/browser. Mobile scrolling and the new desktop/mobile layout were checked earlier in this session, rather than re-audited on every browser here.
- This review supersedes any inference that “all 20 earlier bugs fixed” meant “the entire specification implemented.” Those are different acceptance criteria.

## Recommended implementation sequence

1. Define and expose permission policy; preserve original import provenance; enforce participant limits; protect closed-event retention.
2. Add missing candidate document/content views, event editing and assignment coverage management.
3. Complete dashboard summaries, evaluation archives and complete audit logging.
4. Integrate Google Sheets with a verified Google authentication configuration and end-to-end acceptance tests.
