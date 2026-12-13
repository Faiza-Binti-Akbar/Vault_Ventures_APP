# Phase 04.8 — Independent Legacy Parity and Product Quality Assessment

Assessment date: 11 December 2026. Repository: `G:\Vault_Ventures_APP`, branch `feature/alvi-profiles`. Legacy: `G:\versity Poject\Vault Ventures` (read-only). This report is an assessment, not approval of new product rules or implementation. Only this report was added during Phase 04.8.

## 1. Executive verdict

**The current product is a stronger private Business workbench, but it is not a functionally complete replacement for the legacy Business ecosystem and does not yet feel like a mature investment platform.** Phase completion reports overstated product completeness when read as evidence of parity. Passing exports, narrow screenshots and isolated route tests demonstrate selected behavior; they do not demonstrate a complete Founder-to-counterparty product.

There are valuable implemented legacy capabilities that the new contracts omitted or deferred: Business risk and expected investor involvement; structured professional experience, availability and compensation needs; fuller document collections and download auditing; original input-version inspection; richer factor explanations; and owner-visible rejection/review outcomes. These must remain explicit backlog items. A free-text note is not equivalent to structured matching input.

Conversely, legacy appearance overstates its functionality. The four-step wizard collects fields it never persists, requirements-save errors are swallowed, list/dashboard readiness can be fabricated, Discovery injects verification/founding defaults, and Saved/Applications screens repurpose connections rather than implement the workflows their labels suggest. Copying these would reduce quality. Current exact BDT handling, authenticated private files, saved checkpoints, real assessment summaries, explicit stale/incomplete states and immutable submission snapshots are valuable improvements.

Recommendation: close data and lifecycle integrity gaps before further domain development, then redesign around one coherent Business workspace, then run one final integrated acceptance cycle. Do not accelerate Discovery using neutral defaults for absent risk/involvement/requirements, or claim publication completion while Admin integration is missing.

## 2. Method, evidence and limits

I independently inspected actual legacy frontend pages, API route registration, requests/resources/controllers, policies, matchers, Readiness services, models, migrations and selected test assertions; current Business/Readiness/lifecycle/file source, mobile routes, migrations and tests; scoped approvals and authoritative specifications; and final current screenshots. Source references below identify concrete paths and functions. Tests were read as authored intent, not rerun or reported as new passes. No server was started and no legacy data was written.

Read-only MariaDB inspection on `127.0.0.1:3307` confirmed:

| Observation | Legacy `vault_ventures` | Current `vault_ventures_mobile` |
|---|---|---|
| Business rows/statuses | 5: 3 published, 2 legacy submitted | 65: 64 draft, 1 pending review |
| Assessment/input evidence | 2 assessments, 2 input versions | 29 assessments; submission table contains 4 rows |
| Requirements/documents | 5 requirements, 0 documents | Current schema has private files/document associations and lifecycle snapshots |
| Structured legacy demand fields | Columns for risk, involvement, experience, availability, compensation and investment modes | Those structured Business fields are absent |
| Actual populated sample | Risk 0/5; expected involvement 5/5; experience/availability/compensation/modes 0/5 | Not used to infer absence of capability from empty data |
| Migration ledger | Not asserted equivalent to current | 23 applied migrations |

The databases contain development fixtures; counts are observations, not usage/adoption evidence. No personal record values, documents, credentials or tokens are included. A stored `published` row does not prove an authorized runtime review occurred. Legacy schema/code and test assertions demonstrate implemented paths, but operational success of all legacy integrations was not independently replayed. UI quality comparison uses legacy source composition and current actual app screenshots; no fresh legacy browser rendering or physical-device study was performed.

### Counting rules

One row represents one independently useful user outcome or data contract, not one button, endpoint, field option, platform or test. Closely related question options are grouped into one scoring capability. Separate fields are counted when downstream matching or validation consumes them independently. Admin implementation is outside the Participant denominator; Founder receipt of an Admin outcome remains a Participant integration capability.

Statuses are exclusive: **E** equivalent or improved; **P** partial/defective; **M** missing from current; **I** intentional changed behavior under current scoped policy; **B** blocked by decision or external integration; **L** later-phase dependency; **X** legacy UI-only/defective promise, excluded from executable parity denominator. A backend-only legacy capability counts where schema/request/service paths exist, but is labelled API-only. No half credit is given for P and no credit for I as exact equivalence.

## 3. Evidence key

`L/` means the legacy root; `C/` means the current root. Paths are repository-relative and case follows the inspected source.

