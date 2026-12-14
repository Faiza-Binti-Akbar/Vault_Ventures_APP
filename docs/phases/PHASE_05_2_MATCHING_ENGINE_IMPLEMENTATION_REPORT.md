# Phase 05.2 — Matching Engine Implementation Report

**Status: projection-backed Investor and Professional matching works end to end in an isolated synthetic integration environment. Production recommendations remain fail-closed pending genuine Admin publication/revocation integration.** Phase 05.2 is submitted for owner review, not represented as production-ready.

## Executive summary

Implemented the approved versioned Investor and Professional scoring engine and connected it to an isolated projection-backed candidate pipeline, consent endpoints, global deterministic ranking, scope-bound cursors, and mobile recommendation/detail screens. The new forward-only migration separates submission-time private matching inputs from immutable projections created only after an approved submission and verified explicit Founder publication event. The integration test creates synthetic publication events and projections through the same validator used by the service; it does not alter the development database.

The authenticated matching API is enabled only for a strictly identified isolated test schema. Every non-test environment, including production, remains locked with no candidates, counts or scores. This keeps the pipeline testable without treating synthetic records as Admin decisions or authorizing a publication bypass. Founder counterparty discovery remains gated for Phase 05.3. No AI provider is called and no matching score is persisted.

## Approved policy

DEC-015 records the owner's approved weights and mathematical clarification.

| Investor factor | Weight | Professional factor | Weight |
|---|---:|---|---:|
| Industry | 30% | Required skills | 40% |
| Individual funding feasibility | 20% | Declared industry experience | 15% |
| Business stage | 15% | Professional experience level | 15% |
| Risk | 15% | Availability | 15% |
| Location | 10% | Location | 10% |
| Involvement | 10% | Compensation model | 5% |

For each factor, the engine computes weighted evidence `E = Σ(wᵢ × eᵢ)`, weighted contribution `C = Σ(wᵢ × eᵢ × sᵢ)`, and total weight `W = Σwᵢ`. Compatibility is `100 × C/E` (null when `E=0`); completeness is `100 × E/W`; ranking value is `100 × C/W`. Thus ranking value equals compatibility × completeness / 100. Internal values are unrounded. Overall score and grade require at least 70% evidence and 100% primary-factor coverage (Investor industry; Professional skills). Candidates failing either gate remain unranked. Grades use unrounded compatibility: Strong ≥80, Good ≥65, Partial ≥50, otherwise Low.

Unknown factors add no evidence or positive contribution. Non-applicability cannot be selected by input. Professional skill coverage uses resolved active catalogue requirements divided by the full declared requirement count; compatibility uses matched / resolved requirements. Unlisted or inactive requirements stay in the denominator. Missing candidate skill declaration is unknown; an authoritative empty declaration is a confirmed mismatch. The Investor funding feasibility factor stays unknown because no approved individual contribution contract exists; total Business funding need is not treated as an individual cheque size. Flexible commitment/involvement is treated as compatible with the compared declared value; location is exact normalized text equality; risk is compatible when Business risk does not exceed Investor tolerance; experience is compatible when declared Professional level meets or exceeds the declared requirement; compensation supports exact match and half compatibility for hybrid versus salary/equity. Missing inputs remain unknown.

Ranking puts eligible candidates first by ranking value, completeness, compatibility, then stable public identifier. Insufficient-evidence candidates remain in a separate stable-identifier ordered unranked group and are not represented as scored recommendations. Scores carry formula version and input snapshot identity. No result persistence is implemented.

## Implementation and requirement traceability

