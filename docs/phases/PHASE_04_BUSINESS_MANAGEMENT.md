# Phase 04 — Business & Opportunity Management

Phase 04.7 correction, database, regression, browser and export evidence is recorded in [the final integration report](PHASE_04_7_FINAL_INTEGRATION_REPORT.md). The owner-only Participant submission/withdrawal workflow is verified. Genuine Admin approval/publication, physical-device acceptance and production security remain open; this does not declare the complete application production-ready.

Vault Ventures Mobile App · PHASE 04.1 ACCEPTED FOR DEVELOPMENT CONTINUATION

Physical-device acceptance and visual refinement remain open. The [approved Phase 04.2 contract](PHASE_04_2_CONTRACT_PROPOSAL.md) records the fields, checkpoint, autosave boundaries and deferred funding slot.

Phase 04.2 is accepted for development continuation. The owner approved the [Phase 04.3 funding and professional requirements contract](PHASE_04_3_CONTRACT_PROPOSAL.md).

Phase 04.3 is accepted for development continuation. The owner approved the [Phase 04.4 local draft-file contract](PHASE_04_4_CONTRACT_PROPOSAL.md).

Phase 04.5 begins with the [Participant backend quality audit](PHASE_04_5_BACKEND_QUALITY_AUDIT.md). The [deterministic Readiness contract](PHASE_04_5_CONTRACT_PROPOSAL.md) awaits scoped approval. Phase 04.4 physical-device, visual and production-security limitations remain open.

## Phase 04.4 implementation

- Logo/Cover have one private static JPEG, PNG or WebP slot apiece. Each permits 5 MiB, 4,096 px longest edge and at most 12 MP. Sharp validates and re-encodes without retaining EXIF. Pitch Deck and Business Plan each allow one 10 MiB unencrypted PDF with a standard cross-reference table in synthetic QA mode. Stage tags are saved metadata. No malware scanner runs.
- The local-only API checks the loopback peer, explicit flags and current Founder session, account status, ownership, draft state and file association. The PDF flag additionally requires a reserved fixture account. The owner can download a PDF as an attachment. Native uses temporary file hand-off through Expo Sharing; browser uses a short-lived object URL. Protected media URLs are never public and bearer credentials stay in headers.
- `20261209150000_participant_business_files` adds `protected_files`, `business_documents` and `business_file_operations`. The versioned migration was exercised on isolated MariaDB before applying to development. Multipart parsing is bounded, with one mutation per owner and four in flight globally, timed uploads, a configurable rate cap and a default 512 MiB storage quota. Quota includes retained and detached files and outstanding generated staging files.
- Files are validated before private staging. An active association becomes readable only after DB commit. A definitive database failure removes only the new uncommitted staged/final bytes. Ambiguous commits retain inaccessible bytes until reconciled. Removal detaches the association and preserves previously committed bytes. Replays return current active files and revision.
- Details and the saved Basics/Review areas expose file controls; My Businesses and Founder Home load the active logo by Business/file identity and use an initials fallback. Saves keep wizard values and the checkpoint. BDT displays fixed two decimals, and a single skill uses singular grammar. Protected previews are released on scope changes where supported. Upload status is indeterminate.
- Local PDF support is intentionally restricted to non-sensitive QA fixtures. Production storage, full PDF parser compatibility, scanning, public sharing, publication and permanent retention/deletion remain outside this slice.

### Phase 04.4 file inventory

- Backend and database: `services/api/.env.example`, `services/api/package.json`, `services/api/package-lock.json`, `services/api/src/modules/businesses/business.routes.js`, `services/api/src/modules/businesses/business.files.js`, `database/migrations/20261209150000_participant_business_files.sql`.
- Mobile: `apps/mobile/app.json`, `apps/mobile/package.json`, `apps/mobile/package-lock.json`, `apps/mobile/src/app/businesses.tsx`, `apps/mobile/src/components/FormField.tsx`, `apps/mobile/src/services/businessApi.ts`, `apps/mobile/src/services/businessFilesApi.ts`, `apps/mobile/src/utils/formatBdt.ts`, `apps/mobile/src/workspace/BusinessOverview.tsx`, `apps/mobile/src/workspace/BusinessFileImage.tsx`, `apps/mobile/src/workspace/BusinessFilesPanel.tsx`.
- Tests: `apps/mobile/test/business-browser.cjs`, `apps/mobile/test/foundation-session.test.cjs`, `services/api/test/business-file-fixtures.js`, `services/api/test/business.integration.test.js`, `services/api/test/migrations.test.js`.
- Documentation: `docs/DECISIONS 2_REV6.md`, `docs/API_Contract.md`, `docs/Database_Design.md`, `docs/Backend_Functional_Specification.md`, `docs/Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md`, `docs/phases/PHASE_03_HOME_DASHBOARD.md`, `docs/phases/PHASE_04_4_CONTRACT_PROPOSAL.md`, and this file.