| Key | Actual source and relevant behavior |
|---|---|
| L1 | `L/src/pages/founder/CreateBusiness.tsx`: `FormData`, `handleCreate` (~220–264), Step Review; four local steps, description concatenation, requirements second write and swallowed failure |
| L2 | `L/src/pages/founder/MyBusinesses.tsx`: `mapBackendToUI` (~59–111), `loadBusinesses`, card actions; completion-derived readiness and first-page counts |
| L3 | `L/src/pages/founder/BusinessProfile.tsx`: `EditDrawer` (~74–116), tabs (~474), projection (~430), team/opportunities (~980–1030); editable risk/involvement, generic drawer, sidebar and role-conditioned CTAs |
| L4 | `L/backend/app/Http/Controllers/BusinessController.php`: `index/store/show/update`; `Http/Requests/Businesses/BusinessRequest.php`; `Models/Business.php`; `Http/Resources/BusinessResource.php` |
| L5 | `L/backend/app/Http/Controllers/BusinessRequirementController.php`; `Http/Requests/Businesses/UpdateBusinessRequirementsRequest.php`; `Http/Resources/BusinessRequirementResource.php`; `tests/Feature/BusinessRequirementDetailsTest.php` |
| L6 | `L/backend/app/Http/Controllers/BusinessSubmissionController.php`, `Http/Requests/Businesses/SubmitBusinessRequest.php`, `Policies/BusinessPolicy.php`, `Enums/BusinessStatus.php`; submit/publish and permissive owner update policy |
| L7 | `L/backend/app/Http/Controllers/BusinessPhotoController.php`; `BusinessDocumentController.php`; `Services/BusinessDocumentStorage.php`; photo public storage vs private staged PDF access/logging |
| L8 | `L/src/pages/founder/ReadinessScore.tsx`; `components/business/ReadinessInputModal.tsx`; `backend/app/Services/Readiness/{ReadinessInputSchema,ReadinessScoringEngine,ReadinessAssessmentService,ReadinessRubric}.php`; input/show/version and assessment routes in `backend/routes/api.php` |
| L9 | `L/src/components/business/{BusinessAnalysisPanel,ReadinessInsightsPanel}.tsx`; `backend/app/Services/BusinessAnalysis/BusinessAnalysisService.php`; `Http/Controllers/{BusinessAnalysisController,ReadinessInsightController}.php` |
| L10 | `L/backend/app/Services/Matching/{BusinessInvestorMatcher,BusinessProfessionalMatcher}.php`: normalizeBusinessData and factor consumers; `Http/Controllers/{RecommendationController,MatchDetailController}.php` |
| L11 | `L/backend/app/Http/Controllers/{BusinessDisclosureController,BusinessNdaController,BusinessConnectionController}.php`; `Services/{Disclosure,Connection}/`; role/state/NDA/interest paths |
| L12 | `L/src/pages/shared/DiscoverBusinesses.tsx` (~435–504), `src/pages/founder/{DiscoverInvestors,DiscoverProfessionals}.tsx`; actual recommendation mapping and synthetic display fallbacks |
| L13 | `L/src/pages/founder/Dashboard.tsx` (~161–169), `src/components/layout/AppShell.tsx`; role navigation and status-constant readiness |
| L14 | `L/src/pages/{investor/SavedOpportunities,professional/Applications}.tsx`; connection-derived pseudo-saved/application state |
| L15 | `L/backend/app/Http/Controllers/{DealController,FinancialReportController}.php`; `src/pages/shared/{DealRoom,DealHub}.tsx`; Business relationship routes in `backend/routes/api.php` |
| L16 | `L/backend/app/Http/Controllers/AdminBusinessController.php`: approve/reject lock live Business row; review actor/reason fields; no immutable submission identity check. Inspected as boundary only, not counted as Admin implementation work |
| C1 | `C/services/api/src/modules/businesses/business.routes.js`: input allowlist, owner transaction, list/summary, PATCH semantics and content/lifecycle revisions |
| C2 | `C/apps/mobile/src/app/businesses.tsx`: `BusinessEditor`, `SavedGroups`, `RequirementDetails`, `BusinessIdentity`; seven-step save and Review/detail/list composition |
| C3 | `C/services/api/src/modules/businesses/lifecycle/{validation,projection,repository,service,routes}.js`; `database/migrations/20261210130000_participant_business_lifecycle.sql` |
| C4 | `C/apps/mobile/src/workspace/BusinessLifecycle.tsx`; `services/businessPresentation.ts`; mutation refresh, preview and event UI |
| C5 | `C/services/api/src/modules/businesses/business.files.js`; `apps/mobile/src/workspace/{BusinessFilesPanel,BusinessFileImage}.tsx`; `services/businessFilesApi.ts` |
| C6 | `C/services/api/src/modules/businesses/readiness/{rubric.json,scoring,repository,routes}.js`; `database/migrations/20261210120000_participant_readiness.sql` |
| C7 | `C/apps/mobile/src/app/readiness.tsx`, `services/readinessApi.ts`; questionnaire, saved checkpoint, results, history/historical rendering |
| C8 | `C/apps/mobile/src/workspace/{BusinessOverview,FounderDashboard,DashboardSections,PrimaryNavigation}.tsx` |
| C9 | `C/services/api/test/{business.integration,readiness,migrations,auth}.test.js`; `apps/mobile/test/{business-browser,foundation-session.test}.cjs`; read assertions, not new executions |
| C10 | `C/docs/phases/PHASE_04_7_FINAL_INTEGRATION_REPORT.md` and actual `apps/mobile/.expo/phase047-visual/*-390.png`; prior measured results reused with their limits |
| S1 | `docs/Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md`: BIZ-001…012, AI-001…016, DSH-001…005, AC-024…027 |
| S2 | `docs/Backend_Functional_Specification.md` §5.4/5.8, `Database_Design.md` DB-E021…032, `API_Contract.md` API-E-019…031/102, `Testing_Specification.md` TS-TC-026…028 |
| S3 | `docs/DECISIONS 2_REV6.md` top Phase 04.6 scoped approval and pending G-09/DEC-006, DEC-042, OD-05/OD-10; Phase 04.3/04.5/04.6 contracts and session owner approvals |