| Area | Implementation | State |
|---|---|---|
| Investor/Professional factor evaluation | `services/api/src/modules/matching/engine.js` | Implemented; synthetic unit coverage |
| Weighted evidence and score identities | Unrounded W/E/C calculation, null compatibility at zero evidence | Implemented and focused-tested |
| Skill partial knowledge | Full denominator retained; unresolved requirements receive zero evidence | Implemented and tested with approved 5/4/3 example |
| Primary evidence and completeness | 100% primary factor plus 70% weighted evidence gate | Implemented and tested |
| Partial funding semantics | Always unknown in v1 until individual contribution input contract exists | Implemented and tested |
| Candidate ordering | Stable deterministic ranking; unranked separated | Implemented and focused-tested |
| Submission inputs and immutable projection | `business_submission_matching_inputs` captures private score inputs at submission; `business_matching_projections` materializes only after matching approved submission, current content/lifecycle revisions and owner-authored `publish` event are verified | Implemented; isolated integration verifies projection digest and rejects stale/ineligible records |
| Consent and privacy foundation | Append-only, versioned role/purpose consent; per-Business Founder opt-in; required disclosure; withdrawal and revision-bound invalidation; `no-store`, bounded read/write rates, closed query allowlist, no counts or raw values | Implemented in Participant module; production remains gated pending shared Admin contract and distributed rate limiting |
| Candidate pipeline | Published teaser plus immutable projection, active owner, latest approved submission, explicit publication event and current consent are checked before scoring; maximum bounded scope fails closed; globally sorts before cursor pagination | Implemented and verified with 29 isolated synthetic records |
| API authorization boundary | Authenticated `/api/v1/matches` and `/api/v1/matches/:matchId`; Founder route verifies ownership then returns Phase 05.3 lock; test fixture gate cannot activate outside the exact QA schema pattern | Implemented; live isolated HTTP integration passed |
| Safe explanations | Score/completeness/grade only when rankable; broad factor state and evidence labels; no raw values, per-factor weights/contributions, provenance or counts; insufficient evidence has no overall score | Implemented and integration-tested |
| Mobile journey | Investor/Professional Matches destination, purpose consent, result cards, pagination, browse links, loading/error/empty/locked/detail and insufficient-evidence states; stale responses are discarded after focus/account changes | Implemented and typechecked; browser-rendered visual verification remains blocked by Expo Web export stall |
| Projection/disclosure contract | Proposal plus DEC-015 and API/database specification addenda define fields, purposes, consent, revision binding, revocation and inference limits | Conditional architecture approval recorded; production disclosure activation remains gated on real Admin integration and unresolved audit-retention policy |
| External AI | No provider call; deterministic rule explanations only | Explicitly not used |

### API behavior

- `GET /api/v1/matches`: Investor and Professional results come from the authorized published teaser and matching projection; candidate eligibility is applied before ranking/pagination. Only `limit` (1–20) and a signed opaque cursor are accepted. Candidate scope over the configured safety bound fails closed instead of truncating.
- `GET /api/v1/matches/:matchId`: rechecks current consent, role, account and candidate scope, then returns the same safe projection as list results; unauthorized/unavailable identifiers return generic not-found.
- Profile inputs are read from the active role profile. Business scoring inputs come only from the immutable submission-matching snapshot bound to the exact current published revision; mutable private drafts are not consulted.
- `GET/PUT/DELETE /api/v1/matches/consents`: reads the current disclosure and appends grant/revoke events. Founder consent is scoped to one owned, currently eligible Business and one purpose. Investor and Professional consent is scoped to the active role and matching purpose.
- Founder candidate discovery remains explicitly locked. All non-test environments remain locked until Admin publication/moderation/revocation integration is available.

## Privacy proposal and dependencies

The approved Participant foundation treats consent as a revocable purpose grant, not permission to make a Business public. Consent text explicitly warns that compatibility, ranking and broad explanations can reveal aspects of submitted preferences. API parameters do not accept factor filters, score thresholds, arbitrary sort orders or count requests; page size and candidate scope are bounded; cursors bind account, active role, profile digest, consent epoch and candidate/projection set. Results return no raw private values or factor contributions. Revocation and revision changes invalidate cursors and candidate eligibility on the next request. The current in-process rate limiter is not a distributed production control.

Faiza's genuine Admin approval/rejection and publication lifecycle integration remains external. No Admin/Deal Manager source was changed. The current Participant lifecycle still protects publication and does not expose a new publication route. Production matching consequently stays locked. Founder counterparty discoverability remains a Phase 05.3 dependency. G-09 / DEC-006 investment-type mapping stays disabled. Audit retention/purge policy remains unresolved; this work does not add deletion or retention automation.

