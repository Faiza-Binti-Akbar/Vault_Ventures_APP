# Phase 06.3A — Disclosure Completion & Security Hardening

**Verdict:** Ready for owner review of this corrective scope. Not production-ready; no Phase 06.4 work is authorized by this report.

## Summary and correction disposition

| Requested correction | Result |
|---|---|
| Extended Market/Competition and Traction/Validation fields | **Blocked by missing approved source.** Business form/schema has only the existing `marketCompetitionSummary` and `tractionValidationSummary` teaser summaries. Deeper prompts/answers are in Founder-private Readiness inputs and cannot be re-used. No duplicated or generated fields added. |
| Existing published Business compatibility | **Already safe; corrected UX and tested.** A Business without a disclosure projection retains eligible Stage 1, has no Founder preview or request/grant action, and receives a truthful unavailable reason. No snapshot is backfilled from mutable data. |
| Revision/stale grant protection | **Implemented and tested.** Old grant stops working after a synthetic draft edit; a new approved publication revision stays Stage 1 until a fresh Founder grant. A stale preview is rejected without a new event. |
| Disclosure event history | **Corrected and tested.** Added bounded cursor pagination past the prior 50-event response cap; mobile can load older events. |
| Authorization consistency | **Previously partly unverified; focused assertions added and passed.** Exact Business/role, active Connection, approval version, dynamic read, revocation/closure and immutable-event paths are exercised. |
| Mobile disclosure UX/state | **Corrected; source-level verified, runtime unverified.** Progress, context, status explanations, role headings, missing-source copy, refresh/retry, history continuation and protected-state clearing improved. |

## Stage 2 field availability and provenance

| Audience | Available fields | Source/status |
|---|---|---|
| Common | `problemStatement`, `proposedSolution`, `targetCustomer`, `revenueMethod` plus unchanged teaser fields | Captured from current Business columns in the immutable submission projection; included only when present. Synthetic API verified. |
| Investor | `fundingTargetBdt`, `fundingPurpose`, `acceptedInvestmentTypes`, `riskLevel`, `expectedInvolvement` | Existing Business fields/relation, immutable submission-time snapshot, Investor account-role only. Synthetic projection verified. Funding target is Business-wide, not a personal commitment. |
| Professional | `requiredSkills` (active catalogue-backed only), `requiredExperienceLevel`, `requiredAvailability`, `compensationPreference`, `teamCapabilitySummary` | Existing Business fields and skill catalogue, immutable submission-time snapshot, Professional account-role only. Synthetic projection verified. |
| Additional Market/Competition detail | Unavailable | No distinct approved audience-safe source. Existing summary remains Stage 1 teaser content. Detailed readiness answers remain private. |
| Additional Traction/Customer Validation detail | Unavailable | Same limitation: no separate approved source apart from teaser summary and private readiness answers. |

`business-stage2-v1` digest covers audience, content revision, teaser snapshot hash, lifecycle revision, current publication event and allowlisted audience values. Authorization is associated with a composite-FK-bound Connection, Business, Founder role and exact viewer role; it also stores submission, projection version/digest, lifecycle revision and publication-event ID. The projection row and event history are immutable. Current publication eligibility is re-evaluated for each protected read. Stage 1 remains `business-teaser-v1` unchanged.

### Existing Business operating path

Earlier published submissions without a Stage 2 projection remain Stage 1-only. The Founder sees that no approved Stage 2 snapshot exists; request and grant are unavailable. A new approved submission can acquire a projection only through the existing submission/publication path. A new content/publication revision invalidates previous grants. The system does not auto-resubmit, invent an Admin decision, or create a historical snapshot from live mutable fields. If the approved submission/projection is stale or absent, Stage 2 stays locked; Stage 1 is returned only while current publication eligibility independently holds.

Adding separate detailed market or traction fields would require an owner-approved Business schema/wizard change and an explicit safe external visibility decision. This is a product decision, not a current authorization defect, and does not by itself block NDA architecture work.

## Revision and authorization evidence

Named assertions in the single consolidated integration run:

