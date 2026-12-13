# Phase 03 — Home, Dashboard & Navigation

Phase 04.7 integrates server Business lifecycle labels and counts into the Founder Dashboard. See [final integration evidence](PHASE_04_7_FINAL_INTEGRATION_REPORT.md). Investor/Professional behavior is preserved; final Phase 03 acceptance remains open for later domain integration and physical-device review.

Vault Ventures Mobile App · PARTIALLY IMPLEMENTED

Phase 04.1 adds the live Founder Business overview, preview and navigation. Totals come from all Business rows owned by the current Founder role. The preview is limited to three recently updated rows. Profile completion and verification remain supporting sections. Phase 03 acceptance is still open.

Phase 04.2 retains the existing Business routes. Continue latest draft loads the saved server checkpoint under the [approved Phase 04.2 contract](PHASE_04_2_CONTRACT_PROPOSAL.md).

Phase 04.3 can display each preview Business's declared target and required skill count from the private owner API. Existing Business and draft totals remain the Dashboard-wide metrics.

Phase 04.4 evidence reconciliation: the Phase 04.3 `home-saved` capture was taken after saving the Market checkpoint. `my-businesses` was captured after progressing to Review and finishing. Those screenshots represent different saved states. The browser regression now checks both screens after the same Review checkpoint.

Phase 04.4 adds an authenticated active Business logo to the Founder preview, with an initials fallback and file-scoped preview identity. The live 360/390/430-pixel browser journey verified the saved logo on Home and My Businesses. BDT precision and singular skill grammar were corrected. Phase 03 physical-device and final visual acceptance remain open.

Phase 04.5 proposes owner-scoped, Business-specific Readiness status and navigation. The section remains unavailable until the [rubric and data contract](PHASE_04_5_CONTRACT_PROPOSAL.md) are approved and backed by real assessments.

## 1. Agent Role

Act as senior product/mobile, backend, database, UX and QA engineer. Alvi leads Participant delivery; coordinate Faiza-owned surfaces wherever this phase consumes them.

## 2. Authoritative Sources

Apply [Master Development Prompt](../MASTER_DEVELOPMENT_PROMPT.md). Read [DECISIONS 2_REV6.md](../DECISIONS%202_REV6.md), [Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md](../Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md), [Backend_Functional_Specification.md](../Backend_Functional_Specification.md), [API_Contract.md](../API_Contract.md), [Database_Design.md](../Database_Design.md), [Testing_Specification.md](../Testing_Specification.md). The IDs below point to source contracts, including provisional entries.

## 3. Phase Objective

Make each role’s next action and current state clear.

## 4. Current Project State and Prerequisites

PARTIALLY IMPLEMENTED. A protected home entry exists; complete role dashboards and data widgets require verification.

Dependency context: [Phase 01](PHASE_01_AUTHENTICATION.md), [Phase 02](PHASE_02_PROFILE_VERIFICATION.md) Earlier phases supply interfaces; bring integration gaps to the owner without quietly expanding scope.

## 5. Existing Implementation Inspection

Compare the screens below with Expo routes, services, Express route mounts, repository queries, SQL and tests. For each approved journey identify existing, partial, missing, defective and unverified pieces. Reuse working contracts or record a compatibility-safe change. A protected home entry exists; complete role dashboards and data widgets require verification.

## 6. Targeted Legacy Audit

Use the current specifications first. If the following workflow has a missing field or transition, record the exact question and inspect only its historical documents/code if available: Restore session → resolve active role → load real eligible cards. Later phases own widget data and tests; dashboard owns presentation and integration. Check zero, empty, degraded and revoked states. Treat findings as historical evidence and record inaccessible sources or contradictions.

## 7. Detailed Feature Scope

FEAT-030.

Restore session → resolve active role → load real eligible cards. Later phases own widget data and tests; dashboard owns presentation and integration. Check zero, empty, degraded and revoked states.

Use the source requirement index below to cover sourced details and to separate approval-dependent variants.

