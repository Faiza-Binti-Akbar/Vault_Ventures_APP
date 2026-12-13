# Phase 11 — Final Integration, Quality Assurance & Release Readiness

Vault Ventures Mobile App · NOT STARTED

## 1. Agent Role

Act as senior product/mobile, backend, database, UX and QA engineer. Alvi leads Participant delivery; coordinate Faiza-owned surfaces wherever this phase consumes them.

## 2. Authoritative Sources

Apply [Master Development Prompt](../MASTER_DEVELOPMENT_PROMPT.md). Read [DECISIONS 2_REV6.md](../DECISIONS%202_REV6.md), [Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md](../Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md), [Backend_Functional_Specification.md](../Backend_Functional_Specification.md), [API_Contract.md](../API_Contract.md), [Database_Design.md](../Database_Design.md), [Testing_Specification.md](../Testing_Specification.md), [Admin_Dashboard_Specification.md](../Admin_Dashboard_Specification.md). The IDs below point to source contracts, including provisional entries.

## 3. Phase Objective

Demonstrate coherent release behavior on devices and at shared integration boundaries.

## 4. Current Project State and Prerequisites

NOT STARTED. Requires acceptance evidence for approved phase scope and supported build/release decisions.

Dependency context: [Phase 00](PHASE_00_FOUNDATION.md), [Phase 01](PHASE_01_AUTHENTICATION.md), [Phase 02](PHASE_02_PROFILE_VERIFICATION.md), [Phase 03](PHASE_03_HOME_DASHBOARD.md), [Phase 04](PHASE_04_BUSINESS_MANAGEMENT.md), [Phase 05](PHASE_05_DISCOVERY_AI_MATCHING.md), [Phase 06](PHASE_06_CONNECTION_DISCLOSURE.md), [Phase 07](PHASE_07_TEAM_PERMISSIONS.md), [Phase 08](PHASE_08_DEAL_INVESTMENT.md), [Phase 09](PHASE_09_FINANCE_PORTFOLIO.md), [Phase 10](PHASE_10_COMMUNICATION_TRUST_PREMIUM.md) Earlier phases supply interfaces; bring integration gaps to the owner without quietly expanding scope.

## 5. Existing Implementation Inspection

Compare the screens below with Expo routes, services, Express route mounts, repository queries, SQL and tests. For each approved journey identify existing, partial, missing, defective and unverified pieces. Reuse working contracts or record a compatibility-safe change. Requires acceptance evidence for approved phase scope and supported build/release decisions.

## 6. Targeted Legacy Audit

Use the current specifications first. If the following workflow has a missing field or transition, record the exact question and inspect only its historical documents/code if available: Run approved UAT across roles and Admin integration, negative authorization, regression, build and performance checks. Record device/OS, commit/build, commands and owner sign-off. Treat findings as historical evidence and record inaccessible sources or contradictions.

## 7. Detailed Feature Scope

FEAT-031.

Run approved UAT across roles and Admin integration, negative authorization, regression, build and performance checks. Record device/OS, commit/build, commands and owner sign-off.

Use the source requirement index below to cover sourced details and to separate approval-dependent variants.

## 8. Explicitly Out of Scope

No expansion of release scope, automatic deployment or merge.

## 9. User Stories

The owner can exercise supported cross-role journeys on a release candidate and verify evidence for each requirement.

## 10. Functional Requirements

Support end-to-end navigation, build/install, device accessibility, repaired empty/denied/retry flows across approved screens..

Mobile requirement families or explicit IDs: REL ADM AC NFR LOAD PERF ROL-001 ROL-006 ROL-007. Backend families: BE-ADM, BE-TST, BE-AC. For each sourced requirement capture actor, precondition, expected transition and negative case. A conditional row stays pending until its decision is recorded.

## 11. Required Fields and Data Requirements

Compare actual ledger/constraints with approved manifest, rehearse recovery in an authorized isolated target and verify contracts. No automatic production schema changes.

## 12. User Workflows

Run approved UAT across roles and Admin integration, negative authorization, regression, build and performance checks. Record device/OS, commit/build, commands and owner sign-off.

## 13. Business Rules

Collect synthetic, redacted evidence and exercise negative access across owner, member, outsider and Admin roles.

## 14. Screen Inventory

End-to-end navigation, build/install, device accessibility, repaired empty/denied/retry flows across approved screens.

## 15. Detailed UI/UX Requirements

Review consistency, long text and font scaling, keyboard/safe areas, low bandwidth, error recovery, contrast and interactions on supported device classes.

## 16. Components and Interactions

Reuse common controls where they fit. For end-to-end navigation, build/install, device accessibility, repaired empty/denied/retry flows across approved screens., define visible primary/secondary actions, disabled and busy states, confirmation for consequential writes, focus return after dialogs and preservation of drafts where safe. Every rendered action must have an approved functional path.

## 17. Database Entities, Relationships and Migrations

Catalogue references: DB-E003, DB-E068

Compare actual ledger/constraints with approved manifest, rehearse recovery in an authorized isolated target and verify contracts. No automatic production schema changes. Review FK cardinality, nullability, uniqueness, referential actions, indexes for access predicates, rollback/recovery readiness and immutable applied checksums.

## 18. Backend Architecture

