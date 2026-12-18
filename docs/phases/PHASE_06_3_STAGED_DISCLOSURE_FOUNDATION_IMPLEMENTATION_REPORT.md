# Phase 06.3 — Staged Disclosure Foundation Implementation Report

**Status:** Implemented for scoped owner review; production activation and device acceptance remain gated.  
**Scope:** Stage 1 preservation and Stage 2 disclosure only. Stage 3, Stage 4, NDA and document delivery were not implemented.  
**Requirement families:** FEAT-016; DIS-001..DIS-016; BE-DIS-001..BE-DIS-012; ROL-004/005 where relevant. Confirmed from the current Phase 06 prompt/catalogue; no unrelated Decision Register item is marked resolved.

## 1. Summary and recorded owner decisions

This implementation preserves `business-teaser-v1` and adds explicit per-Connection Stage 2 authorization, immutable role-specific submission projections, request/grant/decline/revoke/re-grant history, dynamic access checks, and mobile entry points. Owner decisions D1–D12 from the Phase 06.3 assignment are recorded in the Decision Register and scoped contracts: unchanged teaser; active Business-specific Connection plus owning Founder approval; pending-only request; Founder decline/revoke; closure denies further access; no viewer re-request after decline/revoke but Founder may explicitly re-grant; exact role projections; readiness always private; immutable provenance; Tier 0 permitted for Stage 2. DEC-016, DEC-017, DEC-031, G-08/DEC-043 and later-stage policy are not resolved.

## 2. Implemented behavior and lifecycle

| Current state | Actor/action | Next state | Protected fields returned? |
|---|---|---|---|
| none | eligible viewer requests | pending | No |
| none/pending/declined/revoked/granted | owning Founder grants current preview | granted | Yes, only exact viewer role and current bound snapshot |
| pending | owning Founder declines | declined | No |
| granted | owning Founder revokes | revoked | No |
| declined/revoked | viewer requests again | rejected (409) | No |
| declined/revoked/granted | owning Founder re-grants | granted, new immutable event | Yes after current checks |
| any state | Connection closes | connection_closed | No; history retained |

Founder workflow: select owned Business → Connections → review pending Stage 2 request → inspect exact role preview → grant/decline; granted access can be revoked. Investor/Professional workflow: open Business detail or Connection → request Stage 2 → see pending/locked state until Founder grants. Founder request inbox is shown in the Business-scoped Connections tab. Every view is fetched from authenticated APIs; focus refresh clears protected state and stale responses are discarded. Stage 3/4 show locked prerequisite explanations.

## 3. Field allowlists, provenance and privacy

**Stage 1 (`business-teaser-v1`, unchanged):** `id`, `businessName`, `description`, `industry`, `industryLabel`, `businessStage`, `stageLabel`, `location`, `businessModelSummary`, `marketCompetitionSummary`, `tractionValidationSummary`. Existing Phase 05 source contract remains authoritative.

**Stage 2 common:**

| Field | Current source and immutable capture | Evidence classification |
|---|---|---|
| `problemStatement` | `businesses.problem_statement`, captured at Business submission | Implemented; synthetic API path tested |
| `proposedSolution` | `businesses.proposed_solution`, submission snapshot | Implemented; synthetic API path tested |
| `targetCustomer` | `businesses.target_customer`, submission snapshot | Implemented; synthetic API path tested |
| `revenueMethod` | `businesses.revenue_method`, submission snapshot | Implemented; synthetic API path tested |
| extended market/competition and traction/customer validation | No distinct safe approved detail source beyond teaser summaries identified | Unavailable; teaser summaries remain only |

**Investor-only Stage 2:** `fundingTargetBdt` (`businesses.funding_target_bdt`, Business-wide target, never an individual commitment); `fundingPurpose`; `acceptedInvestmentTypes` (existing investment mode relation/catalogue); `riskLevel`; `expectedInvolvement`. Captured at submission and only emitted to the exact Investor account-role.

**Professional-only Stage 2:** `requiredSkills` (active catalogue-backed `business_required_skills` only); `requiredExperienceLevel`; `requiredAvailability`; `compensationPreference`; `teamCapabilitySummary`. Captured at submission and only emitted to the exact Professional account-role. Raw `professionalRequirementsNote` is not exposed.

