# Phase 05.1 — Advanced Discovery Implementation Report

**Status: Participant implementation ready for owner review, with explicit external and platform verification limits.** The authorized Business Discovery journeys, role-specific profile alignment, isolated migration upgrades, browser flows at all requested widths, Web/Android/iOS exports, and isolated performance measurements have now been executed. No physical device or assistive-technology screen reader was available, and genuine Admin publication remains Faiza-dependent. Phase 05.2 has not started.

## Executive summary

The Investor and Skilled Professional mobile journeys can discover published Businesses through authenticated server-side search, approved public teaser filters, deterministic sorting, bounded cursor pagination and a read-only detail view. Results are built from immutable `business-teaser-v1` snapshots and exclude records that fail current publication, review, revision, account, ownership or authorization checks. The mobile UI provides search, removable filter chips, an accessible filter sheet, sorting, load more, role-aware headings, zero-result/error/retry states and detail-to-list navigation that preserves filters. Discovery now clears its in-memory list when it loses focus and reloads the active role/profile and result set on focus; generation guards discard responses that arrive after blur, account/role navigation or a newer request.

Browser verification ran against the real local Express API and a disposable random MariaDB schema containing 1,050 synthetic eligible opportunities plus five excluded records. Investor and Skilled Professional flows passed at 360, 390 and 430 CSS pixels. The harness captured 72 actual screenshots across 24 scenarios. The isolated database was dropped by the harness after the run. Signup/authentication integration and Business/Discovery integration suites also passed in isolated schemas; no migration was run against the existing development database.

The profile alignment fields remain nullable and private. Existing proficiency, weekly hours, dates, free-text involvement, investor type and historical values are preserved. Investment-type mapping remains disabled under PENDING G-09 / DEC-006. No matching score, recommendation, bookmark, reverse discovery, AI call, Admin decision or publication bypass was added.

## Implemented scope and requirement status

| Area | Result | Evidence |
|---|---|---|
| Business list/detail (API-E-028/029; applicable DSC-001–011) | Implemented and verified through isolated MariaDB integration and actual browser journeys | `services/api/src/modules/discovery/businesses.js`; `services/api/test/discovery.integration.test.js`; screenshots below |
| Search, public facets, ordering and pagination | Server-side query over authorized published snapshots; keyword, industry, stage and location; recent/name order; bounded cursor pages; no 10-result marketplace cap | API tests and 1,050-record browser fixture |
| Lifecycle, role, owner and projection privacy | Verified with own, pending, rejected, approved-unpublished, unpublished and suspended-owner records; digest, revision and Stage 1 allowlist checks | Isolated Discovery integration test |
| Mobile Investor and Professional journey | Verified list, keyword search, filter sheet, multiple filters, sorting, pagination, detail, back state, empty state, network failure/retry and profile alignment | 72 screenshots and `screenshot-index.json` |
| Profile alignment | Implemented as optional nullable fields without rewriting old profile values | Migration, API validation/repository/service tests and isolated upgrade test |
| Admin moderation/publication | External dependency; Participant code remains fail closed and consumes only records meeting current approval/publication predicates | No Admin module modified; synthetic records confined to disposable QA schemas |
| Matching/scoring, recommendations, saved opportunities, reverse discovery, alerts and AI | Not part of 05.1 implementation; remain tracked for later work and applicable decisions | Discovery audit, gap analysis, Decision Register and roadmap |

## Data alignment decisions applied

- `professional_experience_level`: nullable `entry | experienced | expert`; distinct from proficiency and experience duration.
- `availability_commitment`: nullable `part_time | full_time | flexible`; distinct from weekly hours and available-from date. No hour thresholds or inferred commitment. Zero hours and unknown hours remain distinct.
- `involvement_preference`: nullable `passive | advisory | hands_on | flexible`; existing free-text involvement remains unchanged and owner-only. Null means unspecified.
- Existing `investor_type` (`large | small_micro`) is not mapped to private Business intent (`micro | large_standard`). No financial threshold, matching weight, public facet or inference is introduced while G-09 / DEC-006 is pending.
- Declared Professional experience records remain the only source for stated industry experience. Skills, preferred industries and job titles are not used to infer it.
- Total funding target, available Investor budget, individual minimum/maximum and partial participation remain separate values. No matching formula or weights were finalized.