## 8. Explicitly Out of Scope

No new Business, Deal, Portfolio or discovery backend here.

## 9. User Stories

Each role sees an appropriate home; a user with insufficient profile data is guided through onboarding.

## 10. Functional Requirements

Support founder, Investor and Professional home, role-aware navigation, account entry, verification/completion and dashboard card slots..

Mobile requirement families or explicit IDs: DSH. Backend families: BE-DSH. For each sourced requirement capture actor, precondition, expected transition and negative case. A conditional row stays pending until its decision is recorded.

## 11. Required Fields and Data Requirements

Read existing Profile/Verification and authorized aggregates; define documented metric source, scope and freshness before adding each widget. No synthetic business or portfolio counts.

## 12. User Workflows

Restore session → resolve active role → load real eligible cards. Later phases own widget data and tests; dashboard owns presentation and integration. Check zero, empty, degraded and revoked states.

## 13. Business Rules

Key cached cards by principal and active role, and cancel stale responses on switch.

## 14. Screen Inventory

Founder, Investor and Professional home, role-aware navigation, account entry, verification/completion and dashboard card slots.

## 15. Detailed UI/UX Requirements

Prioritize current status and next action; preserve predictable tab/back behavior and role switch focus; represent unavailable widgets through omission or intentional empty states.

## 16. Components and Interactions

Reuse common controls where they fit. For founder, Investor and Professional home, role-aware navigation, account entry, verification/completion and dashboard card slots., define visible primary/secondary actions, disabled and busy states, confirmation for consequential writes, focus return after dialogs and preservation of drafts where safe. Every rendered action must have an approved functional path.

## 17. Database Entities, Relationships and Migrations

Catalogue references: No dedicated catalogue entry identified; reuse approved dependencies.

Read existing Profile/Verification and authorized aggregates; define documented metric source, scope and freshness before adding each widget. No synthetic business or portfolio counts. Review FK cardinality, nullability, uniqueness, referential actions, indexes for access predicates, rollback/recovery readiness and immutable applied checksums.

## 18. Backend Architecture

Implement behavior in the relevant service and repository behind existing Express routing and error handling. Keep authorization and validation near the operation. Key cached cards by principal and active role, and cancel stale responses on switch. Use transactions for consistency across related writes and test partial failure.

## 19. API Requirements

Catalogue: No dedicated catalogue entry identified; reuse approved dependencies.

Map each screen action to an existing route or an approved contract. Compare role context, request/response projection, error/status, pagination and concurrency with the catalogue and existing runtime. Treat Admin entries as Faiza-owned integration contracts. Missing endpoint/data definitions are gaps, not permission to invent a contract.

## 20. Authentication and Authorization

Use current authenticated principal, account state and applicable active role. Key cached cards by principal and active role, and cancel stale responses on switch. Verify caller identity from the session, and cover allowed and denied paths with distinct principals.

## 21. Routing and State Management

Use Expo Router; protect routes during session hydration and on direct entry. Keep domain data outside route files, isolate cache and mutations by principal and role, and invalidate dependent views after successful writes. Restore back-navigation context without displaying stale or unauthorized data.

## 22. Validation and Error Handling

Validate sourced field constraints and action eligibility in the service. Show field-level guidance for validation, safe recovery for network failures and an explicit refresh/review path for stale data. Prevent duplicate submission without relying on the client for correctness. Key cached cards by principal and active role, and cancel stale responses on switch.

## 23. Security and Privacy

Key cached cards by principal and active role, and cancel stale responses on switch. Minimize response fields and logs; keep protected identifiers, file locations and credentials out of diagnostics and notifications. Apply approved audit rules and test access after revocation.

## 24. Loading, Empty, Error and Success States

For founder, Investor and Professional home, role-aware navigation, account entry, verification/completion and dashboard card slots., show loading without implying empty data; explain meaningful empty/locked states; preserve safe entries on retryable errors; confirm success only after server acknowledgment and refresh dependent views.

