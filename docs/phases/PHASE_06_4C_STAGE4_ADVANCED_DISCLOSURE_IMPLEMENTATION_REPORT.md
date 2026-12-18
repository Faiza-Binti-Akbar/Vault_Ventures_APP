
## Phase 06.4C implementation report

### Status

Implementation is present but **not ready for acceptance**. The scoped Stage 4 and tier reevaluation behavior is implemented. One permitted consolidated MariaDB run reached a failing pre-existing Stage 3 availability assertion; the response contract was corrected afterward, but the database run was not repeated. Therefore migration runtime and end-to-end Phase 06.4C behavior remain unverified after the final edits.

### Scope and decisions

Owner-approved for this bounded Phase 06.4C step: the owning Founder explicitly authorizes and revokes Stage 4 for one exact Business/Connection/viewer account-role; Stage 4 falls back to independently valid Stage 3 or lower on revocation and requires a fresh Founder action after Stage 3 evidence changes. Real tier downgrade immediately denies Stage 3/4; only explicit viewer reevaluation can restore Stage 3 and a separate Founder action can restore Stage 4. Tier 1 acquired after bilateral NDA may be considered only by explicit reevaluation, reusing the existing NDA solely when its exact provenance remains current.

No Stage 3/4 confidential field mapping is approved. Pitch deck/business plan remain Phase 04-backed file entitlements for Phase 06.5. File listing, metadata, delivery and access history are not implemented here. Legal content/version approval, DEC-016/BE-VER-007 initiation timing, and unrelated pending decisions remain unresolved. Production behavior remains fail closed.

### Changes

- Added a forward-only Participant migration with a historical Stage 3 activation marker and append-only advanced evidence for viewer reevaluation, system tier-loss invalidation, Stage 4 Founder authorization/revocation, and exact bilateral NDA/publication/projection provenance. Actual Tier 1+ to Tier 0 account transitions append system-originated events without pretending to be Admin actions. Upgrade backfill records only prior actual Stage 3 activations.
- Updated NDA Stage 3 activation to maintain the activation marker.
- Added server endpoints for explicit Stage 3 reevaluation and Stage 4 authorization/revocation. Reads dynamically verify exact active role/Connection/Business, current grant and publication, bilateral accepted NDA, tier and event lineage. Matching/saves cannot authorize; client stage parameters cannot grant access. Production gates remain closed.
- Added connection-detail actions, lifecycle history, effective-stage display and Stage 4 summary on discovery detail. No Stage 3/4 field values or file content are exposed.
- Added focused QA assertions for owner/role denial, Stage 4 revoke/fallback/retry/reauthorization, tier-loss/restore/explicit reevaluation, post-NDA Tier 1 and upgrade migration evidence.
- Appended scoped owner-approved 06.4C notes to the Decision Register, Phase 06 disclosure contract, API, backend, database, mobile and testing specifications.

### Requirements traced

FEAT-016/017; DIS-003..009; CON-001..005 for established Connection identity; BE-VER-007 (current Tier 1 access gate; initiation/acceptance timing still pending); BE-DIS-003..007; ROL-004/005; API-E-020/024/029 and disclosure routes; Phase 04 document storage/version contracts. Stage 4 explicit Founder confirmation follows BE-DIS-004. No Phase 07 hiring or Phase 08 Deal integration was introduced.

### Verification

- `npm.cmd run typecheck` from `apps/mobile` — passed after final code edits.
- Local ESLint on the two changed screens and discovery/relationship API types — passed after final code edits.
- `node --check` on disclosure repository/routes, NDA repository and consolidated relationship integration test — passed after final edits.
- Migration parser check — parsed seven statements, including four complete trigger statements; passed after final edits. This is a parser check, not MariaDB DDL execution.
- `git diff --check` — passed; Git only reported LF-to-CRLF working-copy notices.
- One isolated QA run on MariaDB 10.4.32 used `vault_relationship_qa_37d84aeafa12`. It **failed** at `test/relationships.integration.test.js:320`: Tier 0 bilateral acceptance returned `stage3.available=true` while the assertion expected false. The failing run cleaned up its synthetic schema (the harness reported no cleanup failure). I changed response availability semantics afterward to keep `available=false` until current Tier 1 while distinguishing NDA provenance eligibility. The run was not repeated; all other assertions and migration runtime remain unverified. No migration was run against `vault_ventures_mobile`.
- No Expo export/native build, full regression, visual/device, workload performance or production integration test was run.

### Limitations and acceptance blockers

