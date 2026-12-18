# Phase 06.5 - Protected Documents Implementation Report

**Status:** Phase 06.5 implementation is complete for the approved Participant scope and is stopped for owner acceptance. The original consolidated isolated MariaDB run is recorded below as historical evidence. A resumption rerun on 2026-12-19 was blocked before schema creation because the configured runtime identity lacks pre-provisioned QA/upgrade schema privileges. Production document delivery remains fail closed pending external authority and policy integrations. Phase 06.6 has not started.

## 1. Implemented functional scope

- Reused Phase 04 Business evidence documents, private file storage, upload validation, replacement service and immutable `business_evidence_versions`; no parallel file store or authorization subsystem was created.
- Server-controlled document classification binds `pitch-deck` to Stage 3 and `business-plan` to Stage 4. A caller cannot change the stage. Upload/replacement remains subject to existing draft-owner rules; published replacement is denied. Detach does not erase historical versions.
- Founder management stays in the existing Business Files journey: upload/replace, classification and availability, current/history metadata, and paginated viewer access history. Prior versions remain historical and are not exposed to viewers as entitled content.
- Investor and Professional protected-document status/actions are integrated into the existing exact Business Connection detail. Founder-only management actions do not appear in viewer presentation.
- The owner-history endpoint is bounded and business-owner scoped. It shows server-derived viewer role/account identity, Connection, category, immutable version, action and timestamp; delivery remains explicitly `not_confirmed`.

## 2. Classification and access matrix

| Viewer state | Safe metadata response | Content access |
|---|---|---|
| Stage 1 or Stage 2 only | Generic Pitch Deck / Business Plan category and safe prerequisite explanation; no protected identifiers, filenames, sizes or storage metadata | Denied |
| Stage 3 currently effective | Current Pitch Deck only | Current eligible Pitch Deck version only |
| Stage 4 currently authorized | Pitch Deck plus current Business Plan, with independently valid lower-stage access | Current eligible versions only |
| Tier 0, missing/invalid NDA, revoked/closed/stale provenance, ineligible publication, unavailable/replaced version | Generic locked category where list policy permits; opaque denial for direct content/identifier request | Denied |
| Founder owning the Business | Existing private owner management and owner history contracts | Owner download follows Phase 04 owner controls; no viewer grant is implied by upload |

No historical version, unrelated attachment or general Business file is included in viewer queries. Stage 4 never substitutes for lower-stage eligibility.

## 3. Founder and viewer workflows

Founder selects an existing supported document slot; server derives the stage from that slot. Existing size/type/storage checks remain authoritative. Replacement appends a new immutable version; the new version is not delivered through an earlier version identifier. Owner history can be paged from the Business Files surface. Failed mutations use existing error/retry handling; no destructive deletion or version rewrite was introduced.

For a viewer, the Connection screen requests only safe status and eligible current documents. Each list/content request independently evaluates active authenticated account and role, exact Connection and Business, active account, current eligible publication and immutable projection, Stage 2 grant, bilateral exact-version NDA/digest, current Tier 1 where required, Stage 3/4 event entitlement, current document slot/version and file availability. Closing the Connection, revoking Stage 2/3/4, tier loss, stale publication/projection/NDA provenance or version ineligibility prevents subsequent access. Restoring tier alone does not restore prior grants; the existing explicit reevaluation and Founder reauthorization flow remains required.

Mobile protected data is fetched on focus, requests abort on blur, state is cleared when leaving the screen, and transient local files are removed after the platform share/open action completes. This cannot remotely erase a file legitimately downloaded earlier; UI copy does not claim that it can.

## 4. API and database changes

Added authenticated no-store routes:

- `GET /api/v1/connections/{connectionId}/documents`
- `GET /api/v1/connections/{connectionId}/documents/{documentId}/content`
- `GET /api/v1/me/businesses/{businessId}/documents/viewer-access-history`

The content response is private/no-store PDF attachment delivery through existing private storage; no permanent public URL or raw storage path/key is exposed. Unauthorized direct identifiers use opaque not-found denial. Every read is dynamically authorized rather than trusting client stage, role, verification or document claims.

Forward-only migration `20261217140000_participant_protected_document_access` adds composite immutable version identity and append-only `participant_protected_document_access_events`, with restrictive provenance FKs, bounded history indexes and validation/immutability triggers. It creates no access grants and fabricates no historical events. Required audit evidence is inserted in the same transaction as the authorization check; storage bytes are verified before commit, and delivery occurs only after audit commit. An audit failure therefore prevents protected content from being returned.

## 5. Security and revocation behavior

