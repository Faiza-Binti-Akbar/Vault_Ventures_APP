# Phase 04.7 — Final integration evidence

Date: 2026-12-10. Branch: `feature/alvi-profiles`. Participant development continuation evidence; physical-device and production acceptance remain open.

## Delivered scope and confirmed corrections

Phase 04.1–04.6 supplies private Business drafts, seven-step save/resume, exact BDT funding and Skill requirements, owner-protected media, deterministic sixteen-question/eight-factor Readiness, immutable assessment history, email-gated publication eligibility, private text preview, immutable submission snapshots, pending submission, withdrawal and lifecycle history. Genuine Admin approval/publication remains unavailable.

Phase 04.7 corrected the observed screenshot defects:

| Defect | Root cause | Correction / evidence |
|---|---|---|
| Draft header with pending publication section | Child lifecycle mutation reloaded its own state only | `BusinessLifecycle.tsx` fetches the authoritative Business after mutation and calls revision-monotonic parent update in `businesses.tsx`; pending screenshot has matching labels |
| “You can submit now” for missing fields/pending state | Static server notice reused across states | State/eligibility-specific server notice and shared `businessPresentation.ts`; field correction actions open Basics or Verify Email |
| Raw API keys in Preview | Generic object iteration | Explicit named layout for Business name, industry/stage labels, location, description and optional approved text summaries; private field exclusions retained |
| Technical lifecycle strings | Raw event code rendering | Shared human-readable event labels and formatted dates; only actual events rendered |
| Full ring for 88 | Constant border circle | 100 native View segments, only server score count colored; incomplete results still omit score |
| Readiness Factor 2 browser failure | Hidden mounted wizard Continue button selected by substring | Visible active-screen exact-label button selector; resume factor 5 asserted before backward navigation; JS exceptions propagated |
| Owner media disappeared after submission | File handler rejected every non-draft read | Owner-authenticated GET remains available; non-draft mutation returns lifecycle conflict; Business lock used for writes |
| Lock conflicts became generic 500 | MySQL deadlock/timeout not mapped | Safe 409 TRANSACTION_CONFLICT, no automatic mutation replay |

Lifecycle async generations discard older responses; parent resource revisions reject older snapshots. Mutation operation key/revision is retained across uncertain retry. Shared status labels are used by Details and Dashboard. Dashboard metrics wrap at narrow widths and use server counts.

## Database and performance

Development ledger advanced from 22 to **23** via `20261210140000_business_owner_updated_index.sql`. Applied migration SQL was not changed. Index `(owner_account_role_id, updated_at, id)` matches the three-row latest preview query. Isolated fresh schema, upgrade, checksum rerun, FK/same-Business associations, concurrent submission, immutable snapshot preservation and trigger-induced rollback passed on MariaDB 10.4.32. QA schemas remain synthetic and retained; development DB was not reset.

Controlled candidate run: 1,000 owned rows, 3 warmups, 25 serial requests per endpoint. Summary before index p50/p95 32.0/73.0ms; candidate 10.0/11.3ms; zero errors. EXPLAIN changed from ALL/filesort to indexed range without filesort. A later run during Expo/browser activity measured 37.3/90.2ms before and 19.5/98.6ms after: p95 did not improve under host contention. Index removes sort work; no production latency/scalability claim.

Latest integrated run: Readiness current 11.7/17.8ms; lifecycle history 7.4/13.6ms; list 17.8/134.1ms; protected logo (1,849 bytes, 15 reads) 11.9/71.3ms p50/p95. Twenty concurrent summaries completed in 498.7ms, zero errors. Concurrent writes and submissions enforce one winner and conflict for stale peers.

Slow multipart upload overlaps same-owner reads: read did not complete before abort after >=300ms stream hold; observed summary latency 426.2ms with safe 409 during concurrent session revocation. `business.routes.js:operation` still locks account/session across file streaming, validation and disk work. Staged intake requires bounded temporary storage plus final session/role/owner/revision/quota reauthorization and ambiguous-commit cleanup; no unsafe partial rewrite was made. This is retained measured technical debt.

Pool remains 10 connections with unbounded queue (`src/config/database.js`); local 20-request load passed but does not establish production queue sizing. No arbitrary capacity setting introduced. Dense Business routes, correlated Readiness summary queries, structured sanitized diagnostics, quota/disk recovery and upload lock topology remain concrete follow-up work. No new public file access exists.