The scoped approval for separate nullable profile fields is recorded in `docs/DECISIONS 2_REV6.md` and the relevant Phase 05 specification. Forward-only migrations are `database/migrations/20261213120000_business_discovery_indexes.sql` and `database/migrations/20261213121000_matching_profile_alignment.sql`.

## API, persistence and privacy

The mounted endpoints are:

- `GET /api/v1/discovery/businesses`
- `GET /api/v1/discovery/businesses/:businessId`

Both require an authenticated Investor or Skilled Professional role. The list query applies visibility predicates before user facets, count and pagination: current Business publication state, latest approved submission, aligned content revision, active Founder account and non-owner viewer. Search/filter fields are read from the submitted immutable snapshot, not mutable private draft data. Responses contain only the `business-teaser-v1` allowlist, projection version and Stage 1 disclosure marker. Responses are private and non-cacheable. Inaccessible details return the same 404 boundary. Invalid, repeated, unknown or stale/filter-mismatched cursor inputs fail with 400.

The API exposes only industry, stage and location facets that are part of the current teaser contract. Funding, risk, skills, availability, compensation, investment intent, readiness and verification facets remain absent. No score sort, popularity signal or confidential count is returned. List requests perform five database reads by the current call path: two for active-session context, one for held-role authorization, and separate result-page and authorized-count queries. There is no per-card query.

Admin-specific suspension and publication columns are not assumed to exist. Genuine Admin review, decision history, resubmission feedback and explicit Founder publication still require shared contract/schema coordination with Faiza. There is no synthetic or production approval route in the Participant module.

## Browser evidence and UI review

The browser harness exported and served the current Web app with the real local API. Its database fixture was generated inside a random isolated schema and dropped in cleanup. It covered both roles and these 24 scenarios at each viewport width:

1. Discovery list
2. Keyword search
3. Filter sheet
4. Multiple active filters
5. Sorting
6. Pagination/load more
7. Business detail
8. Back-navigation with filters preserved
9. Empty results
10. Network error
11. Retry
12. Role profile alignment fields

Each scenario has screenshots at 360, 390 and 430 pixels: **72 screenshots total**. The exact file index is `apps/mobile/.expo/phase051-visual/screenshot-index.json`; the directory is `apps/mobile/.expo/phase051-visual/`. The run manifest is `manifest.json`. Screenshots are captures of the running implementation, not mockups.

The visual review found a commercial card hierarchy with name, industry, stage, disclosure-safe description and location; usable query and filter actions; visible active-filter chips; and a read-only disclosure hierarchy on detail. Empty and retry states remain actionable. The automated width check detected no horizontal overflow in captured screens. No fabricated verification badges, funding amounts, popularity, scores, founding dates or team counts appear.

## Accessibility evidence and limits

The harness audited every captured scenario at all three widths (72 audit rows). It found **zero unnamed rendered controls**, **zero detected actionable targets smaller than 24 by 24 CSS pixels**, and **zero horizontal-overflow cases**. The Discovery retry is exposed as a labeled button within an alert region. Filter options expose checkbox roles and checked states; search and location fields have accessible labels.

This is an automated rendered-Web DOM heuristic, not a WCAG conformance audit. Keyboard-only traversal, contrast measurements, native VoiceOver/TalkBack, screen-reader announcements on physical devices and cognitive/usability testing remain unverified. The zero heuristic findings must not be read as full accessibility acceptance.

## Tests and exports actually run