1. The failed single integration run must be reviewed, and the isolated run repeated under owner approval to verify migrations, trigger behavior, connection workflows and Stage 4 end to end. Until then, implementation is not accepted.
2. Current source exposes account-level `verification_tier`; no authoritative Admin review-history event exists in the Participant-owned interface. The migration records only a system event on a real tier transition. It cannot claim who made or why an Admin decision changed. Production Stage 3/4 stays fail closed until genuine Admin verification provenance and publication/legal integrations exist.
3. No approved confidential Stage 3/4 field allowlists or source mappings exist. These fields intentionally remain absent.
4. Actual Stage 3/4 file listing/delivery/audit is unimplemented and belongs to 06.5 using Phase 04 infrastructure.
5. Approved production NDA content and authoritative version approval workflow are absent; no legal text was created.
6. Physical-device accessibility and rendering were not reviewed; UI rating below is provisional.

### Ratings (evidence scoped)

| Area | Rating | Evidence/limit |
|---|---:|---|
| Functional behavior | 5/10 | Tier 0 Stage 3 denial passed; consolidated QA then exposed the Stage 4 `available` response-contract defect before Stage 4 mutation assertions. |
| UI/UX | 7/10 provisional | Existing theme and relationship screen reused; no device/visual review. |
| Backend architecture | 6/10 | Role-scoped gates and provenance reuse, but Founder-facing Stage 4 status incorrectly marks it available before authorization; Admin/legal production integrations absent. |
| Database design | 7/10 provisional | Fresh and upgrade migrations/triggers executed far enough for earlier assertions to pass; tier-loss trigger behavior was not reached. |
| Security/privacy | 7/10 provisional | Tier 0 denial and exact-party read setup passed; Stage 4 disclosure status is inconsistent, although mutation remains separately gated. No confidential fields/files added. |
| Performance | Unverified | No benchmark; history remains bounded. |
| QA confidence | 5/10 | Consolidated MariaDB run executed fresh/upgrade migrations and passed Tier 0 denial, then failed on the explicit pre-authorization Stage 4 availability assertion. Remaining cases were not reached. |

### Modified and added Phase 06.4C files

- `apps/mobile/src/app/discovery/[businessId].tsx`
- `apps/mobile/src/app/relationships/connections/[connectionId].tsx` (added in earlier 06.x work tree and extended for 06.4C)
- `apps/mobile/src/services/discoveryApi.ts`
- `apps/mobile/src/services/relationshipApi.ts` (added in earlier 06.x work tree and extended for 06.4C)
- `database/migrations/20261217120000_participant_stage4_and_entitlement_recheck.sql`
- `services/api/src/modules/disclosures/repository.js`
- `services/api/src/modules/disclosures/routes.js`
- `services/api/src/modules/nda/repository.js`
- `services/api/test/relationships.integration.test.js`
- `docs/DECISIONS 2_REV6.md`
- `docs/phases/PHASE_06_CONNECTION_DISCLOSURE.md`
- `docs/API_Contract.md`
- `docs/Backend_Functional_Specification.md`
- `docs/Database_Design.md`
- `docs/Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md`
- `docs/Testing_Specification.md`
- This report.

Pre-existing Phase 06 uncommitted and untracked work was preserved. No files were staged, committed, pushed, merged, deleted or applied to the development database.

### Owner handoff

Phase 06.4C is implemented as a fail-closed foundation but **not ready for acceptance** because the sole isolated DB run failed and was not repeated after the contract correction. Owner review and explicit authorization for a further isolated DB run are required before acceptance. Phase 06.5 has not started.

### Additional owner-authorized focused verification — 2026-12-17

The owner authorized exactly one additional consolidated isolated run. The harness preflight confirmed the ignored local configuration targets `127.0.0.1:3307`, baseline schema `vault_ventures_mobile`, and the dedicated non-root `vault_relationship_test` runtime identity. Setup used the harness's explicitly scoped local administrative connection only to create/drop fresh synthetic schemas and inspect baseline inventories. Configuration values and credentials were not printed.

Command: `node --test --test-force-exit --test-reporter=spec test/relationships.integration.test.js` (invoked with the ignored test-only configuration and required QA flags).

Result: **1 failed, 0 passed, 0 skipped** on MariaDB **10.4.32-MariaDB**, synthetic QA schema `vault_relationship_qa_5b151c813179`. The prior failure at line 320 was addressed: the Tier 0 bilateral NDA assertion passed, confirming `stage3.available=false`. The run progressed to line 332 and failed at the second conjunct of the assertion: `stage3.active=true` passed, but `stages[stage=4].available` was `true` while the test requires false before explicit Founder authorization. The current repository constructs that stage as `available: stage4.active || stage4.canAuthorize`; `stage4.canAuthorize` is true for the owning Founder, so the flag means “Founder action offered” rather than “Stage 4 currently authorized.” This is a response-contract defect. The assertion was not weakened and no security gate was bypassed.