## Defect found and resolved

The first focused edge-case review found that zero Professional availability was scored as a mismatch even if the Business had declared no availability requirement. Updated the engine to keep that factor unknown unless the Business requirement is known. Added regression coverage. The first end-to-end migration run exposed collation incompatibility between legacy lifecycle event identifiers and the new projection table; explicit compatible collation is now used on event-to-projection joins. The first matching screen lint run also found two React Compiler dependency-preservation errors; dependencies were corrected and the focused lint rerun passed.

## Verification actually executed

| Command | Result |
|---|---|
| `RUN_MATCHING_DB_TEST=true; MATCHING_QA_LOCAL_ROOT=true; node --test test/matching.integration.test.js` (from `services/api`) | Passed: 1 isolated MariaDB 10.4.32 HTTP integration test, 29 deterministic synthetic records, 0 failed. Random `vault_matching_qa_<12 hex>` schema; existing-schema upgrade preserved a private draft and created no projection. Verified both roles, exact score/completeness, partial/insufficient evidence, consent grant/withdrawal, revision/lifecycle exclusion, ranking, cursor tamper/staleness, safe detail, production hard lock and immutable triggers. Test dropped its isolated schema. |
| `npm.cmd test` (from `services/api`) | Passed: 97 tests, 95 passed, 2 gated integration tests skipped, 0 failed. Includes matching formula/routes/migration and existing Participant regression. |
| `npm.cmd run test:business` (from `services/api`) | Passed: 12 tests, 9 passed, 3 isolated DB gates skipped, 0 failed. |
| `npm.cmd test` (from `apps/mobile`) | Passed: 22 tests, 0 failed, including bounded matching API, consent version/purpose and detail authorization handling. |
| `npm.cmd run typecheck` (from `apps/mobile`) | Passed: `tsc --noEmit`, exit 0. |
| `node node_modules/eslint/bin/eslint.js src/app/matches.tsx 'src/app/matches/[matchId].tsx'` (from `apps/mobile`) | Passed: focused lint on both modified matching screens, exit 0. Full-package lint was started but stopped when it remained silent for an extended period; its initial run found two issues which were fixed before the focused pass. |
| `npm.cmd run db:check` (from `services/api`) | Passed read-only connectivity check (`SELECT 1`) against configured local MariaDB. No existing development schema was migrated or reset. |
| `npx.cmd expo export --platform web --no-minify` (from `apps/mobile`) | Attempted once with bounded runtime. Expo loaded environment and Router, then stalled at `Starting Metro Bundler` without output; stopped after the bounded wait. No successful export or browser screenshot was produced. |

Not completed: actual matching browser screenshots at 390px, Android/iOS exports, physical devices, screen-reader testing, exhaustive accessibility, production Admin integration and performance benchmarking. The database/API integration exercises the real API against a random isolated MariaDB schema, but browser-rendered interaction and visual quality are unverified. No development database migration or reset occurred.

**Browser evidence:** no matching screenshots were captured. The intended evidence directory `apps/mobile/dev-previews/phase052-matching/` and screenshot index do not exist; no screenshot filenames are claimed. The Web export and development server both stalled before a browser bundle became available. Browser and visual acceptance must remain outstanding.

### Final browser verification addendum — 2026-12-14

**Cause investigation:** no running Node/Expo/Metro process or listener on ports 8081/8082/19000/19006 was present before retry. No project `metro.config.*` override exists; `.expo/cache` was absent and `node_modules/.cache` contained only ESLint data. Expo package is 58.0.26 on Node 24.14.1. Expo CLI resolved its config and Metro config (reported 58.0.23), loaded the Router root and resolver, then stopped producing progress after `Starting Metro Bundler`. File-map cache hydration completed in 224 ms. No exception or OOM was reported; the Node process remained around 116–119 MB while CPU time rose modestly. WMI process-command-line inspection was denied by the host, so worker-level diagnosis was unavailable. No dependency/config change or cache deletion was made.