| Command/activity | Result |
|---|---|
| `services/api`: `npm.cmd test` | 86 passed, 0 failed, 1 skipped (the optional local signup integration is separately run below) |
| API isolated Business/Discovery suite: `RUN_BUSINESS_DB_TEST=true`, `BUSINESS_QA_LOCAL_ROOT=true`, `RUN_DISCOVERY_DB_TEST=true`, `DISCOVERY_QA_LOCAL_ROOT=true`, `npm.cmd run test:business` | 11 passed, 0 failed, 0 skipped on MariaDB 10.4.32; both Business and Discovery isolated DB workflows executed |
| API isolated signup/profile/auth integration: `RUN_LOCAL_SIGNUP_INTEGRATION=true`, `SIGNUP_QA_ISOLATED=true`, `node --test test/signup.integration.test.js` | 1 passed, 0 failed, 0 skipped; temporary isolated schema dropped |
| API `npm.cmd run check:syntax` | Passed |
| Mobile `npm.cmd run lint` | Passed |
| Mobile `npm.cmd run typecheck` | Passed |
| Mobile `npm.cmd test` | 19 passed, 0 failed, 0 skipped |
| Browser harness: `BUSINESS_VISUAL_PHASE=051; node test/business-browser.cjs` | Passed for both roles; 24 scenarios, 72 screenshots, 360/390/430 widths; temporary visual QA schema dropped |
| Expo Web: `expo.cmd export --platform web --output-dir .expo/phase051-export` | Passed; 19 route bundles |
| Expo Android: `expo.cmd export --platform android --output-dir .expo/phase051-android-export` | Passed; 2.9 MB Hermes JS bundle |
| Expo iOS: `expo.cmd export --platform ios --output-dir .expo/phase051-ios-export` | Passed; 2.9 MB Hermes JS bundle |

The Android and iOS results are JavaScript export checks. They are not emulator or physical-device runs. No physical device was tested.

### Migration-upgrade coverage

The isolated Discovery integration started from the pre-alignment migration set, inserted historical Investor and Professional rows, applied the alignment migrations, and asserted that old free text, investor type, zero hours and available-from date remained intact while the new nullable fields remained null. It then applied the remaining migrations. The Business integration also ran the full migration set against a fresh isolated schema and reran it to verify migration-history idempotence. Unit checks cover immutable migration checksums/order. No migration was executed against `vault_ventures_mobile` or another existing development database during this verification.

The profile migration adds nullable columns only; it does not rewrite profile records or revisions. Existing inactive reference catalogue entries are not deleted by these migrations.

## Performance and SQL verification

Benchmark evidence is in `apps/mobile/.expo/phase051-visual/performance-and-query-plans.json`. Environment: local XAMPP MariaDB 10.4.32 over loopback, random disposable QA schema, 1,050 synthetic eligible published rows plus five excluded lifecycle/account fixtures. The harness measured API wall time including authentication and JSON response handling. For each search/filter size, it took 5 warmups and 35 measured serial samples; cursor pagination took 5 warmups and 30 measured serial samples. `ANALYZE TABLE` ran after each scale adjustment. The schema and rows were test-only.

| Eligible rows | Keyword search p50 / p95 | Multi-facet filter p50 / p95 | Cursor page p50 / p95 |
|---:|---:|---:|---:|
| 100 | 23.30 / 46.48 ms | 29.86 / 79.21 ms | 18.18 / 25.94 ms |
| 500 | 43.59 / 78.40 ms | 45.03 / 67.47 ms | 38.34 / 72.45 ms |
| 1,050 | 64.73 / 81.28 ms | 62.84 / 131.57 ms | 58.85 / 71.55 ms |

Node process RSS was 86 MB when the evidence object was created after the benchmark loops, and 70 MB after screenshot capture. These two point-in-time values are affected by garbage collection and the later browser/screenshot work; they are not per-request peak memory or database-server memory. Five database reads per list request are established by the route/auth call path. The SQL plans show indexed lookup for the latest submission relation and primary-key lookup of the selected submission. The `businesses` access used `uq_business_operation` for the owner-role join; `ix_business_discovery_status_update` was a possible key but was not selected in this fixture plan. MariaDB estimated 267 candidate Business rows per role. The page plan reports temporary/filesort work for the recent-order query; the count plan also joins candidate Business rows before filtering. Small owner/account tables were full-scanned in this fixture. Relevant indexes and full EXPLAIN rows are preserved in the JSON artifact.

The measurements show increasing median latency as the fixture grows; the highest measured p95 was 131.57 ms for multi-facet filtering at 1,050 rows. Tail latency varied between runs. This warrants follow-up query profiling and realistic data-distribution benchmarks before production use. The 1,050-row local fixture does not establish production scalability. No speculative index was added based solely on this small EXPLAIN. Query result count is authorization-filtered before pagination; no full candidate dataset is loaded into application memory.

## Defects found and corrections