- **Original grant:** `originalGrant` commits; `originalViewerDetail` contains only the original approved `proposedSolution`.
- **Private draft edit:** `draftConnectionDisclosure` returns effective Stage 1 with no projection; the unpublished discovery route returns 404; the synthetic private draft value is never returned.
- **New approved revision:** `invalidPublishedDraft` returns Stage 1 and omits `proposedSolution`; `changedFounderPreview` has a new digest and reports `staleGrant`.
- **Stale preview:** `stalePreviewGrant` returns 409 `STALE_DISCLOSURE_PREVIEW`; `eventCountAfterStaleGrant` equals the count before the attempt.
- **Projection tampering:** `verifiedProjection(...commonHash=0×64...)` returns null; update of the immutable projection is rejected by its database trigger.
- **Fresh explicit re-grant:** `freshGrant` commits; `newViewerDetail` receives only the revised approved value; the prior `granted` event remains and a separate `re_granted` event binds the new submission.
- **Historical Business:** `legacyFounderDisclosure` has no preview/grant permission; `legacyViewerBusiness` remains Stage 1; `legacyRequest` is rejected as projection-unavailable; no snapshot is backfilled.
- **No incidental permission:** Stage 1 request with `?stage=2`, active Connection without grant, and Professional Application without an exact Professional Connection do not return Stage 2.
- **Role/business isolation:** `crossBusinessGrant` is rejected; dual-role Investor cannot read or mutate a Professional Connection disclosure; the Professional role sees only its Professional projection.
- **Revocation/closure:** existing `revocation`, `closedDisclosure`, and subsequent discovery assertions confirm later protected reads omit Stage 2.
- **Read-only/immutable history:** disclosure reads leave event counts unchanged; UPDATE/DELETE of disclosure events are rejected.

The consistency boundary is transaction snapshot time: a protected read whose snapshot starts after committed revocation/closure is denied. An already-authorized read that overlaps a later revocation can complete against its earlier snapshot; already-delivered information cannot be recalled.

## Bounded history API and mobile experience

`GET /api/v1/connections/:connectionId/disclosure` returns the latest 20 events and an optional cursor. New `GET /api/v1/connections/:connectionId/disclosure/history?limit=1..50&cursor=...` revalidates the current party role and exact Connection on every request, then reads one indexed `(authorization_id,id)` page in stable descending event-ID order. The cursor is a string anchor using an internal event row ID, but is only applied inside the authorization already resolved for that Connection; it cannot change the connection or role scope. Invalid, zero, overflow and malformed cursors are rejected. Reads use a transaction snapshot, private/no-store, one actor join query and no writes. No schema/index change was needed.

The synthetic fixture creates 24+ valid disclosure transitions, walks pages of seven, retries an unchanged first page and compares the concatenated API event IDs with every stored event. Assertions verify no duplicate, missing or reordered history, invalid limit/cursor rejection and outsider denial. Founder disclosure requests remain separately paginated by Business.

Mobile Connection detail now separates effective stage from authorization state, shows four-stage progress and Business/counterparty context, states why requests/grants are unavailable, groups exact audience preview/information, confirms consequential actions, refreshes stale previews, and offers retryable Load Older History. Discovery detail links to complete Connection history and explains pending, declined, revoked, stale and unavailable-snapshot states. It no longer duplicates common Professional fields. Stage 3/4 remain locked.

Protected state is component memory only; no persistent local cache was added. Focus and Business/Connection changes clear old data before fetching. Failed disclosure mutations now clear Stage 2 state and re-fetch authorization before rendering; stale responses remain ticket-guarded. Logout changes the protected navigation guard and unmounts Participant routes. Role switching leaves the route for Profile and returns through focus revalidation. These are source-level findings, not device/runtime proof.

Accessibility source review confirms labeled controls, confirm dialogs for grant/revoke/decline/close, minimum 44–48 px action heights, scrollable narrow layouts, wrapped labels/values, loading/retry states and a text label for progress. Actual assistive-technology and physical-device behavior remain unverified.

## Schema, approvals and remaining gates

No migration, schema, grant, backup or existing database data was changed. Existing Phase 06.3 migration files/checksums remain untouched. Synthetic schema was created/dropped by the authorized local-root QA harness only; the application schema `vault_ventures_mobile` was not selected or migrated. No QA schema remains after the passing harness.

Remaining owner decision: whether to add separately authored Market/Competition and Traction/Validation detail to the Business wizard and approve precise disclosure semantics. Current fields are intentionally not fabricated. Genuine Admin publication integration remains absent; production requests, grants and Stage 2 reads remain fail-closed. No NDA text/version approval was supplied, so Phase 06.4 Stage 3 activation remains blocked by that later gate. No other Phase 06.3A policy was reopened.

## Changed files

- `services/api/src/modules/disclosures/repository.js`, `services/api/src/modules/disclosures/routes.js`
- `services/api/test/relationships.integration.test.js`
- `apps/mobile/src/app/discovery/[businessId].tsx`
- `apps/mobile/src/app/relationships/connections/[connectionId].tsx`
- `apps/mobile/src/services/discoveryApi.ts`, `apps/mobile/src/services/relationshipApi.ts`
- `docs/API_Contract.md`
- This report

