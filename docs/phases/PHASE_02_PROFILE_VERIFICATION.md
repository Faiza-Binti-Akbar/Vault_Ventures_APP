# Phase 02 — User Profiles & Verification

Vault Ventures Mobile App · PARTIALLY IMPLEMENTED

## 1. Agent Role

Act as senior product/mobile, backend, database, UX and QA engineer. Alvi leads Participant delivery; coordinate Faiza-owned surfaces wherever this phase consumes them.

## 2. Authoritative Sources

Apply [Master Development Prompt](../MASTER_DEVELOPMENT_PROMPT.md). Read [DECISIONS 2_REV6.md](../DECISIONS%202_REV6.md), [Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md](../Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md), [Backend_Functional_Specification.md](../Backend_Functional_Specification.md), [API_Contract.md](../API_Contract.md), [Database_Design.md](../Database_Design.md), [Testing_Specification.md](../Testing_Specification.md), [Admin_Dashboard_Specification.md](../Admin_Dashboard_Specification.md). The IDs below point to source contracts, including provisional entries.

## 3. Phase Objective

Let users maintain distinct role profiles and complete an authorized identity verification journey.

## 4. Current Project State and Prerequisites

PARTIALLY IMPLEMENTED. Own profile editor, photo, catalog-backed roles, demo completion and active role exist. The prior local run verified ten ledger entries and live API Profile flows; phone acceptance and identity workflow remain open.

Dependency context: [Phase 00](PHASE_00_FOUNDATION.md), [Phase 01](PHASE_01_AUTHENTICATION.md) Earlier phases supply interfaces; bring integration gaps to the owner without quietly expanding scope.

## 5. Existing Implementation Inspection

Compare the screens below with Expo routes, services, Express route mounts, repository queries, SQL and tests. For each approved journey identify existing, partial, missing, defective and unverified pieces. Reuse working contracts or record a compatibility-safe change. Own profile editor, photo, catalog-backed roles, demo completion and active role exist. The prior local run verified ten ledger entries and live API Profile flows; phone acceptance and identity workflow remain open.

## 6. Targeted Legacy Audit

Use the current specifications first. If the following workflow has a missing field or transition, record the exact question and inspect only its historical documents/code if available: Edit → save → reload by role; photo replace/remove; hold multiple roles and restore active choice; submit evidence → authorized Admin review → applicant status. Test stale edits, account switch, invalid ranges and cross-account evidence denial. Treat findings as historical evidence and record inaccessible sources or contradictions.

## 7. Detailed Feature Scope

FEAT-004–FEAT-008.

Edit → save → reload by role; photo replace/remove; hold multiple roles and restore active choice; submit evidence → authorized Admin review → applicant status. Test stale edits, account switch, invalid ranges and cross-account evidence denial.

Use the source requirement index below to cover sourced details and to separate approval-dependent variants.

## 8. Explicitly Out of Scope

No real KYC claim, no default public profile, no Admin UI implementation, no reverse-discovery publishing until Phase 05.

## 9. User Stories

A Founder records experience; an Investor sets preferences; a Professional records skills; a requester sees review status without exposing evidence.

## 10. Functional Requirements

Support own profile, section editors, photo picker, role switch/enroll, completion checklist, verification overview, capture/upload, request status/history, gated profile view where approved..

Mobile requirement families or explicit IDs: PRO VER ROL-003. Backend families: BE-USR, BE-VER. For each sourced requirement capture actor, precondition, expected transition and negative case. A conditional row stays pending until its decision is recorded.

## 11. Required Fields and Data Requirements

Founder role/duration/industry; Investor category, amounts, focus/risk/stage/location/involvement; Professional skills/proficiency, experience, hours/date and compensation. Reuse M04 and catalog FKs; protected identity files are separate from photos. Scope requests and evidence per owner/reviewer.

## 12. User Workflows

Edit → save → reload by role; photo replace/remove; hold multiple roles and restore active choice; submit evidence → authorized Admin review → applicant status. Test stale edits, account switch, invalid ranges and cross-account evidence denial.

## 13. Business Rules

Keep profile edits bound to the authenticated account and active role. Keep identity evidence inaccessible from profile photos.

## 14. Screen Inventory

Own profile, section editors, photo picker, role switch/enroll, completion checklist, verification overview, capture/upload, request status/history, gated profile view where approved.