## 4. Core Business parity inventory — 40 capabilities

“Implemented” below means source-supported current behavior, with prior C9/C10 runtime evidence where applicable. It is not an assertion that every edge case passed in this assessment.

| ID | Legacy capability and actual evidence | Current comparison | Status | Impact / recommended disposition |
|---|---|---|---|---|
| B01 | Create owned Business (L4) | UUID draft creation with idempotency (C1) | E | Preserve |
| B02 | Partial named draft/API persistence (L4; legacy create UI stricter) | All fields optional, server save at step boundaries and saved checkpoint (C1/C2) | E | Improvement; do not call keystroke autosave |
| B03 | Owner list of multiple Businesses (L2/L4) | Real owner list plus separate aggregate (C1/C2) | E | Improvement over page-derived totals |
| B04 | Backend list pagination (L4) | Bounded opaque cursor and Load more (C1/C2) | E | Improved UI reachability of later rows |
| B05 | Owner detail retrieval (L3/L4) | Owner-scoped detail and summary (C1/C2) | E | Preserve |
| B06 | Edit name/description/location (L3/L4) | Existing validation and optimistic concurrency (C1/C2) | E | Improved conflicts and exact save acknowledgment |
| B07 | Free-text industry/stage (L4) | Active reference catalogue selections (C1) | I | Better normalization, but approve adequate catalogue coverage and retained inactive behavior |
| B08 | Persist/edit Business risk level (L3/L4) | No Business risk column or field | M | High: missing 15% investor match input; define Founder-reported taxonomy, not readiness risk score |
| B09 | Persist/edit expected investor involvement (L3/L4) | Team narrative is not typed involvement | M | High: missing 10% investor match input; avoid legacy team-size misuse |
| B10 | BDT funding requirement (L5) | Exact DECIMAL(18,2), zero/null distinction, purpose (C1/C2) | E | Improved over Number conversions and swallowed legacy second-write errors |
| B11 | Required shared skills selection (L5/L3) | Shared reference links, inactive retention and selection UI (C1/C2) | E | Preserve canonical skills |
| B12 | Requirement endpoint creates normalized skills from arbitrary names (L5) | Curated catalogue only, up to 20 vs legacy 50 | I | Avoid uncontrolled taxonomy growth; provide request-new-skill governance later |
| B13 | Required experience level, API/schema round-trip (L5/L10) | Generic note only | M | High: professional matcher loses structured experience constraint |
| B14 | Required availability/commitment, API/schema (L5/L10) | Generic note only | M | High: professional matcher cannot safely infer hours/commitment |
| B15 | Compensation preference salary/equity list, API/schema (L5/L10) | No Business-side structured preference | M | High: professional opportunity compatibility absent; do not infer agreed compensation |
| B16 | Accepted micro/large-standard modes, API/schema (L5) | Explicitly deferred (S3) | B | G-09 decision; keep capability backlog, do not silently erase |
| B17 | Micro proposed terms and consistency validation (L5) | Absent under pending investment contract | B | R2/DEC-006; nonbinding proposed vs negotiated terms must be distinct |
| B18 | Standard proposed terms and consistency validation (L5) | Absent under same decision | B | Same; no automatic model from funding magnitude |
| B19 | Logo upload/display (L3/L7) | Authenticated raster decode, protected fetch, replace/remove; local flag | P | Security improved; production storage and final identity-header integration incomplete |
| B20 | Cover upload/display (L3/L7) | Protected cover in separate file panel; local flag | P | Same: actual header remains disjoint from cover/media panel |
| B21 | Up to 10 private PDFs, two document kinds (L7) | One active pitch-deck and one plan slot; synthetic PDF gate (C5) | P | Valuable collection/history capability lost; new attachment lifecycle needs explicit approval |
| B22 | Owner PDF download access log, fail-closed (L7) | Protected content hash/read; no document-access-log entity/write | M | High trust gap; add safe purpose-bound audit before broader sharing |
| B23 | Validate and submit owner Business (L6) | Confirmed exact-content snapshot, key/revision protection (C3/C4) | E | Stronger integrity and private pending workflow |
| B24 | Five persisted fields eligible, no email gate in request (L6) | Five fields plus verified email (S3/C3) | I | Approved stricter policy; no Tier 1/readiness threshold inferred |
| B25 | Owner pending-review display (L2/L3) | Real pending state and synchronized header (C3/C4) | E | 04.7 defect corrected |
| B26 | Founder receives approved status from genuine review (L6/L16) | State vocabulary but no real decision integration | B | External Faiza dependency; cannot count enum as completion |
| B27 | Founder receives rejection reason/date (L3/L16) | No decision model/rejection payload in lifecycle response | B | Participant read contract is unfinished as well as Admin writer |
| B28 | Correct and resubmit rejected Business (L3/L6) | Route accepts rejected state; no genuine rejection to exercise | B | Requires reason/view/state integration, not just route branch |
| B29 | Founder explicitly publishes approved Business (L6) | Always REVIEW_UNAVAILABLE; no enabled publication UI | B | Safe boundary, actual capability unavailable |
| B30 | Save versioned questionnaire answers (L8) | Strict ordered patches, same semantic revision, checkpoint saving (C6/C7) | E | Improved concurrency and ambiguity protection |
| B31 | Inspect a specific old input version (L8/routes) | Input versions retained, but only current inputs API; assessment history lacks answer snapshot UI | P | Add owner-authorized answer provenance/review path |
| B32 | Deterministic eight-factor/16-question scoring (L8) | Approved r1 exact integers, equal weights and explicit semantics (C6) | E | Capability preserved, exact options intentionally revised; historical scores not interchangeable |
| B33 | Overall/factor scores and weak recommendations (L8) | Server-derived values and templated suggestions (C6/C7) | E | Preserve; no client bands/predictions |
| B34 | Incomplete inputs explicitly identified (L8) | Null overall/affected scores, readable missing labels (C6/C7) | E | Improved beyond bare partial totals |
| B35 | Source fingerprint and stale assessment (L8) | Answer/rubric/funding identity; checkpoints/lifecycle do not invalidate (C6) | E | Improved planning usability |
| B36 | Immutable assessment history (L8) | Cursor history and historical detail (C6/C7) | E | Preserve |
| B37 | Expand factor explanation and weights (L8 UI) | Scores/missingness/suggestions shown; no full answer/contribution/weight explanation UI | P | Explainability remains shallow despite API weight data |
| B38 | Founder Business dashboard summaries/entry points (L13) | Accurate aggregate counts and actual per-Business Readiness (C8) | E | Improved truthfulness; visual quality still weak |
| B39 | Owner authorization and private draft boundary (L4/L6/L7) | Active role/session/account revalidation and owner UUID scope (C1/C5/C6) | E | Improved; never reuse legacy broad role defaults |
| B40 | Problem/solution/target-market/revenue narrative available after create (L1 description concatenation) | Description and summary groups can hold narrative, but no guided equivalent structure or reliable mapping | P | High product loss: avoid forcing Founder to guess what belongs in each generic textarea |