Branch `feature/alvi-profiles`; Phase 04.4 changes are unstaged alongside pre-existing worktree edits.

### Phase 04.4 evidence

- MariaDB 10.4.32 isolated migration and Business HTTP suites passed before development deployment. The development ledger was read back at 20 entries. Verified image/PDF persistence, actual-content and size rejection, unauthorized access and associations, no-store delivery, stale versions, replay, failed-write cleanup, old file preservation and quota rejection.
- Mobile regression 18 passed. Participant API regression 77 passed and one opt-in Signup/Profile/OTP test skipped in the default run. The opt-in test passed separately. TypeScript, Expo lint, backend syntax and Git diff checks passed. Expo Web, Android and iOS export succeeded.
- The final isolated run also verified successful replacement, old UUID denial after replacement, detach, non-regressing replay after detach, denial of unscanned PDFs for non-fixture accounts, and no persisted bytes when an upload was interrupted and its session revoked.
- Final exported Web app passed real sign-in, draft creation, logo and cover upload, lost-response recovery with the same operation key, invalid PDF rejection, valid Stage 3 metadata, authenticated attachment download with exact fixture bytes, list/Home logo display, fresh sign-in and seven-step Review. Browser inputs used generated QA files only.
- Existing wizard live regression passed. Home and My Businesses matched at Review, and BDT displayed fixed precision with a single focused-field border. Evidence: `apps/mobile/.expo/phase044-preapproval-visual`, including `funding-requirement-390.png`, `home-review-checkpoint-390.png` and `my-businesses-390.png`.
- The media evidence directory is `apps/mobile/.expo/phase044-visual`. It contains 45 PNGs across 360, 390 and 430 logical pixels. The exact 390-pixel filenames follow.

| Evidence | Filename |
|---|---|
| Empty Home | `home-empty-390.png` |
| Draft with no media | `details-without-media-390.png` |
| Media management | `media-management-390.png` |
| Selected logo | `logo-preview-390.png` |
| Upload state | `upload-progress-390.png` |
| Lost-response recovery | `upload-retry-390.png` |
| Selected cover | `cover-preview-390.png` |
| Invalid PDF | `invalid-file-390.png` |
| Saved PDF and metadata | `documents-saved-390.png` |
| Authorized attachment download | `authorized-document-download-390.png` |
| Saved logo and cover | `details-with-media-390.png` |
| Founder Home with logo | `founder-dashboard-media-390.png` |
| My Businesses with logo | `my-businesses-media-390.png` |
| Persisted after sign-in | `files-after-sign-in-390.png` |
| Saved files in Review | `review-media-390.png` |

The first preapproval browser runner timed out awaiting export; a rerun passed. An initial typecheck found a closure narrowing issue and an initial integration run found a duplicate test identifier; both were corrected. Dependency audit returned nonzero for advisory findings including pre-existing `cross-spawn`; dependency remediation was kept separate. Windows storage relies on the configured private directory's inherited ACL; the application does not audit that ACL. Physical picker, native external viewer, device storage cleanup and accessibility acceptance remain open. No native-device result or malware-scanning result is claimed.

## Phase 04.3 implementation

