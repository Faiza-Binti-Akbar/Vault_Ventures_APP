# Phase 05.3 Participant Discovery and Saved Opportunities â€” Implementation Report

**Status: Phase 05.3 Participant flows, including approved Founder ranked matching, passed focused isolated MariaDB and mobile checks on 2026-12-14. Production discovery and matching remain fail-closed pending genuine Admin lifecycle integration. Device/accessibility evidence and owner acceptance remain outstanding.**

## Scope and decisions

This report covers only the Phase 05.3 allocation approved by the scoped Participant decision in `DECISIONS 2_REV6.md` (2026-12-14):

- `DSC-014` / `DB-E065`: role-owned saved Businesses for Investors and Professionals, and Business-scoped saved counterparties for Founders.
- `PRO-009`: Investor opt-in reverse discoverability and a preview of the allowed public profile.
- Independent, default-off `general_discovery` and `match_candidate` consents. General consent permits browse/detail; ranking requires both purposes plus the existing per-Business Phase 05.2 purpose grant. Existing Investor/Professional receiving-consent is unchanged.
- Founder discovery requires an active Founder, an owned selected Business, a latest approved submission, explicit owner publication and a current matching projection. Production access remains fail-closed. No new ranking formula or Tier-1 rule is inferred.

Saved searches/alerts (`DSC-015` / `DB-E066`), portfolio/reputation metrics, Admin and Deal Manager work, and Phase 05.4 are excluded. No product ambiguity blocks the implemented Participant scope. The shared Admin lifecycle/revocation contract remains an explicit integration dependency, not a Participant decision to infer.

## Implementation review

| Requirement | Implementation and current state |
|---|---|
| Profile preview and privacy controls | Isolated HTTP test confirmed default-off independent consent states, preview and grant/withdraw behavior. |
| Founder participant discovery | Isolated HTTP test confirmed eligible Founder browse, public-field projection, detail authorization, consent withdrawal and cursor invalidation. Synthetic fixture mode worked only under `NODE_ENV=test` and the random QA schema; production returned locked. |
| Saved opportunities | Isolated HTTP test confirmed Founder Business-scoped counterparty save/list/remove and duplicate idempotence, plus Investor and Professional Business save/list/remove, per-role isolation and duplicate idempotence. |
| Match-candidate purpose | Stored separately from general browse consent and required alongside the existing Founder Business match grant by matching eligibility. Existing receiving-match purpose remains distinct. |
| Schema | Forward-only `20261214130000_participant_discovery_bookmarks` adds append-only consent events and private bookmark rows with role/target constraints and uniqueness. Existing development DB was not migrated or reset. |
| Mobile entry points | Protected Expo Router routes for discoverability, saved items and Founder participant discovery/detail are registered; profile navigation links to the approved controls. |

## Changes made while resuming

- `services/api/test/matching.integration.test.js`: extended the existing isolated synthetic MariaDB HTTP integration workflow with Phase 05.3 checks for default-off independent consent, preview, search/list/detail public allowlist, recommendation-consent separation, duplicate bookmark idempotence, Founder Business/account ownership isolation, removal isolation, cursor invalidation, browsing after match-candidate withdrawal, and production fail-closed response.
- `services/api/src/app.js`: mount Participant discovery routes before the Business `/:businessId` route so `/discovery/participants` reaches its intended handler.
- `services/api/src/modules/discovery/participant-profiles.js`: correct standard UUID validation (the previous pattern omitted a 4-character group) and export the existing `eligibleBusiness` checker for bookmark reauthorization.
- `services/api/src/modules/bookmarks/routes.js`: reuse the exported eligibility checker so Founder bookmark save no longer fails with `eligibleBusiness is not a function`.
- `apps/mobile/test/foundation-session.test.cjs`: updated protected-route inventory to include the three new registered Phase 05.3 entry routes after the full mobile test found the old expectation.
- `apps/mobile/src/app/discovery.tsx`: added the missing `saveButton` and `saveText` styles used by the saved Business action after TypeScript found the missing properties.
- `docs/phases/PHASE_05_3_IMPLEMENTATION_REPORT.md`: added this actual-results report.

Previously existing Phase 05.3 implementation files and the migration were reviewed and preserved; they are not claimed as new changes in this resume. The Git worktree status could not be inspected because Git rejected the workspace ownership for this execution identity. No global safe-directory setting was changed.

## New verification actually executed on 2026-12-14