The harness cleanup completed without emitting a cleanup or post-run inventory error. Its before/after inventory check therefore found no leftover synthetic schema, no changed QA-prefix grants, and no changed `vault_ventures_mobile` privilege rows. No existing grant was modified. Because the one authorized run failed, later Stage 4 mutation, tier-loss trigger, production and concurrency assertions were not reached in this run; their status remains unverified here. No development-schema migration was run.

No code or assertions were changed after this failure. A further integration run requires new explicit owner authorization. Acceptance remains blocked.

## Corrective completion attempt — final verification record (2026-12-17)

### Corrective changes

The Stage 4 API now separates `accessAvailable` (viewer entitlement currently available), `authorized` (current provenance-valid authorization), and `canAuthorize` (owning-Founder action permission). `stages[].available/effective` now only describe viewer access; `stages[].canAuthorize` is a separate permission. Discovery detail and relationship API types carry these distinctions. Scoped API/Mobile contract notes document the semantics.

A focused pure contract test covers Founder before authorization, viewer before authorization, active authorization and revoked authorization. A valid post-NDA Professional test assertion now expects the reevaluation action to be enabled after Tier 1 is genuinely attained (it immediately invokes that action). The tier-loss database trigger no longer suppresses a later loss event merely because an earlier loss event exists for the same agreement provenance; every actual Tier 1+ to Tier 0 transition can append new invalidation evidence. Integration assertions now cover repeated loss after explicit reevaluation, Stage 4 response-state distinctions, production denial without event creation, and migration trigger presence.

### Static verification

- `node --test test/disclosure-stage4-contract.test.js` — passed, 1/1.
- `node --check` for the disclosure repository, NDA repository, relationship integration test and focused contract test — passed.
- Migration statement parser — passed, seven statements including tier-loss trigger.
- Mobile `npm.cmd run typecheck` — passed.
- Targeted ESLint for relationship/discovery detail screens and API types — passed.

### Authorized consolidated MariaDB runs (budget exhausted)

Both runs used `.env.relationship-qa` without printing its contents. Preflight required the exact dedicated runtime identity `vault_relationship_test`, `127.0.0.1:3307`, and baseline `vault_ventures_mobile`; the existing hardened harness verified scoped grants and synthetic-only schema ownership. Neither run targeted the development schema.

1. Synthetic schema `vault_relationship_qa_499658175ee1`, MariaDB 10.4.32. Tier 0 denial, Founder pre-authorization semantics, production read/authorization denial with no new event, and active-role restoration assertion passed. The suite then failed at `test/relationships.integration.test.js:358`: the non-owner Founder Stage 4 authorization request returned HTTP 500 instead of the required 404.
2. Synthetic schema `vault_relationship_qa_c26644517bba`, MariaDB 10.4.32. Same failure at line 359; response was `{"error":{"code":"INTERNAL_ERROR","message":"Request cannot be completed"}}`. The API intentionally does not expose the underlying exception. No assertion was relaxed. The full two-run allowance is exhausted.

Both harness cleanup hooks completed without cleanup or post-run inventory errors. Their before/after inventory checks therefore reported no leftover current-run synthetic schemas, no changed QA-prefix grants, and no changed `vault_ventures_mobile` privilege rows. No grants or credentials were modified.

### What remains unverified

Fresh migration/trigger creation ran in each schema and earlier Stage 3 integration operations completed. However, the test stopped before owner Stage 4 mutations, verification-loss trigger behavior, repeated tier-loss assertion, representative upgrade migration path, and later concurrency assertions. Those cases cannot be reported as passing. The second run's production fail-closed assertions did pass. The dedicated unit contract and mobile static checks passed. No further MariaDB run is authorized by the current instruction.

### Superseding verdict and evidence-based ratings

This section supersedes the prior acceptance verdict and ratings above. **Phase 06.4C remains incomplete and not ready for owner acceptance.** The confirmed Stage 4 availability mismatch is corrected and its pure response contract passes, but the integration suite now has an unexplained non-owner HTTP 500 that violates the exact-role 404 assertion. The cause requires source/server diagnosis and a newly authorized isolated run after correction.

| Area | Final rating | Evidence and limit |
|---|---:|---|
| Functional behavior | 4/10 | Tier 0 denial and production fail-closed assertions passed; non-owner request returned 500; Stage 4 mutations and tier-loss lifecycle were not reached. |
| UI/UX | 7/10 provisional | Existing mobile relationship screen shows distinct Founder actions; typecheck/lint pass; no device review. |
| Backend architecture | 5/10 | Clear response semantics are implemented; unexplained authorization-path 500 prevents acceptance. |
| Database design | 6/10 provisional | Fresh migration creation succeeded; upgrade path and account tier-loss trigger behavior were not reached end to end. |
| Security/privacy | 5/10 provisional | Server mutation remains gated and production denial/no-write assertions passed; wrong-party request produces 500 rather than expected opaque 404. No extra fields/files were exposed in reached assertions. |
| Performance | Unverified | No benchmark. |
| QA confidence | 3/10 | Focused unit passes; both authorized consolidated runs failed before Stage 4 lifecycle/concurrency completion. |