- Step 4 continues to capture the existing Team summary and separately saves the Business's required skills and capability note. The picker searches the shared `skill` catalogue, displays selected skills as removable chips, and keeps saved inactive skills visible.
- Step 5 saves the declared BDT target and intended use. The target is a string across the API boundary and DECIMAL(18,2) in MariaDB. Zero, unspecified and invalid amounts have distinct handling. Existing BDT formatting is reused for saved display.
- Steps 4 and 5 use the existing Continue / Save and Exit transaction. Business fields, normalized links, checkpoint and revision either all commit or roll back. Old idempotency fingerprints remain valid for equivalent requests without new fields. The same If-Match protects requirement-only updates.
- Review and Details display server-confirmed requirements and route to the relevant steps. My Businesses and Founder Home show per-Business target, skill count and/or resume location from the owner API. Home totals retain their existing definitions. The wizard measures position and started information groups separately from readiness.
- Multiline fields have a roomier editor, count and visible focus border. The wizard uses compact paired actions, inline Review links and tighter grouped requirement sections. Chrome images cover the exported app at mobile logical widths. Native keyboard, safe area and physical-device acceptance remain open.
- `20261209140000_participant_business_requirements` adds nullable Business funding and capability columns, adds a Funding checkpoint value, and creates `business_required_skills` with a composite primary key, foreign keys and a reverse lookup index. The migration passed on isolated MariaDB 10.4.32 with Phase 04.1 and Phase 04.2 upgrade fixtures before it was applied to development.
- The declared funding target is planning information, not a transaction. Structured professional experience, availability and compensation demand were added in later Phase 04 work; readiness assessment is implemented in Phase 04.5. Individual openings, binding investment terms (outside the scoped private nonbinding intent), multi-investor rules, public discovery, Admin-authorized publication, hiring and matching remain deferred or externally gated.

### Phase 04.3 changed files

- Database and API: `database/migrations/20261209140000_participant_business_requirements.sql`, `services/api/src/app.js`, `services/api/src/modules/businesses/business.routes.js`.
- Mobile: `apps/mobile/src/app/businesses.tsx`, `apps/mobile/src/components/FormField.tsx`, `apps/mobile/src/services/businessApi.ts`, `apps/mobile/src/workspace/BusinessOverview.tsx`, `apps/mobile/src/workspace/BusinessSkillPicker.tsx`.
- Tests: `apps/mobile/test/business-browser.cjs`, `services/api/test/business.integration.test.js`, `services/api/test/migrations.test.js`.
- Documentation: `docs/DECISIONS 2_REV6.md`, `docs/API_Contract.md`, `docs/Backend_Functional_Specification.md`, `docs/Database_Design.md`, `docs/Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md`, `docs/phases/PHASE_03_HOME_DASHBOARD.md`, `docs/phases/PHASE_04_3_CONTRACT_PROPOSAL.md`, and this file.

Branch: `feature/alvi-profiles`. Phase 04.3 files are unstaged alongside earlier worktree changes.

### Phase 04.3 verification

- Development ledger verified at 19 entries with `20261209140000_participant_business_requirements` last.
- Mobile regression: 17 passed. Participant API regression: 77 passed with the opt-in Signup/Profile/OTP case skipped by default and passed separately. Business HTTP/MariaDB integration passed, including the pre-migration fixtures, exact maximum and zero funding, rejected invalid amounts and references, inactive skill retention, stale requirements, and forced link-write rollback with revision and checkpoint unchanged.
- Chrome journey uses the actual Web export, local Participant endpoints and safe synthetic Founder fixtures. It covers skill search, selection, removal, Funding validation and failed-save recovery, saved-step resume, saved-only Review, Details, editing both requirement groups, Home refresh, fresh sign-in and old draft compatibility. Evidence is under `apps/mobile/.expo/phase043-visual/` at 360, 390 and 430 logical pixels.
- Physical-device acceptance and native keyboard, screen reader and in-flight role/session transition checks remain open. The default API and mobile suites exercise owner/role guards and stale authentication responses.
- Legacy compatibility checks used the supplied defect summary and Phase 04.1/04.2 evidence. The standalone historical audit report was not located in the inspected repository files.
- Resume verification confirmed the final Web, Android and iOS export exited successfully. The live browser suite passed again against that final Web export and regenerated 78 screenshots of 26 states at 360, 390 and 430 logical pixels. The Funding screenshot confirms corrected input clears the earlier validation error and displays the grouped BDT preview. Chrome still draws an inner focus ring on the focused multiline input alongside the field border.
- Final TypeScript, Expo lint, backend syntax and Git diff checks passed. The index had no staged entries.

## Phase 04.2 implementation