The common and audience payloads are digest-verified (`business-stage2-v1`). Snapshot provenance binds Business/submission/content revision; authorization additionally binds exact Founder/viewer account-role, lifecycle revision, publication event and audience digest. Re-publication/content revision change makes old authorization ineffective. No arbitrary live Business object serialization is used.

Always private/excluded: readiness score/factors/weak areas/recommendations and internal AI advice; contacts; identity documents; credentials; Admin notes; matching inputs; proposed micro/large investment terms; individual investment commitments; raw Founder notes; private staff data; paths/keys; document identifiers/content; unapproved draft values. These are either explicitly omitted in projection code or have no route to its typed allowlists. Negative API assertions cover readiness, Investor-vs-Professional fields and raw note exclusion.

Requested fields not implemented: additional extended market/traction detail has no separate approved immutable source; no synthetic values were manufactured. Stage 3/4 fields, NDA content and documents are deferred. Stage 2 projection is captured from current Business sources at submission but production release remains blocked by unavailable genuine Admin/publication integration.

## 4. API, database and security architecture

Participant APIs: `GET /api/v1/connections/:connectionId/disclosure`; `POST .../disclosure/request|grant|decline|revoke`; owner-only `GET /api/v1/businesses/:businessId/disclosure-requests?state=pending|all&limit=1..20&cursor=...`. Grant/decline/revoke use expected revision; grant also uses preview version and digest. Responses distinguish effective stage, connection state, authorization state, request state, action permissions, locked-stage reasons and event history. Stage cannot be selected by a client parameter. Reads are private/no-store and perform no mutation.

Migration `20261216170000_participant_stage2_disclosure.sql` adds immutable submission projections, per-Connection authorization and append-only events; binds FKs/unique constraints and indexes; guards update/delete; preserves prior records without fabricated backfill. Mutation paths lock rows and write state/event atomically. Connection closure updates disclosure authorization and appends provenance in its existing transaction. A failed transaction rolls back all related writes. All protected reads recompute eligibility/current publication and effective stage. Closed connections cannot restore disclosure.

Role identity is `account_role`, not account alone: a dual-role account receives only the exact role-scoped Connection projection. Founder preview is not returned to the viewer; requests never return Stage 2 fields. Queries are bounded and request inbox is limit/cursor paginated; disclosure history is capped at 50. Dashboard counts were not fabricated.

## 5. Changed file inventory

Phase 06.3 additions/updates (amongst preserved earlier uncommitted Phase 06 files):

- `database/migrations/20261216170000_participant_stage2_disclosure.sql`
- `services/api/src/modules/disclosures/{projection.js,repository.js,routes.js}`
- `services/api/src/modules/businesses/lifecycle/service.js`
- `services/api/src/modules/discovery/businesses.js`
- `services/api/src/modules/relationships/applications.js`
- `services/api/src/app.js`
- `services/api/test/relationships.integration.test.js`
- `apps/mobile/src/services/{relationshipApi.ts,discoveryApi.ts}`
- `apps/mobile/src/app/discovery/[businessId].tsx`
- `apps/mobile/src/app/relationships/index.tsx`
- `apps/mobile/src/app/relationships/connections/[connectionId].tsx`
- `docs/DECISIONS 2_REV6.md`, `docs/phases/PHASE_06_CONNECTION_DISCLOSURE.md`, `docs/API_Contract.md`, `docs/Database_Design.md`, `docs/Backend_Functional_Specification.md`, `docs/Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md`, `docs/MOBILE_DEVELOPMENT_ROADMAP.md`
- This report.

The working tree already contained uncommitted Phase 06.1/06.2 and other project files; they were preserved and not restaged or overwritten intentionally.

## 6. Verification evidence and limitations

