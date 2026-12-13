# Phase 04.10 — Engineering excellence, evidence integrity and legacy preservation

Date: 2026-12-11. Project: **Vault Ventures Mobile App**. Branch: `feature/alvi-profiles`.

This report covers actual independent Participant Business implementation under the owner's Phase 04.10 instruction. The Phase 04.8 assessment and Phase 04.9 implementation were used as baselines, not repeated as another audit. [The capability register](../LEGACY_CAPABILITY_REGISTER.md) retains all 88 IDs and later-domain obligations. No Admin review was fabricated, no legacy/Faiza module was modified, and no database reset or Git staging/commit/push/merge occurred.

## Delivered functionality and engineering choices

### Protected evidence access history

Forward-only migration `20261211130000_business_file_access_events.sql` adds an indexed, foreign-key-backed event history for protected-file release requests. Local development now has 26 applied migrations. Previously applied migration checksums were preserved.

After existing same-owner, active Founder/session, exact current file association, storage path, size and SHA-256 checks succeed, the service inserts an access event **in the same transaction** and commits before returning content bytes. Database/audit failure withholds bytes. No denied/missing file receives a successful release event. An event describes authorized release intent; it does not assert client receipt, opening or reading. No IP, user-agent, bearer token, session identifier or external telemetry was added.

Owner `GET /api/v1/me/businesses/:businessId/files/access-history` exposes 20 records per cursor page, with retained file UUID/name/hash, slot and date. A cursor must belong to the same Business. The mobile file-management section has a working refresh/earlier-page history, empty/error/busy states and stale-response protection. Old events still reference the original protected file after replacement/detachment; attachment replacement does not rewrite the evidence identity. File metadata also exposes its SHA-256 and server `canEdit` state.

This is an improvement within the **existing nonproduction loopback/local file service**. It does not approve a production audit-retention period, automatic deletion, external sharing, a production provider, malware-scanner bypass or multi-file collection. There is no Participant event-edit/delete endpoint or automatic purge. Database operators still have their existing database privileges; this is not a tamper-proof external audit archive. B22 remains P until the wider policy and production acceptance are resolved.

Sources: `services/api/src/modules/businesses/business.evidence.js`, `business.files.js`, migration above; `apps/mobile/src/workspace/BusinessFileHistory.tsx`, `BusinessFilesPanel.tsx`, `services/businessFilesApi.ts`.

### Upload locking and transaction responsibilities

The authorization/transaction wrapper was extracted into `business.operation.js`. Its ordinary transaction semantics remain unchanged. Uploads use two stages:

1. A short authorized preflight checks current account/session/role, ownership, lifecycle, operation key and resource revision.
2. The connection and account/session locks are released. Bounded multipart intake and image/PDF validation run outside a database transaction; process intake limits and existing byte/pixel/timeout limits remain in force.
3. A new transaction **reauthorizes**, then checks current Business state/revision, persistent rate quota, replay fingerprint and storage quota, stores the association/operation record and increments semantic content/resource revisions atomically.

Idempotency fingerprint/replay precedence is preserved even when prepared content validation fails. Replayed uploads do not reattach a superseded file. Revocation, suspension, role switching, content updates and submission during intake defeat the final mutation. Rollback cleanup and the existing conservative ambiguous-commit handling remain intact. Sanitized in-process `metrics()` exposes only active intake count, used as a causal synchronization barrier in race tests; no diagnostic HTTP route or participant identifiers were added.

The global disk-quota lock, directory scan/write/fsync and protected-file read/hash still occur in the final transaction. Their bounds and production storage replacement remain risks; the completed change specifically removes unbounded client upload pacing and decode work from owner account locks. The shared pool still has ten connections and an unbounded queue. Arbitrary pool sizing/queue limits and wholesale read-lock relaxation were deliberately not introduced without a capacity/service contract.

### Readiness evidence and historical integrity

Assessment detail/current now joins the assessment's original input version and stored rubric definition. It validates that definition's stored SHA-256 and resolves question/answer labels from that definition, rather than using today's questionnaire. Factor evidence includes selected answer code/label, question prompt and original points, persisted basis-point weight, and an exact rational contribution (`numerator / 20000` overall points) or null when incomplete. Source provenance includes input revision/schema/time, rubric hash, answers hash and exact nullable funding snapshot.