- Current owner-approved seven-step flow (2026-12-13): Business Basics, Business Model, Market & Competition, Team & Founder Capability, Funding & Requirements, Traction & Customer Validation, Review. Funding is editable at step 5 under the later scoped Phase 04.3/04.10A field approvals. List and Details report saved information groups; populated groups are descriptive and carry no readiness meaning.
- Continue and Save and Exit write edited fields and the checkpoint using the same owner-scoped Business resource. Back within the wizard keeps in-memory values. Review reads only confirmed values and links back to editable groups. A fresh session reads the current saved values and server checkpoint.
- An unanswered create is retried manually using the original operation key and request body. Conflicting edits show local changes beside the latest saved version before reapplication. The revision remains internal to the client and server.
- `20261209130000_participant_business_wizard` adds four nullable typed summary columns and a nullable checked checkpoint. Isolated MariaDB 10.4.32 verification applied the base ledger, created a Phase 04.1 draft before migration, migrated and checked that the draft survived with a null checkpoint, and reran the ledger. The development ledger contains 18 entries.
- Funding, professional requirements, publication, approvals, readiness, disclosure policy and other pending decisions remain outside this scope.

### Phase 04.2 changed files

- Database and API: `database/migrations/20261209130000_participant_business_wizard.sql`, `services/api/src/app.js`, `services/api/src/modules/businesses/business.routes.js`.
- Mobile: `apps/mobile/src/app/businesses.tsx`, `apps/mobile/src/services/businessApi.ts`, `apps/mobile/src/workspace/BusinessOverview.tsx`, `apps/mobile/src/workspace/PrimaryNavigation.tsx`.
- Tests: `apps/mobile/test/business-browser.cjs`, `services/api/test/business.integration.test.js`, `services/api/test/migrations.test.js`.
- Documentation: `docs/DECISIONS 2_REV6.md`, `docs/Database_Design.md`, `docs/API_Contract.md`, `docs/Backend_Functional_Specification.md`, `docs/Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md`, `docs/phases/PHASE_03_HOME_DASHBOARD.md`, `docs/phases/PHASE_04_2_CONTRACT_PROPOSAL.md`, and this file.

Branch: `feature/alvi-profiles`. Phase 04.2 changes are unstaged alongside prior worktree changes.

### Phase 04.2 verification

- Mobile regression: 17 passed. TypeScript, Expo lint, backend syntax and Git diff checks passed. Expo Web, Android and iOS exports succeeded.
- Participant API regression: 77 passed. The default run skipped the local opt-in Signup/Profile/OTP integration, which passed separately.
- The isolated Business HTTP suite verified the existing protections and new checkpoint and summary fields. It ran against MariaDB 10.4.32 with the full versioned ledger.
- The Chrome harness lives at `apps/mobile/test/business-browser.cjs`. Historical Phase 04.2 runs use `BUSINESS_VISUAL_PHASE=042`; the current approved wizard, Funding/Requirements, and Readiness regression uses `BUSINESS_VISUAL_PHASE=0412` with artifact prefix `phase0412`. It loads the actual Expo Web export and sends requests to the Participant API and an isolated local MariaDB schema. It checks horizontal overflow at 360, 390 and 430 logical pixels. The current flow also covers invalid catalogue retry, uncertain create recovery, backward navigation, save/exit and resume, stale-write conflict/reapply, funding validation and retry, saved Review, legacy draft compatibility, and Readiness history.
- The final Chrome run passed sign-in, create, rejected catalogue validation, same-key retry, backward navigation, Save and Exit, Home refresh, saved-step resume, stale-edit comparison and explicit reapplication, saved-only Review, Details, fresh sign-in and recovery from an unavailable summary response. A draft created with the Phase 04.1 payload reopened at Basics. There are 51 screenshots of 17 states across the three widths.
- Physical-device acceptance and native keyboard validation remain open.

## Phase 04.1 implementation scope

See the scoped owner approval in the Decision Register. Overall Phase 04 remains open.

| Requirements | Phase 04.1 implementation | Deferred |
|---|---|---|
| FEAT-009, BIZ-001/002/007/008, BE-BIZ, MOB-050/102, AC-024 | Private create, list, detail and edit; saved state can be reopened by its owner. Unsaved field values are held in memory. | Seven-step wizard, checkpoint autosave, publication portion of AC-024 |
| FEAT-030, DSH-001–005, BE-DSH | Owner-wide totals, draft count and latest three updates on Founder Home | Readiness, matching, deals and finance |
| BIZ-003–006/009–012 | Approval-dependent flows excluded from this slice | Funding, skills, review, disclosure, documents and lifecycle |