| Check | Result |
|---|---|
| Mobile TypeScript `npm.cmd run typecheck` | Passed (exit 0) |
| Targeted mobile ESLint command | Passed (exit 0); command used package lint script with changed routes/services appended |
| Synthetic MariaDB/API focused test | Passed 1/1 using the harness's explicit local-root mode: `$env:RUN_RELATIONSHIP_DB_TEST='true'; $env:PARTICIPANT_RELATIONSHIP_QA_LOCAL_ROOT='true'; node --test --test-force-exit --test-reporter=spec test/relationships.integration.test.js`. It exercises Stage 1 parameter denial, pending request, Founder preview/grant, role-private projection, decline/re-request denial, revocation/re-grant, closure, event history and races. |
| MariaDB fresh and upgrade schema | Fresh synthetic MariaDB 10.4.32 schema and upgrade path both passed; upgrade applied Phase 06.3 after existing Phase 06.1/06.2 records and asserted no fabricated grant or disclosure snapshot. Harness cleanup completed. A separate read-only information_schema check found no leftover QA schemas. No `vault_ventures_mobile` migration was run. |
| API syntax checks for changed backend modules | Passed `node --check` for changed disclosure, lifecycle, discovery, relationship, app and integration-test modules. |
| Diff hygiene | `git -c safe.directory=G:/Vault_Ventures_APP diff --check` passed. |
| Expo device/native build, accessibility, runtime, load/performance, release | Not run (resource constraints and no device acceptance). |
| Existing application DB health/privileges/system tables | Not checked for this implementation assignment; no credentials or live data used. |
| Git | HEAD remained `44cf9fd75d190d504c1881d86d08225d7d342a38`; no stage/commit/push/branch operation. Initial status used scoped `git -c safe.directory` because repository ownership safeguard rejected normal Git reads. |

The test harness targets fresh and upgrade-path schemas with randomized synthetic names and does not target the existing development schema. The first run using the application DB user was denied CREATE DATABASE; the harness's explicit local-root mode then passed and cleaned its synthetic schemas. This is not a live database migration or deployment check.

Production grant/request writes deliberately fail closed until genuine Admin approval/publication integration is available. The owner must review screens on a physical device and confirm accessibility and actual production gating before broader activation. No Phase 04 upload/version/audit implementation was duplicated and no protected-document delivery was added.

## 7. Evidence-based quality ratings

Ratings below are provisional source/test evidence ratings, not production certification:

| Category | Rating | Evidence boundary |
|---|---:|---|
| Feature completeness | 7/10 | Approved Stage 1/2 scope; some approved maximum fields unavailable |
| Functionality | 7/10 | Typecheck/lint and focused synthetic API/migration suite passed |
| Mobile UI/UX | 6/10 | Functional screens/inbox; physical-device and accessibility unverified |
| Backend architecture | 8/10 | Separate service/repository, transaction/read snapshot and typed projections; production Admin integration gated |
| Database design | 8/10 | Immutable provenance, constraints/triggers and fresh/upgrade migration checks passed synthetically |
| Security | 7/10 | Fail closed, dynamic checks, no-store, typed allowlists; integration/runtime penetration checks absent |
| Privacy | 8/10 | Role split, readiness omission, immutable audience projection; production gate remains |
| Authorization correctness | 7/10 | Role-bound and multi-role projection checks passed in synthetic suite |
| Concurrency/data integrity | 7/10 | Locking, revision guards and concurrent lifecycle checks passed synthetically |
| Performance | Unverified | No runtime/load measurements |
| Code quality | 7/10 | Modular service; focused lint/typecheck passed |
| Testing | 7/10 provisional | Focused synthetic test, typecheck, lint and syntax passed; no physical device evidence |
| Improvement over legacy | 8/10 provisional | Addresses the supplied static audit findings; legacy source was not independently re-audited |
| Overall implementation | 7/10 provisional | Conditional owner review; production and test evidence gate remains |

## 8. Readiness verdict

**Ready for owner review, not complete acceptance or production readiness.** Mobile typecheck/lint, backend syntax, diff hygiene and focused synthetic MariaDB/API fresh/upgrade checks passed. The synthetic test covered Stage 1 parameter denial, request/grant/decline/revoke/re-grant, Investor/Professional role isolation, closure, immutable history, concurrency, and no fabricated upgrade disclosure records. The development schema was not migrated or modified. Stage 3/4 remain locked and production request/grant access remains fail closed pending genuine Admin/publication integration. Physical-device/accessibility review is outstanding. Stop here and await explicit owner acceptance before Phase 06.4.