## 25. Accessibility and Mobile Behavior

Test screen-reader labels, logical focus order, enlarged text, contrast, touch targets, visible keyboard actions and safe-area layout. Verify that changing system settings or network connectivity does not trap the user mid-flow.

## 26. Integration Requirements

Demonstrate Restore session → resolve active role → load real eligible cards. Later phases own widget data and tests; dashboard owns presentation and integration. Check zero, empty, degraded and revoked states. Record actual mobile/API/database round-trip evidence where the phase writes data and test the downstream authorized projection.

## 27. Testing Requirements

Trace TS-UI-001..009. Run happy path, invalid input, forbidden/account isolation and retry/concurrency checks relevant to this phase. Use synthetic fixtures; identify mock, real database and physical device evidence separately.

## 28. Build Verification

Run relevant backend unit/API tests, syntax, mobile lint/typecheck and build verification with the approved target. Compare fresh and existing database paths if migrations change. Report actual commands, outputs and blockers.

## 29. Physical Mobile Testing Checklist

Switch roles and back through home, exercise empty and populated real cards, check onboarding and deep-link fallback.

## 30. Acceptance Criteria

Role changes update navigation and cards without stale data or unavailable shortcuts. Repeat the negative path and document the expected refusal or recovery. Record acceptance by requirement and screen.

## 31. Definition of Done

All approved journeys work end to end with the specified UI states, durable data where applicable, authorization, automated checks, device evidence and explicit owner acceptance. Record residual conditional scope and its gate.

## 32. Dependencies and Pending Decisions

DEC-040, G-06, PRO-006. Re-read the Decision Register when the phase is assigned. Do not widen scope or enable a dependent branch while its required decision remains pending.

## 33. Git and Documentation

Follow the scoped branch, stage only intended phase files after review and preserve prior work. Update the roadmap/evidence after acceptance. Obtain applicable Git authorization; follow the shared migration governance.

## 34. Final Implementation Report

Report scope and requirement IDs, screens/routes/schema, affected files, migrations and ledger evidence, exact commands, test/build/device outcomes, known limitations, next approval and Git state.

## 35. Owner Approval Gate

Owner reviews this phase on a physical mobile device against the checklist and acceptance criteria. Resolve blocking issues within the phase, record explicit owner acceptance and wait for the next assignment.

## Mobile requirement index

See the feature and contract references above.

## Step 03.5 dashboard integration register

Home currently combines the confirmed account, held memberships and active-role profile. Profile photo remains a separate authenticated read with its own fallback. A widget may be added to its role dashboard once its source can return authorized data and distinguish empty, unavailable and failed responses. Contract references below describe the current catalogue and do not confer approval or prove runtime availability.

| Role and widget | Requirements | Source and owning phase | Availability, gate and integration |
|---|---|---|---|
| Founder · My Businesses and readiness | DSH-001/002/005, FEAT-009/010 | Business Management · 04 | Unwired. Integrate authorized owned-business list and approved readiness calculation after source delivery. Keep draft/publication rules under DEC-031. |
| Investor and Professional · recommended startups; Founder · relevant counterparties | DSH-001/002, FEAT-011–014 | Discovery and Matching · 05 | Unwired. Use authorized Discovery and approved ranking, with item-specific actions. DEC-015/042 govern scoring and AI treatment. |
| Founder · active connections; Professional · application status | DSH-001/002, FEAT-015–017 | Connections, Applications and Disclosure · 06 | Unwired. Read authorized relationship and application states. Apply staged disclosure/NDA rules and G-08 before routing to Deal creation. |
| Founder and Professional · teams, invitations and tasks | DSH-005, FEAT-034 | Business Teams and Permissions · 07 | Unwired. Require current Business grants and scoped role/permission checks before exposing assignments or actions. BR-DEC dependencies apply. |
| All participant roles · Deals in progress | DSH-001/002, BE-DSH-001/002 | Deal/Investment · 08 | Participant API-E-113 is specified; no working dashboard source in this branch. Integrate authorized summaries after Phase 08 handoff. Keep core-party access separate from conditional MP1/MP2 delegation. Never count a page as an aggregate. |
| Investor · Portfolio, saved preferences and financial summaries; eligible Deal parties · funding | DSH-002-B/003, PTF-003 | Finance and Portfolio · 09; saved opportunities depend on Discovery · 05 | Unwired. Require authorized finance reads, approved aggregation and Save semantics. DEC-040 and DEC-018 apply. Declared profile budget remains a separate field. |
| All participant roles · reputation, activity, messages and notifications | DSH-001/003, FEAT-025, FEAT-028/029 | Communication and Trust · 10 | Unwired. Require authorized feedback/event and messaging sources, plus approved previews. Profile views depend on DEC-040 and messaging on DEC-010/MSG-DEC. |