- Browser acceptance uncovered three defects in the newly extended QA harness, not the application: the EXPLAIN string contained a duplicate `FROM`, checkbox filter targets were omitted from the click selector, and the pagination selector assumed native button markup. These were corrected; the full browser run then passed.
- The workflow test initially expected the filter sheet to remain open after returning from detail. It was corrected to verify the preserved filter chips on the list, matching the actual interaction contract.
- Profile-role verification initially skipped opening the role manager and used a non-rendered accessibility label as a visible text selector. It now opens the role manager and selects the actual `Switch` action; both roles completed all workflows.
- The Discovery retry control now declares button semantics, an accessible name and alert context. Mobile lint, typecheck, regression, Web export and the subsequent browser run passed after this change.
- Targeted stale-response review confirmed that a still-mounted Discovery route did not refresh after active-role navigation because it depended only on account and fetch-function identity. The screen now clears cached results on focus, reloads the current profile and listing, and ignores late responses from an earlier focus generation. The browser harness delayed an Investor list response, switched to Professional, and asserted that no old Investor cards remained visible while the newly authorized request was pending; the assertion and both complete role journeys passed.
- No confirmed Participant backend visibility, snapshot-integrity, cursor, authorization, or historical-data defect was found in these runs. Existing automated tests also cover session revocation/suspension, active-role resolution, stale role editor writes and logout-delayed reads. Those checks do not replace a native-device race or security assessment.

## Legacy capability preservation and roadmap

All **88 legacy capability IDs and their obligation entries** remain present in `docs/LEGACY_CAPABILITY_REGISTER.md`; no ID was removed. Phase 05.1 delivers the authorized published-Business search/detail subset. Legacy fixed top-10 behavior is not reproduced. Legacy capability obligations for scoring, ranking, explainability, cross-counterparty discovery, bookmarks, Investor reverse discovery, alerts, global search and AI remain tracked for later milestones or approval gates. External AI obligations A01–A03 remain recorded and unenabled. No legacy directory was modified.

Still disabled or deferred: global cross-entity search; saved-search notifications; genuine bookmarks and opt-in reverse discovery until their Phase 05.3 contract; all Phase 05.2 scores/recommendations; Phase 06 connection/NDA actions; and external AI-provider access. Investment-type mapping and protected facets remain blocked by the pending Decision Register item.

## Remaining limitations and owner acceptance items

1. **Faiza/Admin dependency:** coordinate the shared publication/moderation schema, lifecycle contract, reviewer feedback, history, resubmission and publication eligibility with Faiza. Until integration exists, real Admin-approved listings cannot be produced by this Participant branch; do not bypass the review boundary.
2. **Native/device and accessibility:** Android/iOS exports pass, but no native runtime, emulator or physical device was tested. Full screen-reader and manual accessibility verification remain open.
3. **Production-scale performance:** local MariaDB query plans show filesort and do not select the new discovery composite index for the measured shape. Profile with representative data and revisit indexing/query shape before a production scale claim.
4. **Privacy contract:** `business-teaser-v1` remains the Stage 1 allowlist. Any new disclosure field, protected facet, count or ranking inference needs explicit review.
5. **Pending product decisions:** G-09 / DEC-006 remains pending. Matching formulas/weights and the appropriate later-phase decisions remain outside this milestone.

## Quality ratings

Ratings describe evidence available for this milestone and its bounded prototype environment; they are not release certifications.