## 15. Detailed UI/UX Requirements

Group role-specific fields, show BDT ranges and equity separately, offer discard protection, display verified tiers distinctly from financial status, show status/reason only to eligible viewers.

## 16. Components and Interactions

Reuse common controls where they fit. For own profile, section editors, photo picker, role switch/enroll, completion checklist, verification overview, capture/upload, request status/history, gated profile view where approved., define visible primary/secondary actions, disabled and busy states, confirmation for consequential writes, focus return after dialogs and preservation of drafts where safe. Every rendered action must have an approved functional path.

## 17. Database Entities, Relationships and Migrations

Catalogue references: DB-E009–DB-E020

Founder role/duration/industry; Investor category, amounts, focus/risk/stage/location/involvement; Professional skills/proficiency, experience, hours/date and compensation. Reuse M04 and catalog FKs; protected identity files are separate from photos. Scope requests and evidence per owner/reviewer. Review FK cardinality, nullability, uniqueness, referential actions, indexes for access predicates, rollback/recovery readiness and immutable applied checksums.

## 18. Backend Architecture

Implement behavior in the relevant service and repository behind existing Express routing and error handling. Keep authorization and validation near the operation. Keep profile edits bound to the authenticated account and active role. Keep identity evidence inaccessible from profile photos. Use transactions for consistency across related writes and test partial failure.

## 19. API Requirements

Catalogue: API-E-009–API-E-010, API-E-012–API-E-018, API-E-095–API-E-098

Map each screen action to an existing route or an approved contract. Compare role context, request/response projection, error/status, pagination and concurrency with the catalogue and existing runtime. Treat Admin entries as Faiza-owned integration contracts. Missing endpoint/data definitions are gaps, not permission to invent a contract.

## 20. Authentication and Authorization

Use current authenticated principal, account state and applicable active role. Keep profile edits bound to the authenticated account and active role. Keep identity evidence inaccessible from profile photos. Verify caller identity from the session, and cover allowed and denied paths with distinct principals.

## 21. Routing and State Management

Use Expo Router; protect routes during session hydration and on direct entry. Keep domain data outside route files, isolate cache and mutations by principal and role, and invalidate dependent views after successful writes. Restore back-navigation context without displaying stale or unauthorized data.

## 22. Validation and Error Handling

Validate sourced field constraints and action eligibility in the service. Show field-level guidance for validation, safe recovery for network failures and an explicit refresh/review path for stale data. Prevent duplicate submission without relying on the client for correctness. Keep profile edits bound to the authenticated account and active role. Keep identity evidence inaccessible from profile photos.

## 23. Security and Privacy

Keep profile edits bound to the authenticated account and active role. Keep identity evidence inaccessible from profile photos. Minimize response fields and logs; keep protected identifiers, file locations and credentials out of diagnostics and notifications. Apply approved audit rules and test access after revocation.

## 24. Loading, Empty, Error and Success States

For own profile, section editors, photo picker, role switch/enroll, completion checklist, verification overview, capture/upload, request status/history, gated profile view where approved., show loading without implying empty data; explain meaningful empty/locked states; preserve safe entries on retryable errors; confirm success only after server acknowledgment and refresh dependent views.

## 25. Accessibility and Mobile Behavior

Test screen-reader labels, logical focus order, enlarged text, contrast, touch targets, visible keyboard actions and safe-area layout. Verify that changing system settings or network connectivity does not trap the user mid-flow.

## 26. Integration Requirements

Demonstrate Edit → save → reload by role; photo replace/remove; hold multiple roles and restore active choice; submit evidence → authorized Admin review → applicant status. Test stale edits, account switch, invalid ranges and cross-account evidence denial. Record actual mobile/API/database round-trip evidence where the phase writes data and test the downstream authorized projection.

## 27. Testing Requirements

Trace TS-TC-013..016,019..022; TS-UAT-007..008. Run happy path, invalid input, forbidden/account isolation and retry/concurrency checks relevant to this phase. Use synthetic fixtures; identify mock, real database and physical device evidence separately.

## 28. Build Verification

Run relevant backend unit/API tests, syntax, mobile lint/typecheck and build verification with the approved target. Compare fresh and existing database paths if migrations change. Report actual commands, outputs and blockers.

## 29. Physical Mobile Testing Checklist

