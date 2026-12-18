# Phase 06.4B — Stage 3 Protected Disclosure Implementation Report

**Status:** Implemented as a server-controlled, synthetic-QA-verified Stage 3 entitlement foundation. Production disclosure remains fail-closed. **Phase 06.4C and Phase 06.5 have not started.**

## 1. Summary

Added an append-only Stage 3 event ledger scoped to the exact Business connection and account-role authorization. Completing bilateral acceptance of the same immutable NDA version activates Stage 3 only when the exact Investor or Skilled Professional account currently has Tier 1, the active Connection and Stage 2 grant remain current, and the publication/projection provenance still matches. Stage 2 revocation and Connection closure append a Stage 3 revocation event when one is active. Every protected disclosure read rechecks the current conditions; no stage is accepted from the client.

The mobile Business detail and Connection detail now show effective Stage 3 state, its prerequisites and why confidential content remains unavailable. **No Stage 3 confidential fields or files are returned.** No exact Stage 3 field allowlist exists in the approved contracts. The Phase 04 pitch deck remains a documented Stage 3 entitlement requirement; file delivery, viewer access auditing and document management remain Phase 06.5.

Production activation remains disabled by the existing gates: no authoritative NDA approval provenance/content, no genuine Admin publication integration, and no production verification review integration. This implementation does not fabricate any of them or change the Phase 06.4A rule for Tier 1 before NDA initiation/individual acceptance.

## 2. Requirements and policy boundary

Verified source identifiers: **FEAT-017; DIS-003, DIS-005..008, DIS-009, DIS-011, DIS-013; BE-DIS-003..005, BE-DIS-007..008; BE-VER-007; ROL-004/005; DB-E007, DB-E036..039; API-E-020, API-E-024, API-E-029, API-E-049.**

- MPS DIS-003 and backend BE-DIS-003 support Stage 2→3 after bilateral NDA acceptance and viewer Tier 1; Stage 4 remains separate and requires explicit Founder confirmation. The client submits no stage value.
- ROL-005 applies Tier 1 to the exact Investor/Professional viewer. No Founder Tier 1 requirement was added.
- BE-VER-007 / DEC-016 remains unresolved on whether Tier 1 is required before NDA initiation or each acceptance. Phase 06.4A behavior remains unchanged; Tier 0 parties can complete the synthetic NDA acceptance workflow, but cannot activate Stage 3.
- Stage 3 activation is a server consequence of the last bilateral acceptance when current prerequisites hold. No new client-selected activation action was added. If Tier 1 is attained only after both acceptances, there is no automatic retroactive activation; the authorized re-request/activation policy remains unresolved.
- The exact Stage 3 confidential field allowlist and source provenance mapping are absent. No candidate field is guessed or projected.
- NDA decline/re-request, expiry, replacement and termination policy remain as documented in Phase 06.4A; no new behavior was added.
- Stage 4 and Deal, hiring, interview, offer, onboarding, team membership and messaging flows remain out of scope.

## 3. Eligibility, state and field matrix

| Stage | Server condition | Fields/files returned by this milestone |
|---|---|---|
| 1 — Teaser | Existing `business-teaser-v1` projection | Existing teaser allowlist only |
| 2 — Extended | Active exact Business Connection, current eligible publication, current Founder-approved role-scoped grant/provenance | Existing immutable role-specific Stage 2 projection only |
| 3 — NDA Protected | All Stage 2 conditions; exact bilateral acceptance records match one immutable agreement version/digest; current Tier 1 for the exact viewer account-role; immutable Stage 3 activation event matches current NDA, grant, projection and publication provenance | **No additional confidential fields.** The UI communicates entitlement/prerequisites only. Pitch-deck entitlement is documented; no file metadata/content delivery here. |
| 4 — Full Proposal | Separate explicit Founder confirmation remains required | Always locked |

Access is denied when Connection closure, Stage 2 revocation, changed publication/projection provenance, missing/mismatched bilateral acceptance, or current Tier 1 loss is observed. Stage 2 revocation and Connection closure append a Stage 3 revocation event if Stage 3 had been active. Agreement and prior event evidence are retained. A changed publication cannot reuse an old activation because the event is bound to the prior immutable publication/projection provenance.

