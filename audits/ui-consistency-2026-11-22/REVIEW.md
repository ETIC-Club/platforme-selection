# UI review and fixes

Reviewed desktop selector management, event administration, log search, mobile selection/archive, mobile users/add-user dialog and history/details dialog. Mobile viewport: 375 × 667. No candidate decisions or production data were changed in this UI review; search and modal checks were read-only.

Fixed:
- Bare, narrow log-search input with clipped placeholder: labelled responsive search panel, proper field height and padding, search icon, focus treatment and mobile full-width submit.
- Log table exposed raw action codes/JSON and split identifiers awkwardly: readable action labels/badges, human-readable details and separate actor/role hierarchy.
- Duplicate inert top-bar search on logs: removed in favor of the functional page search. Other page search inputs now have consistent placeholders and accessible labels.
- Mixed fonts and native control typography: shared loaded Montserrat family, removed duplicated legacy Gotham declarations.
- Green actions varied in gradients, radii and shadows: shared action CSS module and root tokens, including modals and selection actions.
- Mobile selection outer gutters: full-width white candidate surface, fixed bottom controls, content remains scrollable.
- Mobile users heading/button crowding and tiny action label: compact French heading and readable action sizing.
- Purple filters differed from ETIC palette: consistent neutral/mint filter states.
- Short-screen modal overflow and navigation drawn above modal backdrops: bounded scrollable dialogs and corrected navigation stacking.
- History details became a very long column on small phones: two-column statistics, readable labels and comfortably sized action links.
- Rejected-status color referenced an undefined token: corrected to the shared red token.
- Focus outlines were suppressed by local styles: consistent visible keyboard focus ring. Motion respects reduced-motion preferences.

Verification: desktop and mobile search submit/empty-results/restoration flow; no document-level horizontal overflow on checked mobile log/user/history screens; mobile modal geometry and layering; selector card/controls inspected visually. `npm run validate` passes (49 unit/UI tests, database suite skipped for this styling pass); `npm run build` passes. Existing database/API verification is recorded separately under the specification review.