All previously uncommitted Phase 06.1–06.3 and unrelated project files were preserved. No legacy or Faiza-owned module was accessed or changed.

## Verification

Focused integration command:

```powershell
$env:RUN_RELATIONSHIP_DB_TEST='true'
$env:PARTICIPANT_RELATIONSHIP_QA_LOCAL_ROOT='true'
node --test --test-force-exit --test-reporter=spec test/relationships.integration.test.js
```

Result: **1 test passed, 0 failed**, isolated synthetic MariaDB 10.4.32. It covers Phase 06.3A assertions plus existing Phase 06.1/06.2 relationship checks, and fresh/representative upgrade migrations. It is one consolidated suite, not multiple independent tests.

Other focused commands (from the stated working directories):

```powershell
# services/api
$files=@('src/modules/disclosures/repository.js','src/modules/disclosures/routes.js','test/relationships.integration.test.js')
foreach($f in $files){node --check $f; if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}}

# apps/mobile
npm.cmd run typecheck
.\node_modules\.bin\eslint.cmd 'src/app/discovery/[businessId].tsx' 'src/app/relationships/connections/[connectionId].tsx' src/services/discoveryApi.ts src/services/relationshipApi.ts

# repository root; read-only Git commands
git -c safe.directory=G:/Vault_Ventures_APP diff --check
git -c safe.directory=G:/Vault_Ventures_APP rev-parse HEAD
```

| Check | Result |
|---|---|
| Backend `node --check` on changed disclosure modules and integration test | Passed (exit 0) |
| Mobile `npm.cmd run typecheck` | Passed (exit 0) |
| Focused ESLint on changed Participant routes/services | Passed (exit 0) |
| `git diff --check` and read-only HEAD check | Passed; HEAD remains `44cf9fd75d190d504c1881d86d08225d7d342a38` |
| Runtime performance, device/UI/accessibility, Android/iOS build | Not run |
| Live development database/schema/privileges | Not accessed or modified |

No application DB grants or system tables were changed. No dependency install, build, browser automation or broad regression run was performed. Git status still contains the previously uncommitted Phase 06 work plus the scoped Phase 06.3A files above; nothing was staged, committed, pushed or rebased.

## Before/after provisional quality ratings

| Category | Phase 06.3 | Phase 06.3A | Evidence and limit |
|---|---:|---:|---|
| Feature completeness | 7 | 7.5 | History continuation and compatibility behavior completed; detailed market/traction sources remain unavailable. |
| Functionality | 7 | 8 | Consolidated synthetic API/migration suite passes; mobile device use unverified. |
| Mobile UI/UX | 6 | 7.5 | Structural status, preview, progress, retry and history changes; physical layout/assistive behavior unverified. |
| Backend architecture | 8 | 8.5 | Scoped history endpoint and current-source reauthorization reuse existing service and transaction boundaries. |
| Database design | 8 | 8 | No schema change; existing immutable constraints and history index verified in synthetic fresh/upgrade path. |
| Security | 7 | 8.5 | Revision, tamper, role/business, decline/revoke/closure assertions pass; production Admin integration remains fail-closed. |
| Privacy | 8 | 8.5 | Readiness and role-specific allowlists remain constrained; no private-data source added. |
| Authorization correctness | 7 | 8.5 | Fresh/stale publication, legacy snapshot, exact role and unauthorized cursor paths exercised. |
| Concurrency/data integrity | 7 | 8 | Existing transaction/race checks retained; overlapping read boundary documented. |
| Performance | Unverified | Unverified | No runtime/load measurement. History uses bounded indexed reads; no benchmark claimed. |
| Code quality | 7 | 8 | Focused changes only, no migration churn; lint/typecheck final result pending below. |
| Testing | 7 | 8.5 | One broad focused synthetic suite, fresh/upgrade path; no device evidence. |
| Improvement over legacy | 8 | 8 | Provisional comparison relies on supplied static audit evidence; no legacy source re-audit. |
| Overall | 7 | 8 | Source and synthetic evidence only; not production certification. |

## Acceptance and Phase 06.4 readiness

**Phase 06.3A:** Ready for owner review once the final mobile lint/typecheck and diff hygiene commands below are reconfirmed.  
**Phase 06.4:** Not authorized to start. No critical stale-grant, scope, or history-integrity defect remains identified by this focused evidence. Owner acceptance of 06.3A is still required. Later NDA architecture can be separately assigned, but actual NDA acceptance/Stage 3 activation requires owner-approved immutable agreement text/version and the real publication/operational gates; optional detailed Market/Traction fields alone do not block that architecture work. Stage 3/4 remain locked.