Production completion (PRO-006), role scope and persistence (DEC-005, G-06/DEC-047), and investment type/category bands (G-09/DEC-006, CONF-04) retain current decision status. Step 03.6 acceptance should verify a completed build, browser widths 360/390/430, device back/deep-link behavior, large fonts and safe areas, profile/photo/verification refresh, rapid switches between all roles, account changes, and offline retry, session restoration and logout using synthetic accounts.

## Step 03.6 closure evidence · 2026-12-06

**Implemented.** Protected Home, Profile and Account, server-confirmed workspace selection, Founder profile progress, Investor declared BDT preferences, Professional skills and work summaries, and role-specific profile and verification actions. The integration register above remains the boundary for future widgets. An authenticated response arriving after logout or another session change is rejected before it reaches the previous caller. Approved read replay after token rotation is retained.

**Automated.** Mobile suite 15 passed. Added controlled concurrent GET/HEAD and PATCH coverage for one refresh rotation, read-only replay and a delayed authenticated response after logout. Prior dashboard tests were executed again, including all three onboarding boundaries, workspace races, rejected account/membership snapshots, and loading and retry. Participant API suite 78 passed with the local integration flag enabled. Backend syntax check passed. The read-only Participant MySQL migration comparison found 16 applied entries, all matching repository checksums.

**Live integration.** The local Participant MySQL fixture exercised three-role signup, consent and duplicate handling, sign-in, persisted role/profile changes, supported photo/cover operations, session rotation and revocation, password change/reset and isolated OTP delivery. The suite writes synthetic fixture accounts in the designated local development DB. Live SMTP remains deferred. These HTTP/DB checks and mocked navigation tests do not establish a live browser save-and-return journey or physical-device acceptance.

**Build.** Mobile TypeScript, Expo lint and Git diff check passed. On SDK 58 and Node 24.14.1, `expo export --platform all --max-workers 1` completed with exit code 0 using offline mode. The ignored `apps/mobile/.expo/phase036-export` contains `index.html`, 15 web JS bundles, Android/iOS Hermes bundles and `metadata.json`. The long quiet period preceded platform bundle output; the same run completed artifact generation without package or configuration changes. Offline dependency check passed with Expo's offline validation caveat. Export is not native installation or device acceptance.

**Browser review.** Headless Chrome ran the exported Web app with synthetic intercepted API responses. Founder rendered at 360 px, Investor at 390 px and Skilled Professional at 430 px. Measured document width matched each viewport. Each run reached the dashboard from Sign In, opened the expected editor section (personal, investor or projects), returned to Home, and reached Profile and Account. Screenshots are in the ignored `apps/mobile/.expo/phase036-visual` directory. Review confirmed readable role headers, initials fallback, selected Home indicator and distinct dashboard content. The Professional dashboard needs vertical scrolling to reach verification. This exercise did not save data to a live API or verify native safe areas and large-font behavior.