## Verification

- Participant regression: 82 passed, one default opt-in skipped; that Signup/Profile/OTP integration separately executed and passed.
- Mobile regression: 19 passed, including eligibility/status messaging regression; TypeScript and ESLint passed without diagnostics.
- Isolated real MariaDB Business suite passed with fresh 23-migration apply, upgrade/rerun, trigger rollback, owner/role/session denial, file validation and retry, Readiness persistence, lifecycle email gate, idempotency, concurrent submissions, immutable snapshots and withdrawal rollback.
- Backend syntax script passed; browser syntax and Git diff whitespace checks passed.
- Expo Web/Android/iOS export succeeded at `apps/mobile/.expo/phase047-export`; browser evidence uses this real exported React Native application with synthetic QA accounts, real Participant API and MariaDB.
- Security protections include oversized JSON 413, parameterized owner lookups, protected-field rejection, no Participant approval endpoint and publication returning REVIEW_UNAVAILABLE.
- Mobile production-graph npm audit: zero critical/high; minimatch low, node-forge low, terser moderate remain tooling advisories. No force upgrade performed. Backend registry audit initially encountered automatic review rejection; after presenting the owner's explicit Phase 04.7 §15 audit authorization, the audit ran successfully: **zero backend production vulnerabilities** (124 total dependency nodes).

## Actual screenshots

Directory: `apps/mobile/.expo/phase047-visual`, variants at 360/390/430 logical pixels. Primary 390px filenames:

- `founder-dashboard-390.png`
- `my-businesses-390.png`
- `submitted-business-status-390.png`
- `withdrawn-business-draft-390.png`
- `publication-eligibility-missing-390.png`
- `business-public-preview-390.png`
- `submission-confirmation-390.png`
- `business-lifecycle-history-390.png`
- `readiness-mixed-score-result-390.png`
- `readiness-incomplete-result-390.png`
- `readiness-history-390.png`
- `readiness-historical-detail-390.png`

Browser journey covers authenticated owned Business, incomplete assessment, saved factor-5 resume, backward/forward navigation, mixed assessment, weak area, history/detail, missing eligibility, persisted correction, synthetic email-verification fixture, private preview, confirmation, submission, pending state, actual history, withdrawal, list and Dashboard. Email verification UI and native media picker acceptance are not implied by direct synthetic DB fixture setup. Prior signup/OTP integration verifies the API OTP flow.

## Remaining acceptance and integration limits

Faiza must provide canonical Admin identity/auth, pending-submission queue/detail, immutable hash-bound decision endpoint, append-only approval/rejection history and reviewed-content enforcement before Founder publication can be enabled. No Admin success was fabricated. OD-05, OD-10 and G-09 remain pending beyond approved scope; investment terms, Discovery, staged sharing and public media are absent.

No physical device was available in this run. Manual acceptance must cover native login/session recovery, seven-step keyboard/back behavior, save/resume after restart, native logo/cover/PDF picker and protected downloads, Readiness zero/mixed/full/incomplete/stale/history at larger text sizes, preview/confirmation, submit/withdraw refresh, and role switching. Browser screenshots and exports are not physical-device tests.

Not every requested performance scenario or query plan was exhaustively measured: large-history distributions, sustained pool saturation and production-equivalent upload throughput remain unverified. Media-management visual redesign and a single fresh-sign-in end-to-end journey spanning every Phase 04 screen were not repeated in full; prior domain tests and current focused integration evidence remain separate. Phase 03 final Dashboard acceptance remains open. Phase 05 requires genuine approved publication integration and an approved Discovery projection contract.

## Files and Git

Phase 04.7 modified: `apps/mobile/src/services/businessPresentation.ts` (new), `workspace/BusinessLifecycle.tsx`, `workspace/BusinessOverview.tsx`, `app/businesses.tsx`, `app/readiness.tsx`, `test/business-browser.cjs`, `test/foundation-session.test.cjs`; `services/api/src/modules/businesses/lifecycle/validation.js`, `businesses/business.files.js`, `middleware/error-handler.js`, `test/business.integration.test.js`, `test/migrations.test.js`; new index migration and this report; Phase 03/04 notes link this evidence. Existing unrelated dirty/untracked work preserved. No staging, commit, push, merge, revert or legacy/Faiza module edit performed. Entire application is not declared production-ready.
