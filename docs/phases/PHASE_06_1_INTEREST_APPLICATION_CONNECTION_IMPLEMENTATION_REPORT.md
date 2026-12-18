# Phase 06.1 — Interest, Applications & Atomic Connection Implementation Report

**Project:** Vault Ventures Mobile App  
**Owner:** Alvi (Participant application)  
**Date:** 2026-12-16 (Asia/Dhaka)  
**Scope:** Phase 06.1 only. Phase 06.2 and later work has not started.

## 1. Outcome

Implemented the approved Participant foundation for bidirectional Business-specific interest, independent Professional applications, and an atomic Connection created only when the pending recipient explicitly accepts. Added functional mobile discovery actions and relationship screens, a forward-only schema migration, API contract/schema documentation, and focused isolated MariaDB integration coverage.

**Phase 06.1 verdict: ready for owner review and acceptance of the authorized synthetic-tested scope, with a production gate.** Production relationship mutations remain fail-closed because genuine Admin approval/publication/revocation integration is not available in this Participant branch. The new migration was applied only to an isolated synthetic QA schema. It was not applied to `vault_ventures_mobile`. No Stage 2+ disclosure, NDA, protected-document read, Connection closure, Deal, hiring, or employment behavior was activated.

## 2. Approved requirements and boundaries

Implemented against the Phase 06.1 owner-scoped approval recorded in `docs/DECISIONS 2_REV6.md`, the Phase 06 requirements, and the detailed API/database amendments in this repository. Verified identifiers include FEAT-015–FEAT-017, CON-001–CON-005, DIS-001–DIS-016, BE-INT-001–BE-INT-007, BE-DIS-001–BE-DIS-012, ROL-004, and ROL-005. The API Contract catalogues the pre-existing E045–E050 disclosure/interest family; the implemented routes are documented as a scoped amendment because the legacy directional contract did not fully cover Founder initiation or this approved application lifecycle.

DEC-016, DEC-017, DEC-031 and G-08/DEC-043 retain their recorded pending status and were not silently resolved. The Phase 06.1 approval specifically settles only the bounded decisions required for this milestone: four initiation directions, pending-only response/withdrawal rights, no interest re-expression, the bounded application states/transitions, no terminal application resubmission, Tier 0 participation in interest/application/connection, and explicit Founder approval before any future Stage 2 disclosure.

## 3. Implemented behavior

### Interest and Connection

- Founder may initiate to an eligible Investor or Professional; Investor and Professional may initiate to an eligible published Business. Each record binds a Business, Founder account-role identity, counterparty account-role identity, sender and recipient identities, and their role codes.
- Status starts `pending`. Only the recipient can accept or decline; only the original sender can withdraw while pending. Terminal rows cannot be reset or re-expressed. Repeated same-direction submission is idempotent; an opposite-direction pending record resolves to the existing record rather than creating an ambiguous duplicate.
- A recipient's explicit acceptance creates one unique Connection and appends the interest event in the same transaction. Database constraints, row locking, guarded revision updates and rollback protect concurrent acceptance/withdrawal and duplicate requests. Decline and withdrawal create no Connection.
- Connection reads are participant-scoped, paginated and read-only. Current projection reports Stage 1 only. No GET endpoint writes state, and no action creates a Deal.
- Founder-initiated outreach requires the target role's current general-discovery consent. It does not grant confidential access. Business access is gated by current published state, current approved submission, explicit current Founder publish event, active owner role/account, matching content/lifecycle revisions and the canonical teaser snapshot digest. Draft, pending-review and unapproved submissions are not eligible.

### Professional applications

- A Professional can submit one application per Business with required `interestedRole` and `applicationNote`. Submission creates a separate application record and truthful initial event, not an Interest, Connection, job, employment relationship or team membership.
- Relevant skills are captured from the Professional's current catalogue skills intersected with that Business's declared professional requirements; arbitrary or unrelated profile skills are not copied into the application projection.
- Lifecycle states are `applied`, `under_review`, `shortlisted`, `declined`, and `withdrawn`. Founder may move Applied to Under Review, Under Review to Shortlisted, or any nonterminal state to Declined. The applicant may withdraw only while Applied. Application history and transitions are persisted; a terminal application cannot be resubmitted for the same Business.
- Founder detail projection exposes applicant display name/headline and the relevant skill snapshot; it does not expose the full profile. Participants outside the application receive an existence-hiding 404.

### Authorization and fail-closed behavior

- The server resolves the authenticated account's active role from the session, verifies active account/role state, and scopes records by role identity rather than account alone. Multi-role accounts therefore have distinct Founder/Investor/Professional relationship contexts.
- No matching score, saved item, client parameter, or one-sided interest grants disclosure. Stage 2+ field projection, NDA, verification gates for protected disclosure, document reads, and access-audit events were not implemented in this milestone.
- Production relationship mutations return a fail-closed unavailable response until genuine Admin eligibility/lifecycle integration is supplied. Synthetic QA is accepted only against a random `vault_relationship_qa_<12 hex>` schema with an explicit test flag.