No additional tests or DB runs were performed after the second failure. Phase 06.5 remains unstarted. No staging, commit, push or merge occurred.

## Owner-authorized completion and final verification — 2026-12-17

This section supersedes the earlier incomplete verdict and run-budget statements. The owner subsequently authorized continued targeted diagnosis and isolated tests until completion.

### Root causes and corrections

- The wrong-party Founder authorization HTTP 500 was caused by `routes.js` calling `mutateAdvanced` while `services/api/src/modules/disclosures/repository.js` did not export that function. The repository now exports the actual mutation implementation. The role-scoped service continues to enforce party ownership, so wrong-party and non-owner requests resolve through the existing opaque not-found path; no exception suppression or hardcoded response was added.
- Stage 4 response semantics remain distinct: `available/effective` mean current viewer access, `authorized` means a current valid authorization, and `canAuthorize` means the owning Founder's permission. The focused contract test covers these states.
- Locked Stage 3 progress now serializes stable boolean `available/effective` values rather than omitting them. The trigger-inventory upgrade assertion now reads metadata through the isolated administrative setup connection because the limited application identity is not the authority for MariaDB trigger metadata. Its ordering expectation follows the actual sorted values. Production runtime behavior remains exercised under the dedicated non-root identity.

### Final verification

The final consolidated command was run against the existing hardened harness using the dedicated `vault_relationship_test` identity, `127.0.0.1:3307`, and protected baseline `vault_ventures_mobile`. The test created only a fresh owned synthetic QA schema and a synthetic upgrade schema; no migration targeted the development schema.

- `test/relationships.integration.test.js` — **passed, 1/1 consolidated integration test**, MariaDB 10.4.32. Covered correct Tier 0 denial; Stage 3 entitlement after Tier 1 and explicit reevaluation; Stage 4 Founder permission, authorization, revocation, fallback and explicit reauthorization; repeated verification loss/restore safeguards; NDA lifecycle races; production fail-closed behavior; immutable event constraints; fresh and representative upgrade migrations, checksums and triggers; and existing authorization/concurrency assertions.
- Race outcomes in the passing run: NDA initiation versus closure returned initiation 409 / closure 200 / zero requests; acceptance versus closure returned 409 / 200 / zero acceptances; acceptance versus Stage 2 revocation returned 409 / 200 / zero acceptances. These are valid serialized outcomes, and the suite also asserts invariants rather than requiring one race winner.
- `node --test services/api/test/disclosure-stage4-contract.test.js` — **passed, 2/2**.
- `node --check` for the disclosure repository and both focused/integration test files — **passed**.
- `git diff --check` — **passed**. Git inspection required a per-command safe-directory override due the workspace owner identity; no persistent Git configuration was changed.
- The existing QA teardown and before/after inventory verification completed without errors in the passing run: synthetic schemas were cleaned, pre-existing schema inventory was preserved, and QA-prefix plus `vault_ventures_mobile` privilege inventories were unchanged. No grants or credentials were modified or exposed.
- Earlier recorded mobile typecheck and targeted lint checks remain the latest mobile static results; they were not rerun because no mobile source changed in this corrective completion.

### Final evidence-based ratings and remaining limits

| Area | Rating | Evidence and limit |
|---|---:|---|
| Functional behavior | 8/10 | Targeted contract and consolidated lifecycle suite pass; no end-to-end device review. |
| UI/UX | 7/10 provisional | Existing relationship views and state distinctions are integrated; no device or accessibility review in this task. |
| Backend architecture | 8/10 | Role-scoped mutations, distinct access/permission semantics, append-only events and explicit reevaluation pass targeted integration assertions. |
| Database design | 8/10 | Fresh and upgrade migrations, trigger inventory, immutable evidence and cleanup pass on MariaDB 10.4.32. |
| Security/privacy | 8/10 | Wrong-party 404 path, production fail-closed checks, verification loss, provenance and race invariants pass; broader security review is outside this focused completion. |
| Performance | Unverified | No benchmark or load test was requested or run. |
| QA confidence | 9/10 | One final consolidated isolated suite and focused contract tests pass; no full regression, native build, browser automation or production deployment test. |

No genuine implementation blocker remains within approved Phase 06.4C. Production Admin integration and device-level review remain outside this verification. The owner authorized and completed Phase 06.5 work separately; see the Phase 06.5 report. Existing work was preserved; no staging, commit, push or merge occurred.