**Owner acceptance.** Keep Phase 03 open until the review gates below are satisfied. On actual devices check 360/390/430 logical-pixel layouts or equivalent, large fonts, safe areas, Android Back, protected direct entry, active navigation, three-role switching in both directions, a second account, editor save and Home refresh, photos and verification, offline retry and logout during a request. Record the build or export identifier, the device/browser and the dated owner verdict. Phase 04 requires its own assignment.

## Step 03.7 · Participant Home design specification

The owner rejected the Phase 03.6 Home on Android because profile and account information dominated the dashboard. This specification preserves the complete functional target under DSH-001–005, BE-DSH-001–004, MOB-002/003 and MOB-100–104. The layout and navigation proposals below are for owner review. Existing decision statuses and module ownership apply.

### Read-only legacy comparison

Source files examined under the legacy project: `src/pages/{founder,investor,professional}/Dashboard.tsx` and `src/components/layout/AppShell.tsx`. The legacy desktop shell exposed role-specific links and a shorter set on mobile. The current Participant API registers auth, account, membership, profile/media and reference-data routes. Its schema catalogue also describes future domains, which require their own implementation and authorized read contracts.

| Role | Legacy Home and navigation | Functional Home in 03.7 | Gaps retained in the target |
|---|---|---|---|
| Founder | Active businesses, completed deals, funded milestones, verified reports, My Businesses/create, readiness, investor recommendations, Deal Rooms, activity/reviews, profile and next action. Navigation also exposed professional discovery, connections, milestones and reputation. | Founder brief from saved occupation, industry and experience, with an edit action. Profile progress and verification are secondary for established users. | Authorized Business list/create/manage, approved readiness, investor/professional discovery, connections, Deals, funding/milestones, reviews and activity. |
| Investor | Recommended startups, completed deals, funded milestones, simulated deployed amount, saved opportunities, active Deals, investment preferences, portfolio, reviews and next action. Navigation exposed Discovery, Saved, Connections, Deals, Portfolio and Reputation. | Declared budget and ticket preferences, preferences editor, supporting profile and verification. | Authorized individual recommendations, eligible opportunity actions, connections, Deals, saved items and financial portfolio under their own contracts, activity and reputation. |
| Professional | Opportunities, completed deals, delivered milestones, rating, recommendations, applications/engagements, active Deals, skills, next action and reviews. Navigation exposed Discovery, Applications, Connections, Deals and Reputation. | Expertise and availability, declared compensation, experience and project links, supporting profile and verification. | Eligible recommendations and matching, live applications and engagements, team memberships and tasks, Deals, delivery status, activity and reputation. |

The legacy Founder readiness values were status-based constants and its list was page-limited. Investor recommendation counts were based on the returned list. Some legacy errors became empty arrays, some Deal/application/saved sections were static, and some recommendation actions led to generic Discovery. None establishes an approved aggregate, an empty account or an item-specific route contract.

### Planned mobile composition and navigation

- **Founder:** Lead with owned-business work list and one contextual create/manage action. Place per-business readiness beside the relevant business once the calculation is approved. Follow with eligible investors/professionals and connections, then Deal Rooms and authorized funding/milestone summaries. Place activity, reputation and account readiness below current work.
- **Investor:** Lead with authorized recommended startups and item-level opportunity actions. Follow with current connections and Deal Rooms, then separately labelled simulated portfolio and recent activity. Keep declared preferences editable and clearly separate from money already deployed.
- **Skilled Professional:** Lead with eligible opportunities and application status. Follow with engagements, granted team context and assigned work when those sources exist, then Deal Rooms, recent activity and reputation. Keep expertise and declared availability as supporting context.
- **Navigation now:** Dashboard and Profile are primary. Account Settings lives in Profile, and workspace switching stays in the Home header. The Profile destination retains account and verification access even during profile data failure.
- **Navigation as modules become usable:** Consider Dashboard / Businesses / Discover / Profile for Founder, Dashboard / Discover / Portfolio / Profile for Investor, and Dashboard / Discover / Work / Profile for Professional. Work groups authorized applications, engagements and tasks. Use contextual Deal and connection routes first. Add a compact inbox or notification entry only after the relevant authorized screens and counts exist. Keep the list short and preserve deep-link guards independently of visibility.
- **Shared hierarchy:** Use a compact workspace header, an actionable primary work list, secondary summaries and supporting account details. Preserve the expanded onboarding checklist under 20%. Future widgets have independent loading/error/empty states, item-level destinations and scoped authorization checks. No future widget is shown as a false zero, fabricated preview or disabled shortcut in the functional app.

