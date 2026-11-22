# Full UI audit — 22 November 2026

## Scope and evidence

Reviewed the product screens for administrators and RH selectors, including event lists, event administration/configuration, users, selector management/details, candidate lists, decisions, candidate profiles, selection queue, evaluation archive, closed-event history, logs and sign-in. Shared route aliases (`/events`, `/admin/users`, `/admin/history`, `/selectors`) reuse the same product components; the developer API tester was excluded.

The recorded final geometry sweep covers 12 main routes at 1440×900, 1024×768 and 375×667, plus users/history/sign-in at 320×568: **39 route/viewport checks**. Additional selector queue/archive, closed-event, dialog and keyboard checks were performed interactively. A further 1280×720 user-table check confirmed all action buttons remain visible.

Evidence: [geometry records](audits/full-ui-2026-11-22/full-ui-geometry.json), [corrected users table](audits/full-ui-2026-11-22/full-ui-users-fixed.png), [mobile selection](audits/full-ui-2026-11-22/full-ui-selector-mobile.png). Geometry checks found no page-level horizontal overflow, clipped table headers, broken completed images or visible error alerts in the recorded final states. Tables intentionally scroll internally when their columns cannot fit.

## Fixed findings

| Finding | Result |
| --- | --- |
| User-table count headers ran together and long identity text could cross cells | Short, clear labels; explicit six-column sizing; wrapping names/emails; compact readable headers. |
| User actions could leave the visible table area at smaller desktop widths | Table fits normal desktop widths; actions remain pinned to the right on narrower screens. |
| Last-row dropdown menus were clipped by the scrolling table | One portal menu renders above containers, stays inside the viewport, closes on outside click/scroll/Escape, and supports arrow-key navigation. |
| Candidate decision/filter widgets were mouse-only clickable text | Styled native selectors provide keyboard, touch and screen-reader behavior without clipped custom popovers. |
| Dialog keyboard behavior differed between forms | Shared dialog component traps Tab, handles Escape, restores prior focus, locks background scroll, and respects requests in progress. |
| Add-user validation used alerts and allowed repeat submissions | Required labelled controls, native role/event selects, inline server errors, and pending-state protection. |
| Create-event category used another custom mouse-oriented popup | Labelled native selector with the same form styling. |
| Sidebar submenu was a clickable div | Semantic button with expanded state and keyboard support. |
| Mobile selection showed many empty rows | Candidate cards and spreadsheet column choices omit empty/unavailable profile fields. Hidden names fall back to a dossier number. Zero/false response values remain readable. |
| Tiny phone sign-in layout wrapped awkwardly and artwork competed with content | Smaller responsive heading, clear spacing and subdued decorations behind readable content; unavailable sign-in is explicitly indicated. |
| Dashboard and candidate list briefly displayed zero/empty results during loading | Explicit loading states prevent misleading “all reviewed”/empty messages before data arrives. |
| Top bar included nonfunctional notifications/filter controls and a misleading login link on the account card | Removed dead controls; account identity is informational; search is hidden on screens that do not use it. |
| Navigation, status labels and form permissions exposed inconsistent wording | Clearer French navigation/decision labels, human-readable permission labels, compact mobile labels, no fake page-size dropdown. |
| Muted labels and accepted statuses were faint on pale surfaces | Shared darker text colors improve contrast while retaining the requested green action gradient. |
| Some mobile action controls were small | Larger touch targets for user-row actions and pagination. |

Earlier styling fixes remain in place: shared gradient actions, consistent Montserrat typography, edge-to-edge mobile selection, bounded mobile dialogs, readable log search/details and corrected modal/navigation stacking.

## Verification

- `npm run validate`: TypeScript and ESLint pass; **53 unit/UI tests pass**. The 18 database tests are deliberately skipped without explicit test-database configuration; this pass changes UI behavior, not database rules.
- New tests cover dialog Tab cycling/Escape/focus restoration, locked dialogs, labelled native selectors, portal user menus and arrow/Escape navigation.
- Browser checks verified user-menu visibility including the final row; native filters; dialog labels, initial focus and Escape; import and closure dialogs without submitting; selection scrolling and fixed actions; and disabled decisions/comments for a closed event.
- Production build result is recorded in `audits/full-ui-2026-11-22/full-ui-audit-build.txt`.

## Practical limits

Browser verification used the in-app browser. Firefox/Safari and every possible user-entered string were not exercised. Live Google sign-in and Sheets export still require deployment credentials; the unavailable sign-in state was reviewed. No users, candidates, decisions, imports or event closures were submitted during this audit. No claim of formal accessibility certification is made.