| Category | Rating | Evidence and remaining improvement |
|---|---:|---|
| Functionality | 8/10 | Both authorized roles completed search-to-detail, filters, pagination, back state and recovery. Real Admin moderation and cross-role recommendations remain external/later-phase work. |
| UI/UX | 8/10 | 72 actual screenshots show coherent commercial hierarchy and responsive layouts without horizontal overflow. Human usability research and native interaction review remain. |
| Backend architecture | 7/10 | Express contracts, role gate, immutable projection and bounded cursor flow are integrated and tested. Pagination still runs a separate count query; latest-submission join and full authorization need representative-volume profiling. |
| Database design | 7/10 | Nullable forward-only alignment migrations preserve historical values; fresh and upgrade paths pass. Discovery status index is not selected by the measured plan, and Admin moderation columns are intentionally absent. |
| Code quality and maintainability | 7/10 | TypeScript, lint, API syntax, contract and regression suites pass. The browser QA harness is substantial and should eventually be split into reusable fixture/setup helpers; no broad refactor was made in this closure. |
| Security and privacy | 8/10 | Authenticated role boundary, owner exclusion, lifecycle/revision checks, digest verification and teaser projection passed isolated tests. No production Admin integration or external security penetration assessment was available. |
| Performance | 6/10 | Measured p50/p95 through 1,050 eligible rows are recorded; latency increases and EXPLAIN shows filesort while the status index is unused. Larger realistic data, query optimization and concurrency tests are needed. |
| Testing and verification | 8/10 | API 86 pass, isolated Business/Discovery 11 pass, signup/auth integration 1 pass, mobile 19 pass, browser 24 scenarios/72 captures, and three platform exports. Physical/native and production integration verification remain. |
| Accessibility | 6/10 | Automated DOM audit found no unnamed controls, sub-24px targets or horizontal overflow across 72 screen/width pairs. Screen readers, keyboard-only use, contrast and native accessibility remain unverified. |
| Improvement over legacy | 8/10 | Server-side search is not capped at the legacy top-10; filters/pagination use authorized immutable disclosures with explicit missingness and modern mobile states. Direct side-by-side runtime benchmarking against the read-only legacy app was not performed. |

## Git and worktree state

The current branch is `feature/alvi-profiles`. No stage, commit, push, merge, branch rewrite or reset was performed. The Phase 05.1 implementation and this report remain local working-tree changes. Existing `Mobile_Development_Plan.zip`, `apps/mobile/dev-previews/` and prior Phase 05 audit/gap reports were preserved. Generated export and screenshot artifacts live under the mobile `.expo` output directory and are ignored build/QA outputs.

Current tracked modified files:

- `apps/mobile/src/app/_layout.tsx`
- `apps/mobile/src/app/edit-profile.tsx`
- `apps/mobile/src/services/profileApi.ts`
- `apps/mobile/src/workspace/PrimaryNavigation.tsx`
- `apps/mobile/test/business-browser.cjs`
- `apps/mobile/test/foundation-session.test.cjs`
- `database/migrations/README.md`
- `docs/API_Contract.md`
- `docs/DECISIONS 2_REV6.md`
- `docs/Database_Design.md`
- `docs/Testing_Specification.md`
- `docs/Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md`
- `docs/phases/PHASE_05_DISCOVERY_AI_MATCHING.md`
- `services/api/package.json`
- `services/api/src/app.js`
- `services/api/src/modules/profiles/profile.repository.mysql.js`
- `services/api/src/modules/profiles/profile.service.js`
- `services/api/src/modules/profiles/profile.validation.js`
- `services/api/test/migrations.test.js`
- `services/api/test/profile.service.test.js`
- `services/api/test/signup.integration.test.js`

Current untracked Phase 05.1 implementation/documentation files:

- `apps/mobile/src/app/discovery.tsx`
- `apps/mobile/src/app/discovery/[businessId].tsx`
- `apps/mobile/src/services/discoveryApi.ts`
- `database/migrations/20261213120000_business_discovery_indexes.sql`
- `database/migrations/20261213121000_matching_profile_alignment.sql`
- `docs/phases/PHASE_05_1_ADVANCED_DISCOVERY_IMPLEMENTATION_REPORT.md`
- `docs/phases/PHASE_05_GAP_ANALYSIS_AND_PROPOSED_SCOPE.md`
- `docs/phases/PHASE_05_LEGACY_DISCOVERY_MATCHING_AUDIT.md`
- `services/api/src/modules/discovery/businesses.js`
- `services/api/test/discovery.businesses.test.js`
- `services/api/test/discovery.integration.test.js`

The unrelated ZIP archive and five `apps/mobile/dev-previews/` files remain local and unmodified.

## Acceptance recommendation

**Recommend owner acceptance of the Participant-owned Phase 05.1 implementation with the limitations above recorded as explicit external/platform gates.** The independently executable 05.1 work is implemented and verified; no current Participant defect remains confirmed by the executed suites. Real Admin-approved publication, native/device testing, full accessibility verification and representative production-scale performance are not claimed complete. If owner acceptance requires a real Admin-produced listing or native/screen-reader evidence, keep Phase 05.1 unaccepted until those external activities are available. Phase 05.2 remains stopped pending separate owner approval.