The additive Business migration uses an internal bigint key, a unique public UUID, a restrictive Founder membership FK, catalogue FKs and an owner-scoped unique operation key. Requests normalize the five optional fields and validate catalogue codes. A request fingerprint prevents key reuse with changed content. PATCH checks the quoted revision before applying edits under the account lock. No lifecycle writes are exposed.

The full phase still depends on exact later field definitions, media and document storage/disclosure, versioned readiness and rubric thresholds, verification gates, approval and reviewed-revision integrity, editing after submission, rejection/resubmission, DEC-031, G-09/DEC-006, DEC-039, opening versus requirement granularity, and Business membership/delegation policy.

### Phase 04.1 verified checks

- Mobile regression: 17 passed. TypeScript and Expo lint exited successfully.
- Participant API regression: 77 passed, one opt-in test skipped in the default run. That local signup/Profile/OTP integration passed when run separately.
- Business-specific HTTP integration: one passed on an isolated MariaDB 10.4.32 instance. It exercised unauthenticated and non-Founder denial, owner isolation, concurrent duplicate create, key/body conflict, round-trip storage of all five fields, protected-field rejection, unknown catalogue value, concurrent stale edits, forced write failure with rollback and sanitized response, multi-page counts, active-role switch and session revocation. It applied the complete 17-entry migration ledger and reran it successfully.
- Development database: applied the new migration after the isolated check. The runner reported all 16 prior checksums already applied.
- Expo export completed for Web, Android and iOS. Backend syntax and Git diff checks passed.

Physical Android and iOS acceptance remains open. Review the draft flow, role isolation, safe areas, editor keyboard/scrolling and device-side network recovery on physical devices.

### Live application evidence

`node test/business-browser.cjs` in `apps/mobile` exercised the Expo web export with a synthetic Founder, real sign-in and the local Participant API/MariaDB. The journey covered empty Home and list, create, same-operation retry after the successful HTTP response was intentionally dropped, exact count of one, details, edit, updated Home, fresh sign-in and manual recovery from an injected summary 503. The network interruption and 503 were injected in the test harness. Successful writes and reads used the real API.

Thirty full-height Chrome screenshots at 360, 390 and 430 logical pixels are under `apps/mobile/.expo/phase041-visual/`. Filename prefixes are `home-empty`, `list-empty`, `new-business`, `create-response-lost`, `business-details`, `home-saved`, `my-businesses`, `edit-business`, `home-edited` and `home-server-error`. Compared with the local Founder reference under `phase038-reference-visual`, the live screen follows the cream background, evergreen overview, gold accents, and Business-first hierarchy. Its metric cards display owned and draft totals. Other domain sections reflect current service availability.

### Phase 04.1 file inventory

- Governance and scope: `docs/DECISIONS 2_REV6.md`, `docs/Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md`, `docs/Backend_Functional_Specification.md`, `docs/Database_Design.md`, `docs/API_Contract.md`, `docs/phases/PHASE_03_HOME_DASHBOARD.md`, and this file.
- Database and API: `database/migrations/20261209120000_participant_business_drafts.sql`, `services/api/src/app.js`, `services/api/src/modules/businesses/business.routes.js`.
- Mobile: `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/app/businesses.tsx`, `apps/mobile/src/services/businessApi.ts`, `apps/mobile/src/workspace/BusinessOverview.tsx`, `apps/mobile/src/workspace/FounderDashboard.tsx`, `apps/mobile/src/workspace/DashboardSections.tsx`, `apps/mobile/src/workspace/PrimaryNavigation.tsx`.
- Tests: `services/api/test/migrations.test.js`, `services/api/test/business.integration.test.js`, `apps/mobile/test/foundation-session.test.cjs`, `apps/mobile/test/business-browser.cjs`.

The branch is `feature/alvi-profiles`. The worktree includes pre-existing edits and Phase 04.1 additions. The Phase 04.1 changes are unstaged.

## 1. Agent Role

Act as senior product/mobile, backend, database, UX and QA engineer. Alvi leads Participant delivery; coordinate Faiza-owned surfaces wherever this phase consumes them.

## 2. Authoritative Sources