Implement behavior in the relevant service and repository behind existing Express routing and error handling. Keep authorization and validation near the operation. Collect synthetic, redacted evidence and exercise negative access across owner, member, outsider and Admin roles. Use transactions for consistency across related writes and test partial failure.

## 19. API Requirements

Catalogue: API-E-093–API-E-094, API-E-099–API-E-101, API-E-106–API-E-112

Map each screen action to an existing route or an approved contract. Compare role context, request/response projection, error/status, pagination and concurrency with the catalogue and existing runtime. Treat Admin entries as Faiza-owned integration contracts. Missing endpoint/data definitions are gaps, not permission to invent a contract.

## 20. Authentication and Authorization

Use current authenticated principal, account state and applicable active role. Collect synthetic, redacted evidence and exercise negative access across owner, member, outsider and Admin roles. Verify caller identity from the session, and cover allowed and denied paths with distinct principals.

## 21. Routing and State Management

Use Expo Router; protect routes during session hydration and on direct entry. Keep domain data outside route files, isolate cache and mutations by principal and role, and invalidate dependent views after successful writes. Restore back-navigation context without displaying stale or unauthorized data.

## 22. Validation and Error Handling

Validate sourced field constraints and action eligibility in the service. Show field-level guidance for validation, safe recovery for network failures and an explicit refresh/review path for stale data. Prevent duplicate submission without relying on the client for correctness. Collect synthetic, redacted evidence and exercise negative access across owner, member, outsider and Admin roles.

## 23. Security and Privacy

Collect synthetic, redacted evidence and exercise negative access across owner, member, outsider and Admin roles. Minimize response fields and logs; keep protected identifiers, file locations and credentials out of diagnostics and notifications. Apply approved audit rules and test access after revocation.

## 24. Loading, Empty, Error and Success States

For end-to-end navigation, build/install, device accessibility, repaired empty/denied/retry flows across approved screens., show loading without implying empty data; explain meaningful empty/locked states; preserve safe entries on retryable errors; confirm success only after server acknowledgment and refresh dependent views.

## 25. Accessibility and Mobile Behavior

Test screen-reader labels, logical focus order, enlarged text, contrast, touch targets, visible keyboard actions and safe-area layout. Verify that changing system settings or network connectivity does not trap the user mid-flow.

## 26. Integration Requirements

Demonstrate Run approved UAT across roles and Admin integration, negative authorization, regression, build and performance checks. Record device/OS, commit/build, commands and owner sign-off. Record actual mobile/API/database round-trip evidence where the phase writes data and test the downstream authorized projection.

## 27. Testing Requirements

Trace TS-UAT-001..010; TS-SEC; TS-PERF. Run happy path, invalid input, forbidden/account isolation and retry/concurrency checks relevant to this phase. Use synthetic fixtures; identify mock, real database and physical device evidence separately.

## 28. Build Verification

Run relevant backend unit/API tests, syntax, mobile lint/typecheck and build verification with the approved target. Compare fresh and existing database paths if migrations change. Report actual commands, outputs and blockers.

## 29. Physical Mobile Testing Checklist

Run the signed-off role journey matrix on physical devices, repeat with offline/relaunch and record build ID and defects.

## 30. Acceptance Criteria

All approved end-to-end, build, security, accessibility and device evidence is linked to owner sign-off. Repeat the negative path and document the expected refusal or recovery. Record acceptance by requirement and screen.

## 31. Definition of Done

All approved journeys work end to end with the specified UI states, durable data where applicable, authorization, automated checks, device evidence and explicit owner acceptance. Record residual conditional scope and its gate.

## 32. Dependencies and Pending Decisions

G-07, G-10, DEC-025, DEC-048..051, OD-10. Re-read the Decision Register when the phase is assigned. Do not widen scope or enable a dependent branch while its required decision remains pending.

## 33. Git and Documentation

Follow the scoped branch, stage only intended phase files after review and preserve prior work. Update the roadmap/evidence after acceptance. Obtain applicable Git authorization; follow the shared migration governance.

## 34. Final Implementation Report

Report scope and requirement IDs, screens/routes/schema, affected files, migrations and ledger evidence, exact commands, test/build/device outcomes, known limitations, next approval and Git state.

## 35. Owner Approval Gate

Owner reviews this phase on a physical mobile device against the checklist and acceptance criteria. Resolve blocking issues within the phase, record explicit owner acceptance and wait for the next assignment.

## Mobile requirement index

- `REL-001`
- `REL-002`
- `REL-003`
- `REL-004`
- `ROL-001`
- `ROL-006`
- `ROL-007`
- `ADM-001`
- `ADM-002`
- `ADM-003`
- `ADM-004`
- `ADM-005`
- `ADM-006`
- `ADM-007`
- `AC-006`
- `AC-007`
- `AC-008`
- `AC-009`
- `AC-010`
- `AC-011`
- `AC-012`
- `AC-013`
- `AC-014`
- `AC-015`
- `AC-016`
- `AC-017`
- `AC-018`
- `AC-019`
- `AC-020`
- `AC-021`
- `AC-022`
- `AC-023`
- `AC-024`
- `AC-025`
- `AC-026`
- `AC-027`
- `AC-028`
- `AC-029`
- `AC-030`
- `AC-031`
- `AC-032`
- `AC-033`
- `AC-034`
- `AC-035`
- `AC-036`
- `AC-037`
- `AC-038`
- `AC-039`
- `AC-040`
- `AC-041`
- `AC-042`
