# Phase 04.9 — Functional completeness and parity implementation

Date: 2026-12-11. Branch: `feature/alvi-profiles`. This report records actual Participant implementation; deferred product capabilities remain in [the Legacy Capability Register](../LEGACY_CAPABILITY_REGISTER.md). No automatic progression to Phase 04.10/05 is authorized.

## Delivered vertical functionality

Two forward-only migrations add optional private Business demand and narrative fields. Development schema now has **25 applied migrations**. Existing source descriptions, notes, questionnaires, skill links, revisions and submission snapshots are preserved; no inferred backfill or legacy data migration occurred.

| API field | Stored type/options | Mobile editor | Interpretation |
|---|---|---|---|
| riskLevel | nullable low/moderate/high | Market & competition | Founder-reported compatibility preference; not verified risk, not Readiness risk factor |
| expectedInvolvement | nullable passive/advisory/hands_on | Team/capability | Investor participation expectation, not team size |
| requiredExperienceLevel | nullable entry/experienced/expert | Team/capability | Professional demand; categorical level, no inferred years |
| requiredAvailability | nullable part_time/full_time/flexible | Team/capability | Commitment category; no invented weekly-hour threshold |
| compensationPreference | nullable salary/equity/hybrid | Team/capability | Accepted compensation preference; hybrid represents both; no salary/equity promise |
| problemStatement | nullable text, <=2,000 Unicode characters | Business model | Customer problem |
| proposedSolution | same | Business model | Proposed solution |
| targetCustomer | same | Business model | Intended customer segment |
| revenueMethod | same | Business model | Revenue narrative; not deterministic questionnaire scoring input |

These optional categories are implementation choices under the owner's Phase 04.9 authority to restore structured legacy capability. Missing remains null, omitted PATCH preserves, blank/null clears. Unknown options and arrays are rejected. Existing curated risk labels are reused semantically; matching will need explicit mapping to professional hours/dates and structured experience. No matcher or neutral default was invented.

Current owner POST/PATCH/GET include these fields with existing idempotency/If-Match/content revision and state locks. New fields are private: the approved public projection remains unchanged. Submission eligibility still requires only five Business fields plus verified email, with no new preference/Readiness threshold. Narrative and demand changes are semantic content; checkpoint changes are not. Step Review and Details render saved values; optional preferences have accessible selectable options and Not specified clearing.

Readiness historical detail now retrieves the exact owner/Business input revision through `GET /api/v1/me/businesses/:businessId/readiness/input-versions/:revision`, including schemaVersion, createdAt and answers. Cross-owner/unknown revisions return 404; malformed revision returns 400. Historical answer UI uses readable question/option labels. No historical result is recomputed or changed. Current r1 is the only implemented rubric; later rubric migrations must supply version-correct label provenance rather than silently reuse current labels.

## Confirmed workflow defects repaired

- Step 07 Review now includes saved Readiness status and real detail action alongside saved Business information.
- Lifecycle history UI consumes nextCursor and offers earlier events with a confirmed empty state, error and busy handling.
- A deterministic BusinessError clears a stale lifecycle operation/reviewed preview; uncertain failures retain operation identity for retry.
- Preview response is guarded by lifecycle generation and submission requires matching preview/resource revisions. Server If-Match remains authoritative for another-tab edits.
- List, Details and Dashboard contextual next actions avoid offering draft continuation for pending/published records. Server content locks remain enforced.
- Existing real media and protected-file behavior is preserved. Remaining media control state/copy cleanup belongs to the explicit register, not claimed fixed here.

## Database/API/security evidence

Migration files: `20261211120000_business_demand_details.sql`, `20261211121000_business_narrative_details.sql`. Nullable additions and CHECK enums preserve existing drafts. Existing compatibility fingerprint includes only explicitly populated create additions; default omitted/null payloads retain existing create identity. No applied migration was edited.

Real isolated MariaDB suite executed successfully with 25 migrations, upgrade/rerun and trigger rollback. Added assertions cover demand create/readback, unsupported enum/array rejection, narrative length validation and round-trip, private projection exclusion, null clearing with omitted-value retention, semantic content revision, historical input owner isolation and missing revision. Existing authorization, stale/concurrent writes, pending-content lock, submission idempotency, immutable snapshot, withdrawal, files and Readiness regression remain in that suite. Fresh full-schema apply/rerun passed in the benchmark-enabled isolated run. No development database reset occurred.

Participant API regression: **82 passed, 1 default opt-in Signup/Profile/OTP skipped**. That skip is not counted as passed in this phase. Mobile regression prior to final browser run: **19 passed**. TypeScript and ESLint checks were run; final command completion and export/browser evidence are recorded in the closing verification note below. No new production dependency was installed.

## Preservation register and coverage

Register preserves all 60 original assessment rows, including all eight legacy UI-only promises; adds 23 entire-product families and five AI capabilities. Every one of **88 rows** has status, destination and acceptance criteria. No removal is approved. Later-domain family granularity is explicitly not used for a whole-product percentage.

Fixed assessment denominator: E18 → E25, **25/40=62.5% core capability parity**, **25/52=48.1% Business-ecosystem executable parity**. B08/B09/B13–B15 now have typed persistence/UI; B40 has guided persisted narrative; B31 has exact historical input inspection. Other core status counts are P4/M1/I3/B7; adjacent L12. New current-only improvements and X06 are not used to inflate the numerator. Device acceptance and every-domain completeness are separate.

## One consolidated unresolved-decision recommendation