**Verification-loss limitation:** reads immediately deny Stage 3 while the current tier is below 1. The existing participant schema exposes a mutable tier value but no authoritative verification-history/event integration, so a later tier restoration cannot be distinguished from continuous eligibility. No GET mutates history. Until a genuine verification-loss event source is integrated, restoration-after-loss must remain a production activation blocker; no production path is enabled here.

## 4. API, database and mobile changes

- Added `participant_disclosure_stage3_events`, an append-only, role/Business/Connection-scoped ledger with its own sequence, agreement version and digest, NDA identity, Stage 2 revision, submission/projection hash, lifecycle/publication identity and viewer tier at activation. Foreign keys, checks, indexes and insert/update/delete triggers protect provenance and immutability.
- Added a forward-only migration: `20261217100000_participant_stage3_entitlement`.
- Disclosure reads now return Stage 3 status, current effective stage and a safe locked reason. Discovery Business detail also exposes that status without adding confidential projection fields. Route schema guard requires the new migration.
- NDA bilateral-completion transaction appends one Stage 3 activation event only when current Tier 1 and current Stage 2/publication checks pass. Stage 2 revoke and Connection close append a Stage 3 revocation event. Transactions remain atomic with the triggering transition.
- Mobile Connection and Business detail show effective stage, bilateral status, viewer Tier 1 prerequisite and content/file boundaries. Existing request tickets and screen-focus reloads clear old data during navigation/session changes. Existing theme tokens and palette are reused.
- No Phase 04 file storage, versioning, replacement or owner audit behavior was duplicated or modified.

## 5. Security, privacy and concurrency

- Server resolves actor from authenticated account plus active role; each query stays bound to the exact Business Connection and counterparty account-role.
- Stage is derived on the server. Client-provided stage, tier or NDA status is not accepted.
- Bilateral acceptance rows are independently checked against both exact parties, immutable version and digest. The activation event is tied to the same NDA and current Stage 2 publication/projection provenance.
- Protected discovery reads remain read-only and `no-store`; current eligibility is rechecked on every read.
- Stage 4 is locked; storage keys, private URLs, identity documents, readiness results and mutable drafts are not exposed.
- A single accepted-state transaction writes the bilateral transition and Stage 3 event; repeated requests cannot append another activation at the same authorization sequence. Existing connection/NDA race suite remains in the same focused run.
- No production agreement, publication approval, Admin action or Tier 1 event is fabricated. Production behavior remains fail-closed.

## 6. Verification and QA inventory

**Mobile:**
- `npm.cmd run typecheck` — passed.
- `node node_modules/eslint/bin/eslint.js 'src/app/relationships/connections/[connectionId].tsx' 'src/app/discovery/[businessId].tsx' src/services/relationshipApi.ts src/services/discoveryApi.ts` — passed.

**Backend:**
- `node --check` passed for the changed disclosure repository/routes, NDA repository, relationship application repository and integration test; migration runner syntax check also passed.
- `git diff --check` — passed (Git emitted only existing LF→CRLF working-copy notices).
- Expo SDK 58 versioned docs were checked before the mobile UI edit. No Expo API or dependency was added.

**One consolidated isolated MariaDB/API integration run:**
- Command used the ignored test-only config without printing it and invoked `node --test --test-force-exit --test-reporter=spec test/relationships.integration.test.js` once.
- MariaDB **10.4.32-MariaDB**; synthetic schema `vault_relationship_qa_5e97e4a977c1` was harness-owned and removed by cleanup.
- Result: **1 passed, 0 failed, 0 skipped**. Fresh migration and representative upgrade paths passed.
- Stage 3 assertions passed: Tier 0 bilateral NDA stays at Stage 2; Tier 1 synthetic Investor bilateral completion creates exactly one activation and returns effective Stage 3; Stage 4 remains locked; Tier loss denies Stage 3; Stage 2 revoke appends one Stage 3 revocation and denies subsequent Stage 3 reads.
- Existing NDA/connection race scenarios passed in the same run: the observed outcomes were closure/revocation winning (accept/initiation denied with 409; closure/revocation succeeded). No full concurrency stress test or benchmark was run.
- Harness before/after privilege inventory comparison passed: no synthetic schemas remained; historical matching grant inventory remained at 69 rows; the two pre-provisioned dedicated-prefix grant rows and the single application-schema grant row were unchanged. No grant, system-table or application-schema data mutation was performed by the test runtime.