Apply [Master Development Prompt](../MASTER_DEVELOPMENT_PROMPT.md). Read [DECISIONS 2_REV6.md](../DECISIONS%202_REV6.md), [Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md](../Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md), [Backend_Functional_Specification.md](../Backend_Functional_Specification.md), [API_Contract.md](../API_Contract.md), [Database_Design.md](../Database_Design.md), [Testing_Specification.md](../Testing_Specification.md), [Admin_Dashboard_Specification.md](../Admin_Dashboard_Specification.md). The IDs below point to source contracts, including provisional entries.

## 3. Phase Objective

Let Founders author and manage Business listings through a safe publication lifecycle.

## 4. Current Project State and Prerequisites

Phase 04.1 includes Participant Business draft routes and the additive Business migration. The broader Business publication phase remains open.

Dependency context: [Phase 01](PHASE_01_AUTHENTICATION.md), [Phase 02](PHASE_02_PROFILE_VERIFICATION.md), [Phase 03](PHASE_03_HOME_DASHBOARD.md) Earlier phases supply interfaces; bring integration gaps to the owner without quietly expanding scope.

## 5. Existing Implementation Inspection

Phase 04.1 implementation and evidence are recorded above. The remaining Phase 04 journeys below still require their own scope and acceptance.

## 6. Targeted Legacy Audit

Use the current specifications first. If the following workflow has a missing field or transition, record the exact question and inspect only its historical documents/code if available: Create → save/resume → validate → preview → approved submit/publish route → history. Test draft privacy, unauthorized edit, stale version and invalid document. Coordinate moderation with Faiza. Treat findings as historical evidence and record inaccessible sources or contradictions.

## 7. Detailed Feature Scope

FEAT-009–FEAT-010.

Create → save/resume → validate → preview → approved submit/publish route → history. Test draft privacy, unauthorized edit, stale version and invalid document. Coordinate moderation with Faiza.

Use the source requirement index below to cover sourced details and to separate approval-dependent variants.

## 8. Explicitly Out of Scope

No Discovery ranking, NDA grants, hiring, or Admin approvals inferred.

## 9. User Stories

A Founder can save a private draft, resume it and see why publication is blocked.

## 10. Functional Requirements

Support my Businesses, creation sections, draft editor, document manager, preview, publication review/status, lifecycle history..

Mobile requirement families or explicit IDs: BIZ. Backend families: BE-BIZ, BE-DOC. For each sourced requirement capture actor, precondition, expected transition and negative case. A conditional row stays pending until its decision is recorded.

## 11. Required Fields and Data Requirements

Use Business, sections, status events, required skills and protected documents. Reconcile exact fields against the spec: basics, model, market, team, funding and traction. Owner, title and section state come from authorized writes; BDT remains simulated.

## 12. User Workflows

Create → save/resume → validate → preview → approved submit/publish route → history. Test draft privacy, unauthorized edit, stale version and invalid document. Coordinate moderation with Faiza.

## 13. Business Rules

Drafts remain private. Validate publication and ownership in the backend.

## 14. Screen Inventory

My Businesses, creation sections, draft editor, document manager, preview, publication review/status, lifecycle history.

## 15. Detailed UI/UX Requirements

Present progress and save state, clear sections, field errors, resumable editing, preview with disclosure context and a deliberate publish action.

## 16. Components and Interactions

Reuse common controls where they fit. For my Businesses, creation sections, draft editor, document manager, preview, publication review/status, lifecycle history., define visible primary/secondary actions, disabled and busy states, confirmation for consequential writes, focus return after dialogs and preservation of drafts where safe. Every rendered action must have an approved functional path.

## 17. Database Entities, Relationships and Migrations

Catalogue references: DB-E021–DB-E026

Use Business, sections, status events, required skills and protected documents. Reconcile exact fields against the spec: basics, model, market, team, funding and traction. Owner, title and section state come from authorized writes; BDT remains simulated. Review FK cardinality, nullability, uniqueness, referential actions, indexes for access predicates, rollback/recovery readiness and immutable applied checksums.

## 18. Backend Architecture

Implement behavior in the relevant service and repository behind existing Express routing and error handling. Keep authorization and validation near the operation. Drafts remain private. Validate publication and ownership in the backend. Use transactions for consistency across related writes and test partial failure.

## 19. API Requirements