The seven blocked rows are **Participant capabilities**, not Faiza's Admin implementation count. Core E includes stronger replacement implementations but does not endorse current visual quality. Local-only media is P rather than “improved and done.”

## 5. Adjacent executable legacy capabilities — 12 dependencies

These are essential product continuity requirements, but not authorization to start their phases now. Legacy backend/service implementation exists; independent full runtime operation is not claimed.

| ID | Capability / evidence | Current boundary and consequence | Status |
|---|---|---|---|
| D01 | Founder investor recommendations (L10/L12) | No current matching service; missing B08/B09 would undermine investor ranking | L |
| D02 | Founder professional recommendations (L10/L12) | Missing B13–B15; skill-only ranking cannot claim full match | L |
| D03 | Investor/Professional recommended Business discovery and filters (L10/L12) | No Phase 05 endpoint; publication/projection must exist first | L |
| D04 | Server factor match details (L10/routes) | No current match detail; avoid client demo reasons | L |
| D05 | Role-specific staged Business disclosure/status (L11) | Only private owner APIs now; need independently authorized projections | L |
| D06 | Founder/counterparty interest, mutual connection/list (L11) | No current connection persistence/API; Phase 06 | L |
| D07 | Bilateral NDA request/accept/decline/status (L11) | Absent; pending template and tier/disclosure contract | L |
| D08 | Explicit Founder Stage 4 confirmation (L11) | Absent; never infer from score, payment or generic connection | L |
| D09 | Stage-authorized PDF access + access logs (L7/L11) | Tags alone currently have no permission meaning; Phase 06/OD-05 | L |
| D10 | Connection-to-Deal entry and linked Deal status (L15) | Later Phase 08 interface with Faiza; no Deal implementation counted here | L |
| D11 | Participant financial-report/overview reads scoped to Business-linked Deal (L15) | Phase 09; current funding target is not money raised or cash | L |
| D12 | Business context in participant reputation/notification flows (L13, AppShell/useNotifications, shared Reputation) | Phase 10 sources absent; no fabricated Home activity count | L |