Mobile current/historical results provide **Show scoring evidence** with the original selection, points, 12.5% factor weight, contribution, funding snapshot and hashes. Historical source-answer inspection uses the historical result's definition-backed evidence. Existing approved 16 questions, eight factors, integer arithmetic, weak-factor rule, overall rounding, missingness and deterministic assessment storage were not changed. Client division only formats server-provided contribution values; it does not recalculate scores. Document uploads, narrative changes and AI do not become questionnaire evidence by inference. Resume/checkpoint-only changes continue to preserve semantic input revision and assessment freshness.

Sources: `readiness/evidence.js`, `readiness/repository.js`, `readiness/routes.js`; mobile `readiness.tsx`, `readinessApi.ts`. Original rubric remains `readiness/rubric.json`.

### Demand/profile compatibility and data completeness

Owner Business reads/writes return a versioned private `demandContext` built from actual saved values and shared skill codes. Compensation `hybrid` explicitly represents accepting salary and equity; unspecified stays null rather than accepting both. Exact BDT strings including `0.00` stay exact. Risk codes use the existing `risk_level` vocabulary. Inactive skill references retain identity/state. No candidate or participant profile is disclosed through this output, and list/public teaser/submission projections exclude it.

Important incompatibilities are explicit, not silently mapped: Business `entry/experienced/expert` role demand is distinct from Professional profile `skill_proficiency` (`beginner/intermediate/advanced/expert`); part/full/flexible commitment is distinct from numeric weekly availability; Investor involvement remains existing free text. A future matcher must receive an explicit mapping policy or a separately approved participant dimension. `matchingAvailable:false` makes the absence of a matcher clear. No invented hours, years, neutral rank, location-distance inference or financial suitability threshold was added.

The legacy `BusinessProfessionalMatcher.php` contains a fallback offering salary and equity when compensation is absent (around lines 438–440). That omission-sensitive behavior is now an explicit preservation subrequirement under D02; the new context does not copy it. Existing skills/compensation/risk identity is compatible at the data boundary; experience/involvement/availability **comparison is not approved or implemented**. Group progress also recognizes the four newly saved narrative fields, risk level and involvement even if the older summaries are empty.

Sources: `business.demand-context.js`, `business.routes.js`; current `profiles/profile.catalog.js`, `profile.validation.js`, demo catalogue migration; read-only legacy `backend/app/Services/Matching/BusinessProfessionalMatcher.php` and `MatchingCompletenessService.php`.

### Lifecycle integrity and mobile workflow recovery

Lifecycle preview/history/mutation handlers now use a synchronous ref lock plus request-generation guards for success, error and finalization. Same-Business uncertain mutations preserve the operation key/revision and expose **Retry same lifecycle action**. Switching Business resets private previews/history and operation identity. Successful transitions reset pagination/confirmation state. No new lifecycle transition, reviewer role or publication permission was added.

Pending/published direct edit routes show a locked-content state rather than a usable wizard. Details hide professional/funding Edit actions in these states; file metadata disables select/replace/remove while keeping authorized downloads available. The server remains authoritative against another tab or stale UI. The approved immutable submitted text projection, verified-email/five-field eligibility, content/lifecycle revision separation, withdrawal and explicit Admin integration blocker remain unchanged.

Sources: mobile `BusinessLifecycle.tsx`, `businesses.tsx`, `BusinessFilesPanel.tsx`; existing server `lifecycle/` services and real DB regression.

## Verification and performance evidence

Real MariaDB 10.4.32 runs use uniquely named isolated schemas, retained rather than dropped. Development migration uses the existing local Participant database under standing forward-only authorization. No destructive reset was used.