## 4. Mobile screens and navigation

- Relationship hub provides Interests (incoming/sent), Applications, and Connections tabs with explicit pending actions, Business context for Founder views, and loading, empty, error/retry, and refresh-after-action states.
- Interest, application, and connection detail screens show server-returned state/history and safe Stage 1 boundaries. No fabricated timeline or dashboard metric is shown.
- Discovery Business detail offers Investor interest and Professional application actions. Participant detail offers Founder-originated interest for the active Founder workspace while retaining the existing saved-item action.
- Founder, Investor, and Professional dashboard quick actions link to Relationships. Routes are registered in the authenticated Expo Router stack and use the existing theme and dashboard/workspace architecture; the global palette was not changed.
- The UI has not been exercised on a physical device or through Expo runtime/browser automation. Dashboard additions are navigation, not speculative relationship counts; live counts remain a later verified API/UI integration item.

## 5. Architecture and schema

Added `20261216120000_participant_interest_application_connections.sql` with forward-only tables for interests, immutable interest events, applications, application skill snapshots, immutable application events, and unique Connections. Business and role foreign keys use restrictive deletion; uniqueness is Business- and account-role-specific; status/revision constraints and inbox/outbox/history indexes support bounded list reads. Append-only database guards protect event evidence.

Mounted the relationships router under `/api/v1`. API routes check the migration ledger and return unavailable when the schema is absent; all relationship responses use private/no-store caching. Reads use bounded pagination and batch projections. Schema and endpoint details are recorded in `docs/Database_Design.md` and `docs/API_Contract.md`.

Existing Phase 04 Business publication, teaser projection, consent, profile-role, and private-file/version infrastructure were reused. The Phase 04 local file service is still development-only and has no relationship-viewer authorization; this report does not claim protected document viewing is available.

## 6. Files changed

**Backend and database:**

- `database/migrations/20261216120000_participant_interest_application_connections.sql`
- `services/api/src/app.js`
- `services/api/src/modules/relationships/policy.js`
- `services/api/src/modules/relationships/repository.js`
- `services/api/src/modules/relationships/applications.js`
- `services/api/src/modules/relationships/routes.js`
- `services/api/test/relationships.integration.test.js`

**Mobile:**

- `apps/mobile/src/services/relationshipApi.ts`
- `apps/mobile/src/app/_layout.tsx`
- `apps/mobile/src/app/relationships/index.tsx`
- `apps/mobile/src/app/relationships/interests/[interestId].tsx`
- `apps/mobile/src/app/relationships/applications/[applicationId].tsx`
- `apps/mobile/src/app/relationships/connections/[connectionId].tsx`
- `apps/mobile/src/app/discovery/[businessId].tsx`
- `apps/mobile/src/app/discovery/participants/[role]/[accountId].tsx`
- `apps/mobile/src/workspace/FounderDashboard.tsx`
- `apps/mobile/src/workspace/InvestorDashboard.tsx`
- `apps/mobile/src/workspace/ProfessionalDashboard.tsx`

**Contracts and planning evidence:**

- `docs/DECISIONS 2_REV6.md` (scoped approval addendum; unrelated pending decisions retain status)
- `docs/Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md` (scoped addendum)
- `docs/phases/PHASE_06_CONNECTION_DISCLOSURE.md` (scoped implementation amendment)
- `docs/MOBILE_DEVELOPMENT_ROADMAP.md` (Phase 06 marked in progress, not accepted)
- `docs/API_Contract.md`
- `docs/Database_Design.md`
- `docs/phases/PHASE_06_1_INTEREST_APPLICATION_CONNECTION_IMPLEMENTATION_REPORT.md` (this report)

## 7. Checks and evidence