## 6. Legacy promises that must not inflate parity — 8 exclusions

| ID | Legacy visible feature | Evidence of gap/defect | Current disposition |
|---|---|---|---|
| X01 | Legal/business organization type | L1 FormData/Review, omitted from handleCreate payload | Missing product concept, not lost persisted feature; decide purpose before adding |
| X02 | Funding round/stage | L1 fundingStage collected, not saved; list uses Business stage instead | Do not conflate venture maturity and funding round |
| X03 | Three planning milestones | L1 collects/reviews, not saved; L3 says formal milestones belong in Deal Room | Valuable planning opportunity; distinguish plans from contractual milestones |
| X04 | Revenue status | L1 revenueStatus omitted from create payload | Candidate optional traction metric; semantics/visibility needed |
| X05 | Team highlight | L1 teamHighlight omitted; team-size text misused as expected investor involvement | Define team size/capability separately from investor involvement |
| X06 | Traction field on legacy create | L1 traction collected/reviewed but absent from descriptionParts/payload | Current dedicated traction summary is an actual improvement |
| X07 | Saved Opportunities as bookmarks | L14 maps connections to saved rows; no dedicated save route observed; fabricated funding/match defaults | Genuine bookmark policy remains DEC-018, not legacy parity implementation |
| X08 | Hiring interview/offer/withdrawal pipeline | L14 Applications exposes tabs but maps connection/mutual state to submitted/joined | Preserve real interest/connection outcome under D06; design hiring workflow explicitly later |

Additional legacy defects excluded from “valuable features”: L2 readiness derived from completion/status; L13 readiness constants 85/65/45; L12 verificationTier=1/foundedYear=2023 and fallback location/stage; swallowed L1/L3 requirements errors; public SVG/logo storage; mutable live approvals; user-selected/default role ambiguity. Correcting these is not a parity regression.

## 7. Completion measurement

**60 candidate capability groups examined**: 40 core + 12 adjacent + 8 legacy promises excluded. Executable source-supported Participant denominator = **52**. This is a scoped Business ecosystem inventory, not every legacy app feature, API count, or production-success percentage.

| Classification | Phase 04 core (40) | Adjacent (12) | Overall executable (52) |
|---|---:|---:|---:|
| Equivalent or improved E | 18 | 0 | 18 |
| Partial/defective P | 6 | 0 | 6 |
| Missing M | 6 | 0 | 6 |
| Intentional differences I | 3 | 0 | 3 |
| External/decision blockers B | 7 | 0 | 7 |
| Later-phase dependencies L | 0 | 12 | 12 |