### Smallest proposed delivery adjustment

Keep the Phase 04 assignment boundary. When approved, deliver one vertical Founder slice first: genuine owned Business list, approved create/edit path, return-to-Home refresh and a real primary Dashboard work list. Add readiness only when its inputs and definition are settled. Reuse that delivery pattern in Phase 05 for Investor and Professional item-level Discovery, then Phase 06 for connections/applications and the remaining register in order. This gives each role a real next action early without accelerating Deals, finance, messaging or cross-party access policy. DEC-040, DEC-031, DEC-015/042, G-08, BR-DEC, MSG-DEC and the outstanding production profile/role decisions retain their existing status.

### Step 03.7 verification

Mobile 16/16 passed and Participant API 77 passed with one opt-in MySQL integration test skipped. TypeScript, Expo lint and Git diff check passed. Expo Web, Android and iOS export completed with exit code 0 under `apps/mobile/.expo/phase037-export`. Headless Chrome rendered that exported app using synthetic intercepted responses and captured Founder at 360 px, Investor at 390 px and Professional at 430 px with no document-width overflow. All three fixture journeys expanded the account disclosure, opened the expected role editor, returned to Dashboard and navigated through Profile to Account Settings and back. Screenshots are local under `apps/mobile/.expo/phase037-visual`. This run did not exercise live database saves or perform physical-device acceptance. The owner’s earlier Android rejection remains the reason for this redesign and needs a new owner verdict.

## Step 03.8 · Functional dashboard and separate target preview

The development-only design study at [phase038.html](../../apps/mobile/dev-previews/phase038.html) renders the three complete compositions using local synthetic fixtures and illustrative labels. Select the role with `?role=founder`, `?role=investor` or `?role=professional`. It is outside the Expo route tree and imports no authenticated data or live services. Its controls and future navigation are static design samples. The supplied attachment directory contained text only, so comparison against the referenced image remains open.

| Runtime role | Integrated today | Sections kept visible as unavailable | Minimum dependency before enabling |
|---|---|---|---|
| Founder | Session identity, owner profile/photo, founder background editor, completion/verification and existing role switcher | Business overview and owned list, recommendations, connections, Deals, funding, milestones/reports and reputation | Explicit Phase 04 authorization for owned Business list/detail and authorized create/update, with owner scope, validation, agreed draft behavior and return-to-dashboard refresh. Readiness needs its approved inputs/calculation; publication DEC-031 remains separate. |
| Investor | Owner profile/photo, declared BDT budget/range/category, preference editor, account readiness | Recommendations, Save, connections, Deals, simulated portfolio and reputation | Phase 05 authorized item-level Discovery first. Save and metric policy DEC-018/040; Deals require API-E-113 implementation and Phase 08 handoff, portfolio/funding require Phase 09 authorized read models. G-09/DEC-006, CONF-04 and PRO-003 remain pending where applicable. |
| Skilled Professional | Owner profile/photo, skills/proficiency, declared availability/compensation, experience/projects and corresponding editors | Recommendations, applications/engagements, teams/tasks, Deals/milestones and reputation | Phase 05 Discovery and Phase 06 applications/disclosure with item-level access. Phase 07 grants and task source, then Phase 08 deals/milestones. Never expose pre-NDA fields or owner-only portfolio records to the wrong audience. |