Edit each role, add/remove industry and skills, replace photo, switch accounts and roles, relaunch, then run the approved synthetic Tier 1 review path with Faiza.

## 30. Acceptance Criteria

All approved role editors persist their values after relaunch; authorized verification status matches the Admin decision. Repeat the negative path and document the expected refusal or recovery. Record acceptance by requirement and screen.

## 31. Definition of Done

All approved journeys work end to end with the specified UI states, durable data where applicable, authorization, automated checks, device evidence and explicit owner acceptance. Record residual conditional scope and its gate.

## 32. Dependencies and Pending Decisions

G-06, DEC-005, G-09, DEC-028, OD-05, OD-10, BE-USR-008, PRO-007. Re-read the Decision Register when the phase is assigned. Do not widen scope or enable a dependent branch while its required decision remains pending.

## 33. Git and Documentation

Follow the scoped branch, stage only intended phase files after review and preserve prior work. Update the roadmap/evidence after acceptance. Obtain applicable Git authorization; follow the shared migration governance.

## 34. Final Implementation Report

Report scope and requirement IDs, screens/routes/schema, affected files, migrations and ledger evidence, exact commands, test/build/device outcomes, known limitations, next approval and Git state.

## 35. Owner Approval Gate

Owner reviews this phase on a physical mobile device against the checklist and acceptance criteria. Resolve blocking issues within the phase, record explicit owner acceptance and wait for the next assignment.

## Mobile requirement index

- `ROL-003`
- `ROL-003-D`
- `PRO-001`
- `PRO-002`
- `PRO-003`
- `PRO-004`
- `PRO-005`
- `PRO-006`
- `PRO-007`
- `PRO-008`
- `PRO-010`
- `VER-001`
- `VER-002`
- `VER-003`
- `VER-004`
- `VER-005`
- `VER-006`
- `VER-007`
- `VER-008`
## Step 02.1 — Shared Profile Header and Profile Media

The owner authorized Phase 02 following integrated Phase 01 verification. The Phase 01 transition preserves deferred SMTP activation, physical-device acceptance and pending production decisions.

The shared header uses the participant's stored display name, location, active-role occupation, professional title or investor category when available. Verification comes from the authenticated account and progress uses the existing demo checklist. The header links to Edit Profile and expands existing role management.

`GET`, `PUT` and `DELETE /api/v1/me/profile/cover` use the same authenticated owner-only contract as `/photo`. Upload is uncompressed plain-text Base64. Reads and successful uploads return the media type and Base64 image in the data envelope. Deletion returns 204. The new `participant_profile_covers` table holds one private file reference per owner. The existing avatar table, files and endpoint are preserved. Both media types use the existing local demo filesystem policy, 5 MB limit, JPEG/PNG/WebP decoding, pixel limit and metadata stripping. Public access and production storage are outside this approval. Android provides optional wide cropping in the picker. iOS and Web use the centered wide preview and render.

### Verification evidence

The additive migration ran on the authorized local `vault_ventures_mobile` database using MariaDB 10.4.32 with InnoDB. The runner checked the existing ledger and recorded the new migration. The backend suite passed 76 tests with opt-in database integration enabled. The integration exercised three-role signup and profile readback, avatar upload/read/removal, cover upload/replacement/removal, invalid upload preservation, cross-account isolation and cover readback after session rotation. Nine mobile tests, lint, typecheck, backend syntax and Android/iOS/Web exports passed. App relaunch and visual rendering remain in the acceptance checklist.

### Physical-device acceptance

The owner visually accepted the revised Step 02.1 Profile layout after reviewing the mobile view. This records design acceptance only. The device and end-to-end scenarios below remain pending until individually verified.

- [ ] On Android and iOS, open My Profile with a synthetic Founder, Investor and Skilled Professional. Check registered name, available headline/location, active and enrolled role badges, verification and completion. Use Edit Profile and Manage Roles.
- [ ] Check default cover and avatar, then choose and preview a JPEG, PNG or WebP. On Android check the wide crop. Check the saved cover in portrait and on a narrow Web window.
- [ ] Replace and remove each image separately. Cancel selection and removal, reject invalid and oversized images, and retry after an interrupted upload. Confirm the previous image survives a rejected upload.
- [ ] Relaunch and sign in again. Confirm both images persist, then switch accounts and check that no previous account image appears. Exercise large text, screen reader labels and loading/error feedback.