- Strict capability parity: **18/40 = 45.0% core**, **18/52 = 34.6% overall**.
- Accounted-for complete or intentional replacement: **21/40 = 52.5% core**, **21/52 = 40.4% overall**. This is not an implementation completion score.
- Remaining non-equivalent implementation/dependency groups: **19/40 core** (6 partial + 6 missing + 7 blocked), **31/52 overall** including 12 later groups. Three intentional changes are separately visible rather than silently counted as equivalent.
- Eight X rows are neither numerator nor denominator. New current-only capabilities (withdrawal, unpublish service branch, immutable public snapshots, purpose notes, richer exact decimals and revision/idempotency protections) are recognized but cannot artificially increase a legacy denominator. Admin implementation excluded entirely.

These numbers depend on the published grouping and evidence level. Do not compare them with test pass rates or earlier phase acceptance. No claim that exactly 45% of all Phase 04 requirements is implemented: new requirements and visual/device acceptance are separate.

## 8. Current defects and product gaps beyond direct parity

| Priority | Confirmed source finding | Product/engineering consequence and action |
|---|---|---|
| P0 before enabling Admin | C3 has no review persistence table, approved submission pointer or approval/hash-bound publication service; publish always blocked | Boundary is safe today. Genuine integration needs canonical reviewer identity, immutable decision event, source content revision, required rejection reason, and valid reviewed-snapshot publish enforcement. Do not just remove REVIEW_UNAVAILABLE |
| P1 | C4 lifecycle history ignores response cursor; displays first page only, no confirmed empty/loading state | API pagination is not mobile completion. Add bounded pagination and separate history errors |
| P1 | C4 retains operation key after deterministic 409; Retry lifecycle only reloads state | A stale operation can remain pinned to an obsolete revision. Distinguish unknown outcome from confirmed rejection, reset only after definitive response/review; test lost response and stale edit recovery |
| P1 | C4 preview response has no epoch/revision binding; submission checks only that preview is non-null | An older preview can remain while another tab changes source. Server If-Match protects writes, but user may confirm text they did not preview. Bind confirmation to preview revision/hash and clear on content refresh |
| P1 | C4 guards lifecycle load/mutation generations, but preview/history async responses are unguarded and busy is not a ref lock | Unmounted/role-switched responses and rapid requests need consistent cancellation/generation policy. AuthContext protects credential boundaries; do not rely on it for all visual freshness |
| P1 | C1 enforces pending/published semantic edit locks, but C2 keeps Continue draft/Edit actions and C5 mutation controls visible | Server safe, UI sends user into avoidable conflicts; render server allowed actions consistently across editor, media and detail |
| P1 | C5 remains labelled “Private draft” even for pending Business, despite 04.7 enabling pending file reads | Residual contradictory status copy; fix shared state-derived media wording, do not reopen file permissions |
| P1 | C2 Step 07 SavedGroups/BusinessLifecycle does not render Readiness preview; readiness block exists only in Details/list | BIZ-003 is not fully fulfilled by a separate result screen. Add current/stale/incomplete owner summary to Review with next action |
| P1 | C3 snapshot contains public teaser only; content revision covers private fields/media too | Clarify what Admin is actually reviewing. Public listing review can use teaser snapshot; it cannot claim review of excluded funds, skills or evidence. Preserve private data privacy rather than widening Admin access implicitly |
| P1 | C3 tables have no DB-level immutable snapshot triggers/limited column grants; API does not expose snapshot writes | Describe as API immutability, not protection from all DB writers. Protect snapshot columns in canonical write path and test future Admin writer against existing snapshots |
| P1 | B08/B09/B13–B15 absent; investor profile already has complementary preferences and professional profile structured availability/compensation | Resolve Business demand model before matching. Missing must remain incomplete, not manufactured average scores |
| P2 | C8 uses three latest-updated preview Businesses, generic “Continue latest draft” even if latest is pending | The relevant next action must depend on the displayed Business state, not list position. Selected Business context should persist across workspace tasks |
| P2 | C7 labels every explicitly opened result historical, including current result from history; non-current items not annotated with current/stale identity in list | Preserve immutable result but derive presentation status using current assessment ID and known snapshot; historical does not automatically mean stale |
| P2 | C7 missing labels hard-coded in client rather than derived from server rubric; factor weights not visible | Versioned rubric upgrades can drift. Deliver question short labels in provenance/schema and map unknown historical IDs safely |
| P2 | C1 default metadata reads acquire account/session write locks; C5 streams/decodes/reads disk inside transaction | Measured contention persists; staged intake/final reauthorization requires a dedicated security-tested change. Avoid adding more expensive read projections under locks |
| P2 | mysql2 pool ten connections/unbounded queue; C1 routes remain dense; C3 code compressed | Capacity/maintainability issues precede load growth, but no arbitrary pool size or wholesale rewrite. Add bounded acquisition policy, sanitized metrics and small service extraction after measurement |