The source/approval mapping in the 03.5 register remains authoritative alongside DSH-001–005, BE-DSH-001–004, MOB-020, MOB-100–104, SEC-007 and AC-001/034/035. Shared activity, reviews, messaging and notifications need approved events and access under Phase 10 and the applicable messaging and metrics decisions. Runtime navigation stays Dashboard/Profile with Account Settings in Profile until real destinations exist. Onboarding below 20% continues to show the approved demo checklist before other dashboard sections. This phase does not authorize Phase 04 or close the outstanding Dashboard scope.

**Verification evidence.** Mobile 17/17 and Participant API 78/78 passed, including the opt-in local MySQL test. TypeScript, Expo lint and Git diff check passed. Expo Web, Android and iOS export finished successfully under `apps/mobile/.expo/phase038-export`. Headless Chrome captured nine static full-composition images and nine full-content runtime images across 360, 390 and 430 logical pixels, with document-width checks. Runtime images used the exported app against the real Participant API and local MySQL. Three synthetic QA accounts were registered, signed in, updated through the profile API and rendered in their own role. In each case the existing role editor opened and returned to Home. Neither production data nor a mocked API response was used for the runtime images. Artifacts remain under ignored `apps/mobile/.expo/phase038-visual`. Physical Android acceptance and comparison with the missing reference image remain open.

### Owner-approved reference follow-up · Phase 03.8

The three supplied references use compact identity headers, clear overview values, a compact action grid and work lists below. Apply those principles using Vault Ventures cream, evergreen and restrained gold. The Founder overview now leads with the persisted occupation/industry and existing background/experience actions. Investor keeps declared budget and range prominent and separates its preferences action. Professional groups details, experience and projects into real editor shortcuts and keeps actual experience and project summaries separate. The existing onboarding and compact account-readiness behavior remains. Notification badges, recommendation scores, revenue, wallet values and returns from illustrative references have no runtime representation.

The isolated development study gives actionable sections more room by limiting top-level Founder and Investor metrics and placing funding/reporting in the appropriate below-the-fold sections. Business, matching, applications, authorized deals and finance remain outside current runtime coverage. The previously documented dependencies and approvals still govern each widget. Phase 04 and owner acceptance remain separate gates.

**Reference follow-up verification (2026-12-06).** Mobile 17/17 and Participant API 78/78 passed, including opt-in integration against the designated local MySQL database. TypeScript and Expo lint passed. The resumed worktree inspection and whitespace check passed. Expo Web, Android and iOS export exited successfully into `apps/mobile/.expo/phase038-reference-export`. Headless Chrome captured 18 full-content screenshots at 360, 390 and 430 logical pixels in `apps/mobile/.expo/phase038-reference-visual`. Preview captures use isolated synthetic data. Runtime captures use the actual exported app, Participant API and three separate synthetic QA accounts persisted in MySQL. Each role signed in, opened all of its supported quick-action editors and returned to Home, then expanded account readiness. The approved references informed compact headers, overview hierarchy and actionable grids. Full operational metrics and work lists still await their authorized domain sources. Native installation, physical-device acceptance and owner approval remain unverified.

## Step 03.9 · Native dashboard correction

The actual Dashboard now has individual role headings with compact unavailable states. Native sections can render loading, retry, authorized rows and confirmed empty results independently. A row can receive a permitted logo and item action when its domain supplies them. Discovery uses a wrapping card layout, summaries use tiles, work sections use list rows, and activity uses event markers. The unavailable state mounts no item or action and contains no synthetic figures. The separate HTML study is historical and does not provide evidence for this step.

Each role opens with the same avatar placement, an evergreen overview and vector-style quick-action icons built from native views. Founder uses saved occupation and industry, Investor uses declared budget and preferences, and Professional uses declared availability and compensation with a UTC-formatted date and owner-only expertise/project content. Onboarding retains the server-defined demo threshold. Profile and verification sit below the normal work sections. The narrow header uses a compact Professional label with the full role name in its accessibility label.

### Consolidated dependency and approval matrix