The first PowerShell attempts to invoke `npm`/`npx` scripts were blocked by execution policy; no policy change was made. The `.cmd`/local Node entrypoints above ran successfully.

## 7. Changed files for Phase 06.4B

- `apps/mobile/src/app/discovery/[businessId].tsx`
- `apps/mobile/src/app/relationships/connections/[connectionId].tsx`
- `apps/mobile/src/services/discoveryApi.ts`
- `apps/mobile/src/services/relationshipApi.ts`
- `database/migrations/20261217100000_participant_stage3_entitlement.sql`
- `services/api/src/modules/disclosures/repository.js`
- `services/api/src/modules/disclosures/routes.js`
- `services/api/src/modules/nda/repository.js`
- `services/api/src/modules/relationships/applications.js`
- `services/api/test/relationships.integration.test.js`
- `docs/phases/PHASE_06_4B_STAGE3_PROTECTED_DISCLOSURE_IMPLEMENTATION_REPORT.md`

All unrelated modified/untracked files from prior work were preserved. Nothing was staged, committed, pushed, merged or deleted.

## 8. Ratings

Ratings below distinguish focused automated evidence from broader production/visual claims.

| Area | Rating | Evidence/limit |
|---|---:|---|
| Functionality | 7/10 | Synthetic Tier 0 denial, Tier 1 activation, revocation and read gates pass; no confidential Stage 3 fields/files and no production enablement. |
| UI/UX | 7/10 provisional | Prerequisites, locks and next context are presented using existing design tokens; no physical-device or visual review was performed, so 9/10 is not claimed. |
| Backend architecture | 8/10 | Reuses current relationship, disclosure, NDA, publication and projection services; no production Admin integration. |
| Database design | 8/10 | Forward-only append-only ledger with provenance FKs, checks, triggers and focused fresh/upgrade migration coverage. |
| Security | 8/10 | Server-side exact-party gates, immutable event evidence, no-store responses, current read checks and synthetic negatives passed; production gates stay closed. |
| Privacy | 8/10 | No Stage 3 content/file metadata or storage location is exposed; verification-history restoration gap remains. |
| Performance | 7/10 provisional | Indexed exact-authorization lookups and bounded history; no workload benchmark or production dataset. |
| Code quality | 8/10 | Focused lint, typecheck and backend syntax checks passed; no broad maintainability audit. |
| Testing | 8/10 | One consolidated DB/API run plus focused mobile/backend checks; no physical-device test or schedule stress. |
| Legacy capability preservation | 7/10 | Four-stage progression and pitch-deck entitlement retained; Stage 3 field disclosure and document delivery intentionally remain gated. |

## 9. Remaining prerequisites and acceptance recommendation

Before any production Stage 3 content activation, owners must approve an exact Stage 3 field/source allowlist; provide approved immutable NDA text and its authoritative version/effectivity workflow; integrate genuine Admin publication approval; integrate a genuine Tier 1 review/history signal that makes verification loss durably revoke prior entitlement; and assign protected pitch-deck classification, delivery and viewer audit to Phase 06.5. The Tier 1 timing before NDA initiation/each acceptance and post-decline re-request policy remain pending as recorded.

**Recommendation:** accept this milestone only as a technical Stage 3 entitlement and mobile status foundation under isolated synthetic QA. Do not interpret it as production Stage 3 disclosure readiness. Owner review should specifically decide whether the current synthetic activation/locked-content boundary is accepted and assign the unresolved policy/integration prerequisites before any later disclosure milestone. Stop here; Phase 06.4C/06.5 has not begun.