Assessment-only source findings above are not newly reproduced exploits. Prior C10 performance evidence remains valid with its host-contention limitations: summary owner/update index removed filesort; upload overlap still blocks owner traffic. No generic backend audit repeated.

## 9. Product data and cross-domain implications

The next product should make **a Business's identity, evidence, needs and relationship state** distinct. Today the wizard conflates creating a venture profile with proving readiness and requesting resources. Recommended data boundaries:

- Identity/context: name, description, industry, stage, location. Separate optional problem, solution, target customer and revenue narrative if approved, with migration/backfill rules; never parse legacy free text as authoritative structured facts.
- Founder-reported compatibility: risk taxonomy and investor involvement expectation. Do not equate risk with Readiness risk score or team size. Define a meaningful missing state and catalogue mappings.
- Opportunity demand: shared skills, required experience/commitment and compensation preference; optional explanatory note. These are recruiting preferences, not employment/Deal commitments. Hours/date/compensation units must align with current professional profile semantics.
- Financial intent: exact funding target/purpose separate from funding round, enabled investment modes, proposed return terms, money raised and contractual milestones. A zero ask remains valid and does not mean no operating budget.
- Evidence: readiness answers/assessment, attachments, validation outcomes and provenance. A high score is Founder-reported evidence planning, not an Admin endorsement.
- Publication/review: snapshot, decision and published revision independent of draft editing/checkpoints. Moderation access to excluded private fields requires its own authority.

Without these boundaries, Phase 05 either invents input defaults or ships shallow ranking. Phase 06 would expose inappropriate fields, Phase 07 would confuse capability demand with actual team membership, and finance would misread the funding ask as raised capital. The safest near-term product improvement is a typed private demand model plus a deliberately small approved public projection.

## 10. UI/UX verdict and coherent redesign direction

**The owner is right to be dissatisfied.** Current UI is readable and functional in places, but screen composition is dominated by stacked form/actions rather than Business management. The inspected 390px Dashboard has a tall four-count panel, an oversized create button, two large per-Business buttons and a collection of unavailable future sections; little viewport remains for the actual work. Pending Details repeats status in a detached header and publication section, then routes to a separate media panel and a long sequence of narrative/requirements sections. Action size is consistent but visual priority is not. A mature product needs fewer simultaneous choices and clearer task grouping.

Legacy source has more coherent object identity (cover/avatar, key details, role-aware CTA, tabs/sidebar, compact rows, sectional editing and skeletons). It also has desktop-first density, small 11–13px text, modal/drawer fragmentation, redundant summaries, overconfident score bands and attractive fake data. It should inform information architecture, not supply a visual template or unverifiable metrics.

Recommended design system and workspace:

1. **Business workspace shell:** unified identity/authorized media header, one status chip, one contextual next action. Stable sections: Overview, Needs, Readiness, Files, Review & history. On narrow screens use compact section navigation and a single reading column; do not turn everything into a giant button. Keep all owner-only/private labels explicit.
2. **Task-first Home:** compact 2×2 genuine metrics, current/selected Business work row and contextual action; multi-Business switching. Keep unsupported domains in an intentionally quiet roadmap/support area rather than repeated unavailable rows competing with real work.
3. **Guided drafting:** seven steps may remain, but each has purpose, examples, server-save state and a compact save/exit action. Review is a decision summary with saved data, current readiness, eligibility and exact preview, not a reprint of every field and every editor.
4. **Needs clarity:** Funding and Professional demand receive named sections with structured values and explicit missing states. Readiness is evidence feedback with expandable factors and explanation, not decorative score repetition.
5. **Media/files:** authorized cover/logo in identity, compact file rows with name/type/size/tag/access state, a contextual menu and confirmed removal. Metadata tags must never look like a sharing permission. Reserve space for errors/loading; preserve downloads and replace retries.
6. **Visual grammar:** evergreen for structure/action, warm neutral surfaces, restrained gold for emphasis; one typographic scale, 4/8 spacing rhythm, clear section headers, consistent icon family and monetary typography. Avoid nested outlined cards at every level. Use contrast and text labels for every state, never color alone.
7. **Interaction quality:** loading/empty/failure/locked/stale/unsaved states as designed screens; keyboard-safe editor, focus return, accessible radio labels and confirmations, 44px+ targets, large-text and screen-reader testing. No claims of premium quality based on width checks alone.