**Bounded alternatives:** one Web export retry and one Expo Web development-server attempt both stalled before a listener or browser bundle became available. The development server is not a successful Web export. Since no usable app server was available, no browser session, backend-driven UI interaction or screenshot was produced. Exact screenshot files: none. The blocker persists after focused diagnostics and the bounded retry; further build loops are not justified here.

## Quality ratings

Ratings describe this milestone's evidence and current state, not production recommendation accuracy.

| Category | Rating | Evidence, weakness and next improvement |
|---|---:|---|
| Matching algorithm quality | 8/10 | DEC-015 formulas, approved weights, explicit unknowns, partial skill denominator and funding unknown are implemented; categorical factors remain simplified and no outcomes establish real-world quality. |
| Scoring correctness | 8.5/10 | Unit and MariaDB HTTP tests exercise W/E/C identity, primary/70% gates, partial/unknown factors, zero availability and displayed compatibility/completeness. Broader property/fuzz and grade-boundary testing remain useful. |
| Ranking quality | 8/10 | The complete eligible synthetic scope is scored before deterministic stable ranking and cursor pagination; production candidate distribution and recommendation usefulness are unverified. |
| Explainability | 7.5/10 | Safe broad factor states, evidence and actionable guidance are returned by the actual API; no raw provenance/weights are exposed. User comprehension is not browser-tested. |
| Functionality | 7/10 | Consent, projection materialization, role-scoped API results, details and pagination work end to end in isolated integration. Production results are intentionally locked and Founder counterparty journey is Phase 05.3-gated. |
| UI/UX | 5.5/10 | Role-aware mobile results/detail and consent states are implemented and typechecked; export and dev server both stalled before a browser could load the app, so visual hierarchy, responsive layout and interaction remain unverified. |
| Backend architecture | 8/10 | Separates submission inputs, publication-bound immutable projection, consent events, scoring, eligibility and safe response; candidate scope is bounded. Distributed throttling and genuine Admin integration remain. |
| Code quality | 7.5/10 | Focused modules, forward-only schema and integration coverage; routes still combine orchestration concerns and package-wide lint did not finish. |
| Security and privacy | 8/10 | Consent rechecks, exact published revision/event binding, fail-closed production mode, no counts/raw factors, bounded inputs, scope-bound cursors, no-store and immutable triggers verified in DB/API. Distributed rate limiting and production Admin lifecycle remain gaps. |
| Testing | 7.5/10 | 97 API tests, 22 mobile tests, migration/isolated MariaDB pipeline, focused lint and typecheck passed. Browser screenshots/export plus native and accessibility checks remain outstanding. |
| Improvement over legacy | 9/10 | Uses immutable publication-bound inputs, missingness-aware mathematically consistent scores, actual deterministic ranking, consent and safe explanations instead of fabricated/top-10 behavior. Synthetic results do not demonstrate real-world accuracy. |

## Remaining work and acceptance recommendation

Participant-owned implementation is complete for an isolated Investor/Professional recommendation journey: consent, immutable input capture, explicit-publication projection creation, candidate eligibility, DEC-015 scoring, global rank/page, safe explanations and mobile interfaces. The genuine Admin approval/publication/revocation integration is external and has not been merged or simulated outside isolated fixtures. Production therefore remains locked. Founder counterparty recommendations remain Phase 05.3-gated.

**Recommendation: accept the Participant matching foundation and isolated end-to-end integration conditionally; do not declare production matching active or Phase 05.2 fully production-ready.** Remaining acceptance evidence includes actual 390px browser screenshots and successful web export, plus coordination/verification of the genuine shared Admin publication/revocation contract. Phase 05.3 has not started.

## Git/worktree note

Work remains on `feature/alvi-profiles`; no staging, commit, push, merge or database reset was performed. The working tree contains additional Phase 05.1 and profile-alignment changes, preview assets and an archive alongside the Phase 05.2 edits. They were preserved and not reviewed as part of this focused milestone; use `git status --short` for the complete current list. No credentials were read or exposed.