### Step 02.2 checkpoint

The owner authorized progression to Step 02.3. Step 02.2 added personal editing for name, About, headline and location, plus read-only contact verification. Local MariaDB integration and mobile checks passed. A 320 px Web fixture was inspected.

- [ ] On a physical device, edit and save each personal field, return to Profile and confirm the saved values after relaunch.
- [ ] Verify discard handling, keyboard navigation, large text and screen-reader announcement of validation and save feedback.

### Step 02.3 Founder Profile

Founder occupation uses the existing headline editor. The Founder background editor updates the signup industry reference and relevant-experience summary on the active Founder membership. The About bio and existing structured experience remain available. Venture details belong to Business Management, and the Experience, Projects and Portfolio expansion remains scheduled for Step 02.6.

- [ ] On a physical device, open Founder background from Profile, change or clear the industry, edit the summary, save and verify after relaunch.
- [ ] Check discard, catalog load failure, large text and screen-reader behavior. Switch roles and confirm Founder background stays on the Founder profile.

The owner authorized progression from Step 02.3 to Step 02.4. The physical-device checks above remain pending.

### Step 02.4 Investor Profile

The Investor editor uses the existing category, BDT budget and range, industry, stage, risk, location and involvement fields. The existing About bio remains available for free-text investment interests. No separate thesis field is specified. Investment type preference remains pending under G-09 / DEC-006 and PRO-003. Category-specific ticket bands remain unresolved under CONF-04. Portfolio, recommendations and AI matching retain their separate phase scopes.

- [ ] On a physical device, confirm signup values, change category, budget and range, and verify that invalid amounts show field errors without saving.
- [ ] Select and clear industry, stage and risk preferences. Edit investment location and involvement, save, relaunch and verify the values.
- [ ] Switch between enrolled roles, then return to Investor and confirm the saved preferences. Check discard, catalog retry, keyboard, large text and screen-reader behavior.

The owner authorized progression from Step 02.4 to Step 02.5. The physical-device checks and Investor decisions recorded above remain pending.

### Step 02.5 Skilled Professional Profile

Professional title uses the existing headline editor. Primary skills and overall experience level use their signup storage. Individual proficiency remains independently editable. Availability, start date, and salary, equity or hybrid compensation use the existing role contract. Existing structured experience stays available. No dedicated industry-experience, interests or work-preference field is specified. About remains available for narrative background. Experience, Projects and Portfolio expansion stays in Step 02.6.

- [ ] On a physical device, confirm signup title, primary skills, level and availability. Edit primary skills, overall level and per-skill proficiency, then clear a selection and confirm persistence after relaunch.
- [ ] Check date, hours, BDT range and equity field errors, catalog retry, save feedback, discard, keyboard, large text and screen-reader behavior.
- [ ] Switch roles and accounts and confirm Professional details stay with the appropriate owner and role.

The owner authorized progression from Step 02.5 to Step 02.6. Physical-device checks and previously recorded unresolved decisions remain pending.

### Step 02.6 Experience, Projects and Portfolio

Founder and Skilled Professional profiles open a dedicated experience editor from the existing timeline. It saves only the ordered experience list. Founder entries retain role, duration and catalog industry. Skilled Professional entries retain role, organisation and duration. Investor profiles have no approved experience editor.

The owner approved the Experience expansion and owner-only professional projects for Founder and Skilled Professional. The experience editor now adds organisation, catalog industry, optional dates, current status and description while retaining legacy months. A separate portfolio editor handles ordered projects, catalog skills and validated HTTP/HTTPS links. Business listings and financial portfolios retain their separate phase scopes.

- [ ] On a physical device, open both experience editor variants. Add, edit, remove and reorder entries. Reload and sign in again to confirm persistence and order.
- [ ] Verify field errors, discard, keyboard and screen-reader flow, and Founder industry catalog retry. Switch roles and accounts to check experience isolation.
- [ ] Add, edit, reorder and remove projects, then relaunch and sign in again. Check the skill picker, invalid links, opening a valid HTTP/HTTPS link, and role/account isolation.

The owner authorized progression from Step 02.6 to Step 02.7. Outstanding physical-device checks and unresolved decisions remain pending.

### Step 02.7 Role Management and Switching