Full redesign should follow functional/data correction. Otherwise it will polish disabled actions and force another schema-driven redesign. Validate the redesigned workspace against Founder creation/resume/reassessment/submission and Investor/Professional read-only disclosure tasks, not just a dashboard screenshot.

## 11. Recommended Phase 04.9–04.12 sequence

| Phase | Recommended deliverable | Why this order / exit evidence |
|---|---|---|
| 04.9 — Data completeness and parity repair | Decide typed risk/involvement and professional demand contracts; implement only approved fields, round-trip/clear/retained-catalog tests; restore Review readiness summary, history pagination, allowed-action and uncertainty recovery defects | Prevent missing matching inputs and silent loss. Exit: field-to-schema-to-API-to-screen trace plus isolated persistence/security tests; unresolved investment modes remain visibly deferred |
| 04.10 — Lifecycle/evidence integrity and handoff | Preview revision binding, exact snapshots/provenance, decision/read payload contract with Faiza, private file audit/collection proposal and staged upload plan; genuine integration where available | Review/publication is a product gate, not an enum. Exit: fresh/upgrade, stale preview, concurrent mutation, lost response, reason/history pagination, approved-revision tests. Faiza implementation remains her task |
| 04.11 — Coherent mobile workspace redesign | Apply the unified shell, task hierarchy, structured Needs, compact media, readable factor explanations, Home and Review composition; preserve API behavior and truthful states | Redesign once functional shape is stable. Exit: actual 360/390/430 screens plus large-text/keyboard/a11y/physical review; no standalone mockup as runtime evidence |
| 04.12 — Integrated acceptance and release boundary | One real fresh-account journey through creation, media, needs, questionnaire, reassessment, review, submission, withdrawal, re-authentication and role switching; concurrency/load/security and final device matrix | Independent proof of the product rather than accumulating phase reports. Exit: exact evidence manifest and unresolved dependencies explicitly accepted; no full-app/production declaration |

If Faiza's review integration remains unavailable, complete private pending flows and test interface contracts; do not spend Phase 04.10 inventing a substitute Admin actor. Phase 05 can be designed later, but genuine published-opportunity runtime acceptance requires real review/publication plus a ratified role/disclosure projection. Avoid moving matching implementation into these phases.

## 12. Consolidated decisions requiring owner direction

These are recommendations, not implementation authorization. Routine defect correction within existing policy does not need a new policy decision.

| Decision | Recommended option | Alternatives / consequence |
|---|---|---|
| Business demand fields (B08/B09/B13–B15) | Add typed optional Founder-reported risk/involvement and professional experience/commitment/compensation preferences, with explicit missingness and normalized catalogues/units | Generic note keeps UI simple but cannot support equivalent deterministic matching; mandatory fields should not be assumed |
| Investment modes/terms (G-09/DEC-006) | Explicitly decide Business nonbinding accepted modes vs Deal negotiated terms; retain exact funding target independently | Deal-only terms avoids speculative offers but must not erase legacy requirement capability; copying old fields closes nothing by itself |
| Document collection/audit (OD-05) | Versioned private attachment collection with owner download audit, purpose-scoped authorization and explicit retention/removal semantics | Two fixed slots are simpler but lose multiple evidence files; public storage is not acceptable by inference |
| AI narratives (DEC-042) | Keep deterministic scoring independent; choose defer or narrowly approved server-only provider with schema/privacy/quota policy | Legacy LLM source existence is not production evidence or approval; no automatic provider choice |
| Admin review scope/OD-10 handoff | Review only explicitly approved projection, bind decision to immutable content identity, require safe rejection feedback; Faiza implements canonical Admin writer | Review of excluded private evidence requires specific authorization; don't assume teaser review certifies Business quality |
| Planning information absent from persisted legacy (X01–X06) | Decide minimum useful optional structured problem/solution/customer/traction/team facts; defer legal type, funding round and planned milestone entities unless they serve a defined workflow | Adding every legacy input recreates clutter and false persistence; omitting all loses valuable product intent |
| Legacy input/score comparability | Keep current r1 immutable; document schema/rubric differences and no migration under OD-07 | Never translate old answers/scores silently or change current arithmetic to match new observations |

## 13. Final assessment boundary

No new implementation, migration, database reset, legacy/Faiza edit or Git stage/commit/push/merge was performed. This assessment reused prior measured evidence only where named, added independent source/schema/aggregate inspection and current visual review, and does not claim new regression, legacy runtime, physical-device or production verification. The deliverable is the inventory and prioritized repair/redesign roadmap, not a request to approve an investigation.