No public URL, raw path, file key, premature filename, size, preview or protected identifier is returned. Cross-account, cross-role, cross-Business, stale version and wrong Connection requests fail closed. Content queries include only the current eligible slot version. Publication/projection, NDA digest/version, verification tier and the existing Stage 3/4 event lineage are rechecked on each request. Production mode and unavailable schema/storage gates remain closed; local synthetic PDF testing does not activate production delivery. The API records an authorized request, not proof of recipient receipt or human viewing.

## 6. Version and access history behavior

The Phase 04 immutable version table remains the version authority. Upload/replacement tests establish classification and append-only version behavior; published Business replacement is rejected under current lifecycle rules. Viewer API never grants historical versions. Append-only viewer request records retain exact Business/document/version/file, role-scoped viewer, Connection, stage/action, timestamp, authorization provenance and an unconfirmed delivery outcome. Owner history is bounded to 20 rows per page and cannot cross Business ownership. Existing Phase 04 owner-operation audit remains separate.

## 7. Legacy capability preservation

The supplied Antigravity audit identified protected Pitch Deck and Business Plan access, encrypted/private handling, stage control, NDA and verification checks, per-Business isolation, and fail-closed access audit, with no functional document-management UI. This implementation preserves those applicable capabilities through current Phase 04 storage/versioning and Phase 06 disclosure services, and adds Founder management plus truthful viewer history. The legacy source was not re-audited. Register D09 remains partial because production authorities and OD-05 remain pending; no capability is marked complete solely from local QA.

## 8. Verification results

| Check | Result |
|---|---|
| Consolidated isolated MariaDB relationship/disclosure/document suite (prior implementation run) | **Historical report result: passed 1/1 consolidated test** on MariaDB 10.4.32 using `vault_relationship_test@127.0.0.1:3307`; synthetic fresh and representative upgrade schemas only. Not reproduced during the 2026-12-19 resumption. |
| Document assertions in suite | Fixed classification; valid replacement/version preservation; Tier 0 and missing-NDA denial; Stage 3 Pitch Deck; Stage 4 Business Plan; Stage 3 denial of plan; wrong Business/role and stale identifier denial; revocation fallback; tier loss/restoration safeguards; explicit reevaluation/reauthorization; Stage 2 revocation; immutable access history; audit failure blocks content; migration/trigger execution |
| Existing authorization and concurrency assertions | Passed in the consolidated run, including relationship/NDA races and production fail-closed assertions |
| QA teardown and privilege inventory (prior implementation run) | Historical report result: synthetic schemas cleaned; no cleanup/inventory errors; application and QA-prefix privilege inventories unchanged. The resumption attempt stopped before schema creation and did not reach a post-run inventory check. |
| Resumption: `node --test test/protected-documents-contract.test.js` | **Passed 5/5** |
| Resumption: `node --test test/migrations.test.js test/protected-documents-contract.test.js` | Initially exposed stale migration-test expectations (ledger ended at Phase 05; statement count assumed one statement/file). Updated `services/api/test/migrations.test.js` with the Phase 06 migration sequence, statement-count calculation and Phase 06.5 migration invariants; final result **10 passed, 0 failed**. |
| Resumption: targeted backend `node --check` for protected-document service/routes, Business file/document service/routes and relationship integration test | **Passed** (all syntax checks exited 0) |
| Resumption: mobile `npm.cmd run typecheck` | **Passed** (`tsc --noEmit`, exit 0) |
| Resumption: targeted mobile ESLint on protected-document API, management/history components and Connection screen | **Passed** (exit 0) |
| Resumption: isolated MariaDB integration test `test/relationships.integration.test.js` | **Blocked before schema creation.** Harness rejected configured non-root runtime identity because pre-provisioned `vault_relationship_qa_%` and `vault_relationship_upgrade_%` DML scopes are absent: “The non-root API identity lacks pre-existing isolated QA and upgrade schema scopes.” It performed only a read-only `SHOW GRANTS` probe and stopped; no schema creation, migration, data write, grant change or cleanup was reached. No grants were added/changed. |

No development schema migration/reset, grant/credential modification, broad regression, native build, Expo export, browser automation, benchmark or physical-device/accessibility test was run.

## 9. QA cleanup and privilege inventory

The prior passing harness run used its existing Git-ignored QA configuration, dedicated non-root `vault_relationship_test` identity, MariaDB at `127.0.0.1:3307`, and disposable synthetic schemas. Its report records cleaned owned schemas/fixtures and no privilege inventory delta. On 2026-12-19 the same harness could not proceed because the configured runtime identity lacked its required pre-provisioned QA/upgrade schema scopes. That attempt stopped after `SHOW GRANTS`, before creating schemas or using the root setup connection. No credentials were emitted and no grants were modified. The protected baseline `vault_ventures_mobile` was not migrated or modified.

## 10. Changed files