| Check | Result | Evidence / boundary |
|---|---|---|
| Isolated MariaDB/API integration | **Passed** | `RUN_RELATIONSHIP_DB_TEST=true PARTICIPANT_RELATIONSHIP_QA_LOCAL_ROOT=true node --test test/relationships.integration.test.js` from `services/api`; one test passed on MariaDB 10.4.32. It created, migrated, exercised and cleaned up only a random synthetic QA schema. |
| Interest directions and lifecycle | **Passed** | Founder→Investor, Founder→Professional, Investor→Business, Professional→Business; duplicate/opposing pending requests; accept, decline, sender withdrawal; role collision; terminal-state and outsider checks. |
| Application lifecycle/isolation | **Passed** | Submission, required metadata, matched skills, Founder review/shortlist, applicant withdrawal, terminal resubmission denial, history and no Connection side effect. |
| Atomicity/concurrency | **Passed** | Concurrent accept versus withdraw resolves to one revision-2 terminal event; forced Connection insert failure rolls back acceptance/event; retry then succeeds. |
| GET read-only and projections | **Passed** | Interest event count unchanged by GET; outsider receives 404; Connection stage remains 1; unapproved Business is denied. |
| Backend syntax | **Passed** | `node --check` on the new relationship modules, integration test, and `services/api/src/app.js`. |
| Mobile TypeScript | **Passed** | `npm.cmd run typecheck` from `apps/mobile` (`tsc --noEmit`). |
| Focused mobile ESLint | **Passed** | ESLint on the Phase 06.1 screens, discovery routes, workspace dashboards, router and relationship API. |
| Authenticated local DB check | **Passed** | `npm.cmd run db:check` from `services/api`; authenticated application DB connection and `SELECT 1`. |
| Live schema health (read-only) | **Checked** | MariaDB 10.4.32, `vault_ventures_mobile`, 31 migration-ledger rows (latest `20261211144000_business_evidence_history_index`). Phase 04 profile, Business, protected file, file-operation and access-event tables are present. Phase 05 discoverability-consent/bookmark tables and the Phase 06.1 tables are absent, so this schema is behind Phase 05/06 and was left untouched. |
| Repaired system grant table | **Not readable** | The authenticated application DB user cannot read `mysql.db`; no system-table privileges were elevated and no grants were printed. The application's normal DB connectivity check passed. |
| Development schema mutation | **Not performed** | No migration, seed, reset, or data write was run against `vault_ventures_mobile`. QA integration explicitly verifies its current DB is not that schema. |
| Full regression/native/device/performance | **Not run** | Excluded by the resource/scope limits; see remaining verification below. |
| Git status/diff | **Read-only check passed** | The initial Git call reported dubious ownership (`Abdullah Alvi` vs `CodexSandboxOffline`). Read-only status/diff checks then succeeded using a command-scoped `-c safe.directory=G:/Vault_Ventures_APP`; no Git configuration or repository data was changed. `git diff --check` reported no whitespace errors; Git showed only its LF-to-CRLF normalization warnings. Existing untracked `Mobile_Development_Plan.zip`, `apps/mobile/dev-previews/`, and the earlier Phase 05/06 audit/gap-analysis documents were preserved. |

The integration test initially exposed an authentication fixture claim mismatch, an application-withdraw transition mismatch, and reused terminal interest fixture pairs. Those issues were corrected; the complete synthetic integration test then passed. No application credentials or unrelated database grants were printed in test output.

## 8. Ratings based on available evidence

| Area | Rating | Evidence and limitation |
|---|---:|---|
| Phase 06.1 functional behavior | 8.5/10 | Full targeted real-MariaDB/API synthetic lifecycle coverage passed; no production Admin lifecycle or device evidence. |
| Authorization and privacy | 8/10 | Active role, Business owner/publication, consent, existence-hiding, no-store and stage-1-only boundaries are integration exercised; independent security review/penetration testing not performed. |
| Transaction/schema design | 8.5/10 | Role-scoped uniqueness, event immutability, guarded transitions, transaction rollback, concurrency and isolated migration integration passed; production-scale query load not measured. |
| Mobile UX implementation | 7.5/10 (structural) | Role-aware navigable screens and states are present; rendering, accessibility, device behavior and real API interaction in Expo runtime remain unverified. |
| Performance | Unverified | Queries are bounded and list projections batched; no latency/load benchmark was run. |
| Overall Phase 06.1 package | 8/10 (provisional) | Authorized functional scope is implemented and focused end-to-end checks pass; production lifecycle gate and device/operational acceptance remain. |

## 9. Remaining blockers and next boundary

1. **Production eligibility integration:** genuine Admin review decision, explicit Founder publication, account/role/business suspension and revocation signals must be consumable by Participant authorization. Until then, production mutations stay fail-closed. This is a production integration blocker; the isolated Phase 06.1 functional scope was exercised through verified synthetic publication fixtures.
2. **Owner acceptance:** inspect the screens on the target mobile runtime, confirm content and interaction details, and record explicit Phase 06.1 acceptance. No device evidence is claimed.
3. **Phase 06.2:** not started. Connection status/list improvements beyond the implemented confirmed relationship, closure/reopening, history policy and re-expression/cooldown decisions require the next assignment/approval. Do not start automatically.
4. **Later disclosure:** exact Stage 2–4 field and role projections, DEC-017/DEC-016/DEC-031 outcomes, approved NDA template/version and bilateral evidence, expiry/revocation behavior, and protected-file viewer authorization are later gates. Stage 3/4 and file access remain unavailable.
5. **Git review:** owner/repository operator should run Git status/diff in the repository's trusted ownership context before staging or committing. No Git mutation was performed.

**Handoff:** Phase 06.1 work is complete for owner review. Stop here. Phase 06.2 implementation has not begun.