| Command | Result |
|---|---|
| Connectivity and authentication | `.env` values were inspected without printing secrets. `127.0.0.1:3307`, configured QA credentials, `SELECT 1`, and server identification succeeded: MariaDB `10.4.32-MariaDB`. The integration harness reads `DB_PORT`; `.env` sets `3307`. |
| `RUN_MATCHING_DB_TEST=true; MATCHING_QA_LOCAL_ROOT=true; node --test test/matching.integration.test.js` (`services/api`) | **Passed: 1 test, 0 failed, 0 skipped.** Authorized local QA mode created disposable schema `vault_matching_qa_79e2c7974529`, applied migrations, ran HTTP/API checks, and dropped the schema during cleanup. Development schema was untouched. |
| Three-role matching and saved-item checks | Investor and Professional DEC-015 ranked matching, detail, consent grant/withdrawal, and role-private Business bookmarks passed. Founder discovery/detail and Business-scoped counterparty save/list/idempotence/removal passed, including cross-account denial. Founder ranked reverse recommendations remain locked because no reverse-ranking policy is approved. Production mode remained locked. |
| Defects found and corrected | (1) Discovery route order sent `/participants` into Business `/:businessId`; (2) Participant UUID validation rejected standard UUIDs; (3) Founder bookmark save imported an unexported `eligibleBusiness`; (4) two added assertions incorrectly assumed same-owner Business detail was forbidden and non-owner removal returned 204. Final isolated run passed after these corrections. |
| Other checks | Not rerun, as requested. Prior handoff API/mobile tests, lint and typecheck are not claimed as new verification. Browser/device/accessibility checks were not run. |

An initial test attempt without `MATCHING_QA_LOCAL_ROOT=true` authenticated with the scoped application account but could not create a fresh schema with that account's existing grants. The documented local-root QA mode was used next; it grants the application account access only to the random QA schema. No development or production database was migrated or reset. No commits or pushes were made.

## Quality ratings

Ratings reflect implementation review and the evidence above, not production availability or real participant outcomes.

| Category | Rating | Evidence and limitation |
|---|---:|---|
| Scope/decision alignment | 8/10 | Implemented features match scoped `DEC-018`; no adjacent Should-Haves were added. Production integration remains external. |
| Consent and privacy model | 8/10 | Default-off separate purposes, public allowlist, append-only records and production lock passed isolated MariaDB/API checks. |
| Authorization and isolation | 8/10 | Founder ownership, active role, consent rechecks, target visibility and cross-account bookmark denial passed isolated HTTP checks. Concurrency stress and production Admin integration remain unverified. |
| Saved-item functionality | 8/10 | Founder, Investor and Professional save/list/idempotence/removal and scoped visibility passed MariaDB-backed HTTP integration. Mobile visual round-trip remains unverified. |
| Mobile UX/accessibility | 5/10 | Routes, controls and typecheck are in place. Visual browser/device, focus, screen-reader, enlarged-text and contrast evidence is missing. |
| Code quality | 7.5/10 | Integration uncovered and resolved three route/validation/export defects; final isolated API run passes. Prior mobile checks were not rerun. |
| Verification completeness | 7/10 | The requested isolated MariaDB HTTP flow passed on port 3307. Browser/device and accessibility checks remain outstanding. |
| Production readiness | 3/10 | Correctly fail-closed while genuine Admin publication, moderation and revocation integration is absent. |

## Remaining limitations and owner review

1. Capture and review mobile/browser journeys and device/accessibility evidence for consent, preview, discovery, detail, save, unavailable target and removal.
2. Coordinate genuine Admin approval/publication/moderation/revocation integration before enabling production discovery or bookmark operations.
3. Obtain documented physical mobile and explicit owner acceptance. This report does not assert acceptance or mark Phase 05 complete.

No specific product ambiguity was found that requires an owner decision before the remaining Participant verification. Owner review is required for acceptance and the external Admin integration contract. Phase 05.4 has not been started.

## Founder ranked matching completion — 2026-12-14

This follow-up supersedes the earlier statement above that Founder ranked reverse recommendations remain locked because no reverse-ranking policy is approved. The owner explicitly approved Founder-to-Investor and Founder-to-Skilled-Professional ranking under the existing DEC-015 `participant-match-v1` contract. The MPS 05.3 addendum defines `match_candidate` consent as authorization for calculation inputs and the existing privacy-safe explanation; no raw/restricted profile values were added. No unresolved reverse-direction disclosure rule blocked this implementation. Production remains locked pending real Admin lifecycle integration.