The scoped demo approval under DEC-005 and G-06 / DEC-047 supports adding and switching participant roles. Enrollment initializes an empty role profile and keeps the current role active. Participants can then switch and supply role-specific information through the existing editors. Signup minimums apply to registration; no separate enrollment-time data requirements have been approved. Role removal is outside the demo approval. Account role selection is persisted on the server and independent of Business memberships.

- [ ] On a physical device, enroll a new role, cancel an enrollment, switch through all three roles and edit the active role's details.
- [ ] Verify active role after app restart and a fresh sign-in. Check another account, profile data, media and role isolation.
- [ ] Check failed updates, refresh, rapid taps, accessibility feedback and returning to Profile while a switch is in flight.

The owner authorized progression from Step 02.7 to Step 02.8. Outstanding physical-device checks and unresolved decisions remain pending.

### Step 02.8 Profile Completion, Privacy and Preferences

Demo completion remains opt-in and computed from saved information for the active role. Missing-item actions lead to existing editors. New experience metadata and professional projects do not change the approved checklist. Verification, readiness and matching remain separate.

The participant Profile and media stay owner-only under the scoped decision. PRO-007 / BE-USR-009 require a future field allowlist and disclosure conditions before other-participant views can be implemented. Contact and profile preference semantics are unspecified. Notification settings are conditional on DEC-009. No visibility toggles or duplicate preference storage are introduced.

- [ ] On a physical device, open checklist items in all roles, save and clear values, return to Profile, and check score and rows after switching roles and signing in again.
- [ ] Verify large text, keyboard and screen-reader navigation, and confirm another account sees only its own Profile and media.

The owner authorized progression from Step 02.8 to Step 02.9. Outstanding physical-device checks and unresolved decisions remain pending.

### Step 02.9 Account Settings

The protected Settings screen reuses the personal editor, authenticated Profile and session reads, email verification, current-session sign-out, and the approved demo terms and simulation documents from signup resources. Documents are available for reading without recording a new consent. Account help links to the existing Profile workflow. Live SMTP stays deferred.

The owner separately approved authenticated password change using the current password and matching confirmation. The change and all-session revocation are atomic; participants must sign in again without an OTP. Email/phone changes, device/session controls, idle lock, manual sign-out everywhere and account deletion/deactivation remain approval-dependent. Owner-only privacy and DEC-009 continue to apply.

- [ ] On a physical device, open Settings after sign-in with each role, edit personal information and confirm readback. Verify contact status, email verification navigation, loading/retry and account isolation.
- [ ] Expand both legal documents. Check content, version, wrapping, large text and screen-reader navigation. Exercise help and legal retry.
- [ ] Cancel and confirm sign-out. Verify expired/offline session behavior and protected navigation after sign-out and fresh sign-in.
- [ ] Verify password visibility controls, validation and retry on a physical device. Change the password while signed in on two devices, check protected navigation and sign in again with the new password.

The owner authorized progression from Step 02.9 to Step 02.10. Outstanding physical-device checks and unresolved production decisions remain pending.

### Step 02.10 Participant verification and Admin integration

Profile and Settings link to a protected overview. It reads the authenticated account tier and email status from `/me` and owner-only phone status from `/me/profile`, with loading and retry states. Contact verification remains separate from manual Tier 1 identity review and Tier 2 track-record verification.

Fetched Admin reference `origin/feature/faiza-admin` at `7c2e930`. Faiza's Step 18 handover identifies candidate MySQL queue and decision adapters, account-first locking, row versions, reason and audit dependencies. It does not enable real Admin authentication, evidence retrieval or migrations. Participant submission and status/history are gated until joint approval of DB-E017–E020, the evidence storage/access/scanning and retention contract (OD-05), audit projection and grants (DB-E053), and Admin runtime authentication/provisioning. Confirm the precise tier eligibility, evidence categories including NID, decision reason, resubmission and additional-evidence rules against API-E015/016 and API-E095–098. DEC-016, DEC-028 and production decisions remain pending. No sensitive evidence is collected by the overview.

- [ ] Check overview on all three roles, fresh sign-in, retry, screen reader and contact status. Verify the Profile tier matches the server after opening the overview.
- [ ] After joint integration authorization, test synthetic evidence submission through Admin decision readback, resubmission, isolation and audited reviewer access on a reviewed target.

The owner authorized progression to Step 02.11 and approved deferring sensitive evidence submission and Admin-dependent review integration until the shared security and persistence contracts are ready.