| Decision | Preferred practical option | Alternative and consequence |
|---|---|---|
| G-09 investment modes/terms | Preserve optional nonbinding accepted modes at Business level only after explicit decision; negotiate binding versioned terms inside Deal | Deal-only selection simplifies Business but must consciously replace the legacy capability; never derive mode from funding amount |
| OD-05 file collection/audit/retention | Private versioned attachment collection with purpose-bound owner access audit, explicit retention/removal semantics and production storage review | Fixed two slots retain current safety but lose legacy multi-document evidence; no public access inferred from tags |
| DEC-042 AI analysis/insights | Keep deterministic scoring independent; if selected, server-only narrative provider with source fingerprint, schema validation, quotas, privacy and history | Explicitly defer provider while retaining A01–A05 delivery destinations; do not silently remove AI product capability |
| Organization type, funding round, revenue status, planning milestones | Ratify minimum optional typed fields by workflow and privacy needs; distinguish plans from contractual milestones and rounds from maturity | Adding every legacy UI field immediately creates unreviewed financial/legal meaning; omissions remain open X01–X05 |
| Genuine Admin integration | Faiza canonical identity and immutable snapshot-bound decisions with safe rejection feedback before publication enablement | Pending Participant submissions remain real/private; no Alvi substitute approval endpoint |

Routine optional demand/narrative implementation did not wait for those independent decisions. No terms, public media, matching, disclosure or Admin function was enabled.

## Readiness for Phase 04.10

Business-side structured compatibility inputs now exist, but no matching readiness claim is made until schema mappings/missingness and publication integration are agreed. Phase 04.10 should finish review/evidence integration, source-provenance/version labels, private file audit/collection policy, and remaining uncertainty/recovery acceptance. Genuine Admin review/publish remains blocked. Production file storage, malware scanning, upload lock contention, pool queue policy, physical-device and premium redesign acceptance remain open. Full redesign stays Phase 04.11.

## Modified files

- Database: the two new migrations above; existing migration files unchanged.
- Backend: new `services/api/src/modules/businesses/business.demand.js`; existing `business.routes.js`, `readiness/routes.js`; tests `business.integration.test.js`, `migrations.test.js`.
- Mobile: new `src/workspace/BusinessDemand.tsx`; `services/businessApi.ts`, `services/readinessApi.ts`, `app/businesses.tsx`, `app/readiness.tsx`, `workspace/BusinessLifecycle.tsx`, `workspace/BusinessOverview.tsx`; real browser harness `test/business-browser.cjs`.
- Documentation: new `docs/LEGACY_CAPABILITY_REGISTER.md` and this report. Existing unrelated worktree changes remain preserved.

No Faiza/legacy changes, database reset, Git staging/commit/push/merge or later-phase implementation occurred.

## Final verification and application evidence

- `npm.cmd run typecheck`, `npm.cmd run lint`: exit 0, no TypeScript errors or ESLint warnings. `npm.cmd test` in mobile: 19 passed, zero failed/skipped.
- API regression: 82 passed, zero failed, one opt-in account integration test skipped. Real Business MariaDB integration passed in isolated `vault_business_qa_1661a0036ef7`; the benchmark-enabled fresh apply/rerun passed in `vault_business_qa_71fcdac65989`. These isolated schemas were retained. Both new forward-only migrations also applied to the local Participant development schema (25 migrations total).
- `npx.cmd expo export --platform all --output-dir .expo/phase049-export`: exit 0, actual Web, Android Hermes and iOS Hermes bundles. This verifies bundle generation, not native installation or physical-device acceptance. The exported web bundle includes the historical source-answer interface.
- Real Chrome journey: exit 0. Selected four demand preferences through the UI and verified exact persisted API values; resumed incomplete assessment at saved Factor 5, navigated backward through Factor 2, completed mixed-score reassessment, inspected weak factors/history/source answers, previewed/submitted a private snapshot, inspected pending status/events, withdrew, and revisited list/Dashboard. No assertion or timeout was weakened. The first harness attempt clicked Edit after the screen title mounted but before record actions loaded; it now waits for the actual visible action.
- Browser fixtures use synthetic accounts and explicit local verified-email setup; they do not demonstrate delivery of a real email or fabricate an Admin review. Admin approval/publication remain unavailable.
- Screenshots are actual exported-application captures at 360, 390 and 430px; horizontal overflow assertions passed. Directory: `apps/mobile/.expo/phase049-visual/`. Representative 390px filenames: `structured-business-demand-390.png`, `structured-business-demand-options-390.png`, `business-demand-saved-390.png`, `readiness-incomplete-result-390.png`, `readiness-mixed-score-questionnaire-390.png`, `readiness-mixed-score-result-390.png`, `readiness-history-390.png`, `readiness-historical-detail-390.png`, `readiness-source-answers-390.png`, `publication-eligibility-missing-390.png`, `business-public-preview-390.png`, `submission-confirmation-390.png`, `submitted-business-status-390.png`, `business-lifecycle-history-390.png`, `withdrawn-business-draft-390.png`, `my-businesses-390.png`, `founder-dashboard-390.png`. Additional below-fold captures expose options/source answers rather than treating an off-screen DOM assertion as visual evidence.
- `git diff --check`: exit 0; existing line-ending conversion warnings only. Branch confirmed `feature/alvi-profiles`. Export and screenshot artifacts reside under `.expo`; they are not Git-staged.
- Final enhanced screenshot run also exited 0 with **51 captures** (17 states at three widths). A preceding screenshot-only retry used an exact `Saved answers` heading selector and failed because the actual heading includes its revision; the final selector matches that revision-labelled heading. Source-answer and demand-options images were opened for visual inspection. This harness correction changed neither application guards nor test expectations.

Phase 04.9 delivered the independent Business data and recovery improvements above. It does **not** mean the entire legacy product is implemented: register statuses and the consolidated decision table remain authoritative. Phase 04.10 has not started.