Phase 06.5 implementation files:

- `database/migrations/20261217140000_participant_protected_document_access.sql`
- `services/api/src/modules/disclosures/protected-documents.js`
- `services/api/src/modules/disclosures/repository.js`
- `services/api/src/modules/disclosures/routes.js`
- `services/api/src/modules/businesses/business.files.js`
- `services/api/src/modules/businesses/documents/service.js`
- `services/api/src/modules/businesses/documents/routes.js`
- `services/api/test/protected-documents-contract.test.js`
- `services/api/test/migrations.test.js` (resumption fix: include existing Phase 06 migrations in expected order and count parsed SQL statements; assert protected-document migration invariants)
- `services/api/test/relationships.integration.test.js`
- `apps/mobile/src/services/protectedDocumentsApi.ts`
- `apps/mobile/src/workspace/ProtectedDocumentAccess.tsx`
- `apps/mobile/src/workspace/BusinessViewerAccessHistory.tsx`
- `apps/mobile/src/workspace/BusinessFilesPanel.tsx`
- `apps/mobile/src/workspace/BusinessDocumentCollection.tsx`
- `apps/mobile/src/app/relationships/connections/[connectionId].tsx`

Phase 06.5 documentation/register additions or corrections:

- `docs/LEGACY_CAPABILITY_REGISTER.md`
- `docs/Backend_Functional_Specification.md`
- `docs/API_Contract.md`
- `docs/Database_Design.md`
- `docs/Testing_Specification.md`
- `docs/Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md`
- `docs/phases/PHASE_06_CONNECTION_DISCLOSURE.md`
- `docs/phases/PHASE_06_4C_STAGE4_ADVANCED_DISCLOSURE_IMPLEMENTATION_REPORT.md` (final status context corrected)
- `docs/phases/PHASE_06_5_PROTECTED_DOCUMENTS_IMPLEMENTATION_REPORT.md` (this report)

Other pre-existing modified and untracked work remains preserved and is not attributed to Phase 06.5 here.

## 11. Genuine remaining blockers and limits

1. Genuine Admin publication/moderation and immutable publication provenance integration is still required for production access.
2. Genuine Admin verification history is absent; account-tier signals alone do not establish an Admin action.
3. Approved production NDA content and authoritative legal approval/version provenance are absent. No legal text was fabricated.
4. OD-05 production storage, malware scanning, retention, secure delivery and privacy policy remain unresolved. Production file delivery stays disabled/fail closed; no scan result is fabricated.
5. Previously downloaded copies cannot be remotely revoked. The app prevents future authorized reads and clears transient local state where possible.
6. Historical records with an invalid stage tag are not backfilled or silently disclosed. They require safe owner replacement/republication under the approved lifecycle.
7. UI was checked through source, typecheck and lint only; no device, accessibility or visual-preview acceptance was performed. Performance/load behavior is unverified.

## 12. Evidence-based quality ratings

| Area | Rating | Evidence and limitation |
|---|---:|---|
| Functionality | 8/10 | Main authorized, denied, lifecycle and owner workflows pass focused integration; no production authority integration |
| UI/UX | 7/10 provisional | Existing theme/journeys reused and typed/linted; no device or accessibility review |
| Backend architecture | 8/10 | Dynamic role-scoped authorization, existing file abstraction, exact provenance, audit-before-delivery |
| Database design | 8/10 | Forward-only fresh/upgrade migration, composite identity, FKs/indexes/triggers and immutable events verified |
| Security | 8/10 | Opaque denial, current-version only, dynamic revocation, fail-closed audit and production gates verified in targeted suite |
| Privacy | 8/10 | Safe locked metadata and owner scoping; delivery is not overstated; production privacy/retention policy pending |
| Performance | Unverified | Bounded history and indexes present; no benchmark or load run |
| Code quality | 8/10 | Focused reuse, contracts, TypeScript and lint/syntax checks; no full review/regression |
| Testing | 8/10 | Historical consolidated isolated suite is reported passed; current contract/migration suite is 10/10, typecheck/lint/syntax pass. Current MariaDB integration rerun is blocked by missing pre-provisioned QA scopes; no device/production suite. |
| Legacy capability preservation | 8/10 provisional | Audited document capabilities have improved working Participant equivalents; D09 remains partial pending production dependencies |

## Owner-facing recommendation

Accept Phase 06.5 as a completed Participant implementation for owner review based on the existing successful isolated integration evidence and current passing lightweight checks. The current MariaDB suite could not be independently rerun because its required least-privilege QA grants are absent; resolving that requires an owner-authorized QA identity/scope and does not authorize changing existing grants. Production protected delivery remains gated on the listed Admin, legal and OD-05 decisions/integrations. Phase 06.6 has not begun.