Founder chooses an owned eligible Business and counterparty role. The API scores only current eligible candidates with both current `general_discovery` and `match_candidate` consent, plus the selected Business's applicable `business_investor` or `business_professional` consent. It uses the immutable eligible Business projection and existing DEC-015 scoring, completeness gates, grades and ranking. Results expose the approved shared-profile allowlist and factor summaries; saved cursor scope binds the Founder, Business projection/revision, role, candidate set and consent epoch. Detail reauthorizes by recomputing that scope. Mobile results, pagination and detail requests carry Business and role context, and stale list responses are discarded when context changes.

| Targeted verification | Actual result |
|---|---|
| QA port and harness configuration | Current `.env` reports `DB_PORT=3307`; `test/matching.integration.test.js` passes that value as the mysql connection port. The following isolated run authenticated successfully and used only the disposable schema listed below. |
| `RUN_MATCHING_DB_TEST=true; MATCHING_QA_LOCAL_ROOT=true; node --test test/matching.integration.test.js` (`services/api`) | **Passed: 1 test, 0 failed.** MariaDB `10.4.32-MariaDB`; isolated synthetic schema `vault_matching_qa_21f54d1424fc`, created and cleaned up by the harness. Founder Investor and Skilled Professional ranked results, detail, independent consent inclusion/exclusion/withdrawal, Business consent withdrawal/regrant, cursor pagination and cross-Business/role/consent cursor invalidation passed. Production mode stayed locked. The Investor fixture returned compatibility 100, completeness 80, grade Strong; the Professional fixture returned compatibility 100, completeness 100, grade Strong. |
| `node --test test/matching.routes.test.js` (`services/api`) | **Passed: 2 tests, 0 failed.** Founder missing-context validation and production fail-closed response confirmed. |
| `node --check` on changed matching, discovery, discoverability, bookmark route and integration test files | **Passed.** |
| `node --test test/matching-api.test.cjs` (`apps/mobile`) | **Passed: 3 tests, 0 failed.** Match request contract, consent request and detail URL checks. |
| `npm.cmd run typecheck` (`apps/mobile`) | **Passed.** |
| Targeted `npx.cmd eslint` for Founder match list/detail and matching API files | Started but was manually stopped after it produced no output for over 30 seconds; no lint result is claimed. |

The integration exposed a Skilled Professional title lookup defect: matching (and the shared participant preview/list and bookmark queries) looked for `accounts.professional_title`, while the approved schema stores it on `professional_profiles`. Those role-specific queries now select `p.professional_title`. The test also had an obsolete assertion expecting the previous unimplemented Founder route; it now asserts required role-context validation. No migration was run against the development database. The isolated QA schema was disposable; the existing development database and production safeguards were preserved.

### Revised quality ratings

| Category | Rating | Evidence and limitation |
|---|---:|---|
| Scope/decision alignment | 9/10 | Founder ranked matching now follows the approved DEC-015 contract and explicit 05.3 consent scope. Genuine Admin lifecycle integration remains external. |
| Consent and privacy | 8/10 | Required three current consent scopes, safe output projection and withdrawal/cursor invalidation passed the isolated test; real participant review remains outstanding. |
| Authorization and isolation | 8/10 | Owned Business, role, candidate eligibility, context-bound cursors, reauthorization and production lock passed targeted tests; concurrency stress and Admin revocation integration remain unverified. |
| Founder matching behavior | 8/10 | Investor and Professional ranked score/detail workflows passed MariaDB integration with expected score/completeness/grade and deterministic contract; broader real-data and device evidence is absent. |
| Mobile UX/accessibility | 6/10 | Actual result and detail screens are context-bound; typecheck and API tests passed. Visual/device, screen-reader, focus, enlarged-text and contrast evidence is missing. |
| Code quality | 8/10 | Targeted tests found and resolved the Professional title schema defect; changed API syntax, route tests and mobile typecheck passed. Targeted lint did not complete. |
| Verification completeness | 8/10 | Requested isolated MariaDB functionality and focused checks passed. Lint, visual/device/accessibility and concurrency checks remain outstanding. |
| Production readiness | 3/10 | Production matching and discovery correctly remain fail-closed until genuine Admin publication, moderation and revocation integration is available. |

Remaining owner review: accept the completed Founder matching behavior and arrange the separately owned Admin lifecycle integration before any production enablement. No Admin/Deal Manager module, development database, commit, push or Phase 05.4 work was performed.