Catalogue: API-E-019–API-E-027, API-E-102

Map each screen action to an existing route or an approved contract. Compare role context, request/response projection, error/status, pagination and concurrency with the catalogue and existing runtime. Treat Admin entries as Faiza-owned integration contracts. Missing endpoint/data definitions are gaps, not permission to invent a contract.

## 20. Authentication and Authorization

Use current authenticated principal, account state and applicable active role. Drafts remain private. Validate publication and ownership in the backend. Verify caller identity from the session, and cover allowed and denied paths with distinct principals.

## 21. Routing and State Management

Use Expo Router; protect routes during session hydration and on direct entry. Keep domain data outside route files, isolate cache and mutations by principal and role, and invalidate dependent views after successful writes. Restore back-navigation context without displaying stale or unauthorized data.

## 22. Validation and Error Handling

Validate sourced field constraints and action eligibility in the service. Show field-level guidance for validation, safe recovery for network failures and an explicit refresh/review path for stale data. Prevent duplicate submission without relying on the client for correctness. Drafts remain private. Validate publication and ownership in the backend.

## 23. Security and Privacy

Drafts remain private. Validate publication and ownership in the backend. Minimize response fields and logs; keep protected identifiers, file locations and credentials out of diagnostics and notifications. Apply approved audit rules and test access after revocation.

## 24. Loading, Empty, Error and Success States

For my Businesses, creation sections, draft editor, document manager, preview, publication review/status, lifecycle history., show loading without implying empty data; explain meaningful empty/locked states; preserve safe entries on retryable errors; confirm success only after server acknowledgment and refresh dependent views.

## 25. Accessibility and Mobile Behavior

Test screen-reader labels, logical focus order, enlarged text, contrast, touch targets, visible keyboard actions and safe-area layout. Verify that changing system settings or network connectivity does not trap the user mid-flow.

## 26. Integration Requirements

Demonstrate Create → save/resume → validate → preview → approved submit/publish route → history. Test draft privacy, unauthorized edit, stale version and invalid document. Coordinate moderation with Faiza. Record actual mobile/API/database round-trip evidence where the phase writes data and test the downstream authorized projection.

## 27. Testing Requirements

Trace TS-TC-026..028. Run happy path, invalid input, forbidden/account isolation and retry/concurrency checks relevant to this phase. Use synthetic fixtures; identify mock, real database and physical device evidence separately.

## 28. Build Verification

Run relevant backend unit/API tests, syntax, mobile lint/typecheck and build verification with the approved target. Compare fresh and existing database paths if migrations change. Report actual commands, outputs and blockers.

## 29. Physical Mobile Testing Checklist

Create and resume a private draft, fix invalid fields, preview, publish through the approved route and check owner history.

## 30. Acceptance Criteria

A published Business can be found only via the approved visibility contract; private drafts stay private. Repeat the negative path and document the expected refusal or recovery. Record acceptance by requirement and screen.

## 31. Definition of Done

All approved journeys work end to end with the specified UI states, durable data where applicable, authorization, automated checks, device evidence and explicit owner acceptance. Record residual conditional scope and its gate.

## 32. Dependencies and Pending Decisions

DEC-031, G-09, OD-05, BE-DEC-10. Re-read the Decision Register when the phase is assigned. Do not widen scope or enable a dependent branch while its required decision remains pending.

## 33. Git and Documentation

Follow the scoped branch, stage only intended phase files after review and preserve prior work. Update the roadmap/evidence after acceptance. Obtain applicable Git authorization; follow the shared migration governance.

## 34. Final Implementation Report

Report scope and requirement IDs, screens/routes/schema, affected files, migrations and ledger evidence, exact commands, test/build/device outcomes, known limitations, next approval and Git state.

## 35. Owner Approval Gate

Owner reviews this phase on a physical mobile device against the checklist and acceptance criteria. Resolve blocking issues within the phase, record explicit owner acceptance and wait for the next assignment.

## Mobile requirement index

- `BIZ-001`
- `BIZ-002`
- `BIZ-003`
- `BIZ-003-B`
- `BIZ-004`
- `BIZ-005`
- `BIZ-006`
- `BIZ-007`
- `BIZ-008`
- `BIZ-008-B`
- `BIZ-009`
- `BIZ-010`
- `BIZ-011`
- `BIZ-012`