| Controlled scenario | Phase 04.10 pre-change baseline | Changed implementation |
|---|---|---|
| Same-owner summary while upload body deliberately unfinished | Did not finish before abort; 673.6ms observed including abort/revocation, status 409 | Finished while body still unfinished; final controlled run 33.5ms, status 200 |
| Readiness current, 3 warmups/25 serial | p50 13.9ms, p95 37.7ms | p50 10.2ms, p95 11.9ms |
| Lifecycle history, same sample design | p50 7.5ms, p95 21.2ms | p50 7.1ms, p95 8.2ms |
| Protected logo, 1,849 bytes/15 serial | p50 13.0ms, p95 33.6ms; no access event | p50 12.2ms, p95 17.2ms; transactional access event |
| 1,000 owned Businesses, summary/25 serial | p50 29.0ms, p95 38.0ms | p50 15.8ms, p95 19.4ms |
| 1,000 owned Businesses, list/25 serial | p50 19.0ms, p95 51.0ms | p50 20.2ms, p95 79.7ms |
| 20 concurrent summaries | 412.6ms total, zero errors | 366.8ms total, zero errors |

Baseline schema `vault_business_qa_87c724a7bcb4`; final controlled changed schema `vault_business_qa_9490d5de48f1`. Both use same host, endpoints, configured pool and synthetic data/sample sizes. Added security/race assertions expand the suite but do not change endpoint sample sizes. These are local samples, not production throughput/SLA certification. The causal result is completion before the upload body ends, not a guaranteed latency percentage. List tail latency increased in this sample; no list optimization claim is made. A concurrent Expo export caused a separate exploratory run's p95 to rise (summary 119ms); it is not substituted into the controlled comparison. Query-plan estimates varied across fresh schemas; no new index-performance claim is made.

Executed evidence to date:

- API `npm.cmd test`: **82 passed, zero failed, one default opt-in Signup/Profile/OTP integration skipped**. That unrelated opt-in suite is not claimed executed here.
- `RUN_BUSINESS_DB_TEST=true BUSINESS_QA_LOCAL_ROOT=true RUN_BUSINESS_BENCHMARK=true npm.cmd run test:business`: **3 tests passed, zero failures/skips** in the final run. Includes real HTTP/MariaDB journey, historical evidence unit test and demand semantic-boundary unit test.
- Real schema verification: all **26** migrations apply to a fresh isolated schema and rerun unchanged; older Business rows upgrade with saved values retained. Trigger-induced file metadata, lifecycle event and access-event failures roll back/withhold output. No previous migration SQL was edited.
- Dedicated assertions cover cross-owner/wrong-role/revoked sessions, exact historical revision, corrupt rubric provenance, null/zero demand semantics, immutable submission snapshots, email eligibility, stale revisions, concurrent submissions/answer changes, operation replay and withdrawal. New slow-body tests use observed active intake before concurrent revision change, session revocation, role switch, suspension and genuine Participant submission; all reject the completed upload without creating associations/files. Access history has real 20+1 cursor pagination without duplicates; audit insert failure returns 500 and commits no event/content response.
- Early development runs exposed an incorrect preflight query against a nonexistent `business_file_operations.id`; it was corrected to the real composite-key column. The streamed 401 test initially hit Undici's one-shot authentication retry failure; the test now uses native HTTP to assert the actual server status with the same bytes, authorization and persistence assertions. Neither server authorization nor test expectations was relaxed.
- Mobile regression **19 passed**; final TypeScript/lint, platform export and actual browser/screenshot evidence are recorded below. Intermediate checks caught and corrected a missing Notice tone, duplicate import/hook dependency and rendering a ref instead of retry state; failed intermediate checks are not counted as passes.
- The first new browser journey confirmed an application defect after successful submission: the mounted file panel retained draft-time mutation permissions even though the parent showed Pending review. The server stayed locked. The fix combines current Business status with server metadata, reloads file state on lifecycle change and guards finalization by focus generation; the browser assertion requiring disabled locked controls remains unchanged. Deterministic lifecycle/file conflicts are separated from uncertain response recovery.

## Capability coverage and unresolved decisions

All 88 IDs remain. B37 P→E; B22 M→P pending production policy. Core status **E26/P4/M0/I3/B7**, adjacent L12; **26/40=65% core**, **26/52=50% executable Business ecosystem parity**. Eight legacy UI promises remain outside the executable denominator but inside the roadmap; all 23 expanded families and five AI capabilities remain visible. There is no whole-product percentage claim or approved removal.

One consolidated owner-decision set remains; independent changes above did not depend on its resolution:

| Pending capability/policy | Preferred complete product solution | Practical alternative / consequences |
|---|---|---|
| G-09 / DEC-006 investment modes and proposals | Optional nonbinding accepted modes on Business; exact versioned negotiated binding terms inside Faiza's genuine Deal boundary, separately validated for each mode | Deal-only mode selection reduces early fields but requires explicit owner acceptance of replacing legacy Business requirement behavior; never infer terms from target funding |
| OD-05 private evidence collection, production storage and retention | Versioned many-file private collection with purpose-bound authorization, opaque storage keys, validated/scanned production intake, append-only release history, explicit retention/deletion/legal-hold policy and recovery. Require retention decision before production enablement | Keep two current fixed slots and local service until approved; leaves collection and production delivery partial. Public tags never grant access; no fixed retention duration is invented |
| DEC-042 AI business/readiness/matching/Deal insights | Server-only assistive provider with explicit approved source allowlist, immutable snapshot/hash/history, validated output, quotas/timeout, stale/unavailable states; deterministic scoring and authorization independent | Defer provider while retaining A01–A05 delivery destinations. Never fabricate analysis or equate a rule score with delivered AI capability |
| Profile/Business comparison semantics | Ratify explicit involvement vocabulary and distinct role-experience/commitment dimensions, retaining raw existing profile values. Approve a mapping only where product meaning is justified; missing remains unknown | Require candidate confirmation of new structured dimensions rather than an inferred migration. More onboarding, but no fabricated equivalence or skill-proficiency-to-years conversion |
| Genuine review and publication integration | Faiza canonical reviewer identity, immutable submitted snapshot hash/content revision, append-only authorized decisions, required rejection feedback, then separate Founder publication with current eligibility | Participant submissions remain genuinely pending/private. Approval, rejection and publish remain blocked; Alvi does not create substitute Admin endpoints or authorize a mock review |
| X01–X05 organization/round/revenue/team/planning promises | Ratify optional structured definitions and privacy per real workflow; distinguish legal entity from stage, revenue period from forecast, team membership from involvement, plans from contractual milestones | Preserve narratives/current traction now, keep exact gaps open. Do not insert unreviewed financial categories or call deferred UI promises complete |

## Phase 04.11 readiness and limits

Phase 04.11 can redesign against stronger saved-state, source-evidence, locked-state and uncertain-response contracts. It must still validate keyboard/large text/screen reader, focus/back behavior, physical iOS/Android file picking/viewing and device lifecycle recovery. Exports are not native installation or production acceptance. Genuine Admin, production file provider/scanning/retention and the decision rows above remain blockers to full-product release. The remaining final disk/quota transaction work, account-serialized reads, shared unbounded pool queue and dense older route/lifecycle formatting remain measured or identified engineering risks, not silently closed by this phase.

Phase 04.11 and Phase 05 have not been started.

## Files changed in this phase

- New database migration: `database/migrations/20261211130000_business_file_access_events.sql`.
- New API modules: `services/api/src/modules/businesses/business.operation.js`, `business.evidence.js`, `business.demand-context.js`, `readiness/evidence.js`.
- Existing API modules: `business.files.js`, `business.routes.js`, `readiness/repository.js`, `readiness/routes.js` in that module directory.
- API tests/configuration: `services/api/test/business.integration.test.js`, `migrations.test.js`; new `readiness.evidence.test.js`, `business.demand-context.test.js`; `services/api/package.json` adds the reproducible opt-in `test:business` command. No production dependency or lockfile change was introduced this phase.
- Mobile: `apps/mobile/src/app/businesses.tsx`, `readiness.tsx`; `src/services/businessFilesApi.ts`, `readinessApi.ts`; `src/workspace/BusinessFilesPanel.tsx`, `BusinessLifecycle.tsx`; new `BusinessFileHistory.tsx`; `apps/mobile/test/business-browser.cjs`.
- Documentation: this report, `docs/LEGACY_CAPABILITY_REGISTER.md`, `docs/API_Contract.md`, `docs/Database_Design.md`.
- Generated local application evidence: `apps/mobile/.expo/phase0410-export/` and `apps/mobile/.expo/phase0410-visual/`; test-created synthetic fixture/storage/profile directories under `.expo`. Existing unrelated dirty/untracked work was preserved; this list is phase-specific, not the entire worktree's Git status.