The Participant migration directory currently ends at profile/experience/portfolio support, and the running API registers auth, account, roles, profile/media and reference data. The following DB and API identifiers are design catalogue entries. The corresponding executable migrations, Participant services and mobile routes are absent in this branch. Each row identifies the minimum implementation before showing real values or enabling navigation.

A read-only local MySQL inventory confirmed 23 tables for account/session, consent/OTP and profile/catalog/media/experience/project data plus the migration ledger. It found no Business, matching, application, Deal, financial, task, messaging or notification table on the designated Participant database.

| Native sections and future destination | Catalogue prerequisites | Minimum implementation and approval |
|---|---|---|
| Founder My Businesses, business metrics, Businesses tab | M06, E021/E022; API-E-019–022 cover create/detail/edit/sections | Assign Phase 04. Implement owner-scoped Business persistence and list contract, draft create/read/update validation, and list/detail/editor screens. Use a separate authorized aggregate for counts. Confirm pending required draft fields. Publication remains DEC-031. |
| Founder Business readiness | M07, E027–030; API-E-030 | Authorized assessment read and detail screen based on approved inputs and weights, with unknown/incomplete state. DEC-015/042 and Business source must be settled before scoring. |
| Recommendations for all roles, Discover tab | E021/E009 teaser source; API-E-028/029/031; persisted E031/E032 conditional | Assign Phase 05. Implement published teaser list/detail, eligible role-specific ranking and disclosed fields, individual routes. Confirm DEC-015/042. Preserve confidentiality, and keep recommendation counts separate from paginated rows. |
| Saved opportunities, connections, applications and engagements | E065/E066 conditional Save; API-E-047/048 and E033/E035 interest/connection; API-E-049/050 and E036–039 disclosure | Assign Phases 05–06 for scoped lists and item actions/screens, with current party checks and NDA/tier restrictions. DEC-018/040 gate Save; G-08 gates conversion to Deals. Application/engagement status needs its authorized source and transition contract. |
| Professional Workspace/tasks and Work tab | MP1 E070–075; API-E-032–042 conditional | Assign Phase 07. Implement membership/invitations, exact grants and task reads, revocation checks and a grouped Work screen. G-07 and BR-DEC gate this scope. |
| Deals, milestone progress, funding and reports; Investor Portfolio tab | M09 E040–048, API-E-113 and E072; Finance E054–062, API-E-084 | Coordinate Phase 08 with Faiza for core-party list/detail and milestone read; delegated mode needs MP1/MP2 and current grants. Phase 09 supplies authorized simulated finance summaries and Portfolio screen. G-08, DEC-040 and finance decisions govern the relevant metrics. |
| Recent activity/reputation and future Messages/notifications entry | E049–052; API-E-086/087 and E090/091; Unified Messages API-E-062–069 conditional | Assign Phase 10. Provide authorized event/reputation reads and item destinations. Messaging requires current conversation access, DEC-010/MSG-DEC and release allocation. No notification badge or unread counter is enabled yet. |

Dashboard and Profile are the active primary destinations. Account Settings remains in Profile. No additional authorization is needed for the current native presentation. Owner approval remains required before starting any cross-phase prerequisite above. Physical-device acceptance is separate.

**Verification.** Mobile 17/17 passed after correcting a mock assertion for the updated Home component tree. Participant API 78/78 passed, including the opt-in local MySQL integration. TypeScript, Expo lint and whitespace check passed. Web, Android and iOS export completed in `apps/mobile/.expo/phase039-export`. Chrome rendered the exported actual app with three separate synthetic QA accounts and real API/MySQL at 360, 390 and 430 logical pixels. All nine captures had matching document and viewport widths. The Professional selector and brand stayed on one line at 360 px. All six supported quick actions reached their editors and returned to Dashboard; account readiness disclosure rendered afterward. Full-content app screenshots are under `apps/mobile/.expo/phase039-visual`. No separate preview was captured for this step. Native installation and physical-device approval remain unverified.