## Closing verification and actual application evidence

- Final `npm.cmd run typecheck` and `npm.cmd run lint`: **exit 0, zero errors/warnings**. Final mobile regression: **19 passed, zero failed/skipped**. Changed/new backend modules and the browser harness passed executed Node syntax checks.
- After the last progress correction, `npm.cmd run test:business` with real isolated MariaDB passed again: **3 tests, zero failures/skips**, schema `vault_business_qa_9348795ad0a7`. The benchmark-enabled/fresh-schema evidence remains the separately identified controlled run above. The API's final standard regression remained **82 passed, 1 unrelated default opt-in skip**.
- Final `npx.cmd expo export --platform all --output-dir .expo/phase0410-export`: **exit 0**, Web bundles plus Android/iOS Hermes bundles and metadata. Actual native bundles: `android/entry-26ccc06d153bbc46ca3e4c1ab9e74e48.hbc`, `ios/entry-4adefe375959c102cb80fc01ab7d8e8a.hbc` below `_expo/static/js/`. No EAS/native installation, physical-device run or live MySQL 8 server verification is claimed; real database verification used MariaDB 10.4.32.
- Real Chrome journey against that final export: **exit 0**. It selected/saved demand preferences and asserted API readback; resumed Factor 5, navigated through Factor 2 and completed mixed-score/weak-factor reassessment/history; displayed source answers and original scoring evidence; previewed/submitted; deliberately lost a committed submission response, retried with the **same actual non-empty operation key**, asserted only one persisted lifecycle event, verified pending file mutation controls disabled, downloaded synthetic owner PDF, asserted exactly one persisted access event, then inspected lifecycle history, withdrew and revisited list/Dashboard. No assertion or timeout was weakened.
- The browser uses synthetic accounts, an explicit local verified-email fixture and non-sensitive PDF QA gate. It does not claim real email delivery, malware scanning, genuine Admin approval or client receipt of the downloaded bytes.
- **63 actual screenshots**, 21 states at **360/390/430px**, with horizontal overflow assertions. The generated [screenshot manifest](../../apps/mobile/.expo/phase0410-visual/manifest.json) records each filename/width/byte size/SHA-256 plus exported metadata SHA-256. All 63 screenshot hashes and the export metadata hash were independently read back and verified. Scoring evidence, locked controls and access-history images were opened for visual inspection. Hashes tie evidence files to the local export; they do not certify untested devices or an immutable Git revision.
- `git diff --check`: **exit 0**, existing CRLF conversion warnings only. Capability row count independently checked: **88**. Branch confirmed `feature/alvi-profiles`; no staging or history mutation.

All following filenames are under `apps/mobile/.expo/phase0410-visual/`; corresponding `-360.png` and `-430.png` captures also exist:

| Journey/evidence | Actual 390px screenshot filenames |
|---|---|
| Structured demand/save | `structured-business-demand-390.png`, `structured-business-demand-options-390.png`, `business-demand-saved-390.png` |
| Incomplete/resume/mixed score | `readiness-incomplete-result-390.png`, `readiness-mixed-score-questionnaire-390.png`, `readiness-mixed-score-result-390.png` |
| Historical provenance | `readiness-history-390.png`, `readiness-historical-detail-390.png`, `readiness-factor-evidence-390.png`, `readiness-source-answers-390.png` |
| Eligibility/immutable preview | `publication-eligibility-missing-390.png`, `business-public-preview-390.png`, `submission-confirmation-390.png` |
| Failure recovery/pending lock | `submission-uncertain-recovery-390.png`, `submitted-business-status-390.png`, `locked-business-files-390.png` |
| Protected evidence activity | `private-file-access-history-390.png` |
| History/withdrawal/integration | `business-lifecycle-history-390.png`, `withdrawn-business-draft-390.png`, `my-businesses-390.png`, `founder-dashboard-390.png` |

The maximum independent Participant engineering changes described here are delivered and verified. Remaining P/B/L/I capability conditions and the consolidated policy table remain open; none is silently marked complete. Admin-dependent review/publication stays blocked. Phase 04.11 and Phase 05 have not begun.
