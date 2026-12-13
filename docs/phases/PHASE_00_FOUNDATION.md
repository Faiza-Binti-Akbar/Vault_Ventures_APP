# Phase 00 — Project Foundation & Design System

Vault Ventures Mobile App · PARTIALLY IMPLEMENTED

## 1. Agent Role

Act as senior product/mobile, backend, database, UX and QA engineer. Alvi leads Participant delivery; coordinate Faiza-owned surfaces wherever this phase consumes them.

## 2. Authoritative Sources

Apply [Master Development Prompt](../MASTER_DEVELOPMENT_PROMPT.md). Read [DECISIONS 2_REV6.md](../DECISIONS%202_REV6.md), [Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md](../Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md), [Backend_Functional_Specification.md](../Backend_Functional_Specification.md), [API_Contract.md](../API_Contract.md), [Database_Design.md](../Database_Design.md), [Testing_Specification.md](../Testing_Specification.md). The IDs below point to source contracts, including provisional entries.

## 3. Phase Objective

Provide a coherent app shell and reusable interaction language for all roles.

## 4. Current Project State and Prerequisites

PARTIALLY IMPLEMENTED. Expo Router entry, theme, shared form components, Express health and migration tooling exist.

Dependency context: Existing repository, current ownership and explicit phase assignment. Earlier phases supply interfaces; bring integration gaps to the owner without quietly expanding scope.

## 5. Existing Implementation Inspection

Compare the screens below with Expo routes, services, Express route mounts, repository queries, SQL and tests. For each approved journey identify existing, partial, missing, defective and unverified pieces. Reuse working contracts or record a compatibility-safe change. Expo Router entry, theme, shared form components, Express health and migration tooling exist.

## 6. Targeted Legacy Audit

Use the current specifications first. If the following workflow has a missing field or transition, record the exact question and inspect only its historical documents/code if available: Cold start → hydration → authorized destination; offline → recoverable retry. Prove no flash of protected UI and no sign-out on transient failure. Treat findings as historical evidence and record inaccessible sources or contradictions.

## 7. Detailed Feature Scope

FEAT-032, FEAT-033.

Cold start → hydration → authorized destination; offline → recoverable retry. Prove no flash of protected UI and no sign-out on transient failure.

Use the source requirement index below to cover sourced details and to separate approval-dependent variants.

## 8. Explicitly Out of Scope

Architecture and shared components only; later feature screens stay in their phases.

## 9. User Stories

A new user opens the app and understands the next action; an authenticated user sees a stable route during session hydration.

## 10. Functional Requirements

Support splash, welcome shell, protected layout, offline/retry shell, component state inventory..

Mobile requirement families or explicit IDs: ARC MOB OBJ SCP SEC PRV. Backend families: BE-GEN, BE-CLI, BE-NFR, BE-SEC, BE-AUD, BE-REF. For each sourced requirement capture actor, precondition, expected transition and negative case. A conditional row stays pending until its decision is recorded.

## 11. Required Fields and Data Requirements

Reuse health, API middleware, pool and migration ledger. No new domain tables required by this phase. Track normalized response and environment conventions.

## 12. User Workflows

Cold start → hydration → authorized destination; offline → recoverable retry. Prove no flash of protected UI and no sign-out on transient failure.

## 13. Business Rules

Pin the baseline from lockfiles and keep runtime secrets out of public Expo configuration.

## 14. Screen Inventory

Splash, welcome shell, protected layout, offline/retry shell, component state inventory.

## 15. Detailed UI/UX Requirements

Define typography hierarchy, color and spacing tokens, touch targets, focus and screen-reader semantics. Exercise keyboard avoidance and safe areas with small screens and large text.

## 16. Components and Interactions

Reuse common controls where they fit. For splash, welcome shell, protected layout, offline/retry shell, component state inventory., define visible primary/secondary actions, disabled and busy states, confirmation for consequential writes, focus return after dialogs and preservation of drafts where safe. Every rendered action must have an approved functional path.

## 17. Database Entities, Relationships and Migrations

Catalogue references: DB-E009, DB-E053, DB-E069

Reuse health, API middleware, pool and migration ledger. No new domain tables required by this phase. Track normalized response and environment conventions. Review FK cardinality, nullability, uniqueness, referential actions, indexes for access predicates, rollback/recovery readiness and immutable applied checksums.

## 18. Backend Architecture

Implement behavior in the relevant service and repository behind existing Express routing and error handling. Keep authorization and validation near the operation. Pin the baseline from lockfiles and keep runtime secrets out of public Expo configuration. Use transactions for consistency across related writes and test partial failure.

## 19. API Requirements

Catalogue: No dedicated catalogue entry identified; reuse approved dependencies.

Map each screen action to an existing route or an approved contract. Compare role context, request/response projection, error/status, pagination and concurrency with the catalogue and existing runtime. Treat Admin entries as Faiza-owned integration contracts. Missing endpoint/data definitions are gaps, not permission to invent a contract.

## 20. Authentication and Authorization

Use current authenticated principal, account state and applicable active role. Pin the baseline from lockfiles and keep runtime secrets out of public Expo configuration. Verify caller identity from the session, and cover allowed and denied paths with distinct principals.

## 21. Routing and State Management

Use Expo Router; protect routes during session hydration and on direct entry. Keep domain data outside route files, isolate cache and mutations by principal and role, and invalidate dependent views after successful writes. Restore back-navigation context without displaying stale or unauthorized data.

## 22. Validation and Error Handling

Validate sourced field constraints and action eligibility in the service. Show field-level guidance for validation, safe recovery for network failures and an explicit refresh/review path for stale data. Prevent duplicate submission without relying on the client for correctness. Pin the baseline from lockfiles and keep runtime secrets out of public Expo configuration.

## 23. Security and Privacy

Pin the baseline from lockfiles and keep runtime secrets out of public Expo configuration. Minimize response fields and logs; keep protected identifiers, file locations and credentials out of diagnostics and notifications. Apply approved audit rules and test access after revocation.

## 24. Loading, Empty, Error and Success States

For splash, welcome shell, protected layout, offline/retry shell, component state inventory., show loading without implying empty data; explain meaningful empty/locked states; preserve safe entries on retryable errors; confirm success only after server acknowledgment and refresh dependent views.

## 25. Accessibility and Mobile Behavior

Test screen-reader labels, logical focus order, enlarged text, contrast, touch targets, visible keyboard actions and safe-area layout. Verify that changing system settings or network connectivity does not trap the user mid-flow.

## 26. Integration Requirements

Demonstrate Cold start → hydration → authorized destination; offline → recoverable retry. Prove no flash of protected UI and no sign-out on transient failure. Record actual mobile/API/database round-trip evidence where the phase writes data and test the downstream authorized projection.

## 27. Testing Requirements

Trace TS-UI-001..009. Run happy path, invalid input, forbidden/account isolation and retry/concurrency checks relevant to this phase. Use synthetic fixtures; identify mock, real database and physical device evidence separately.

## 28. Build Verification

Run relevant backend unit/API tests, syntax, mobile lint/typecheck and build verification with the approved target. Compare fresh and existing database paths if migrations change. Report actual commands, outputs and blockers.

## 29. Physical Mobile Testing Checklist

Cold-launch signed out and signed in; toggle connectivity during hydration; check large text and focus order.

## 30. Acceptance Criteria

Foundation tokens, route behavior and reusable states agree across the sampled screens. Repeat the negative path and document the expected refusal or recovery. Record acceptance by requirement and screen.

## 31. Definition of Done

All approved journeys work end to end with the specified UI states, durable data where applicable, authorization, automated checks, device evidence and explicit owner acceptance. Record residual conditional scope and its gate.

## 32. Dependencies and Pending Decisions

G-02, OD-06, DEC-049, DEC-050, DEC-051. Re-read the Decision Register when the phase is assigned. Do not widen scope or enable a dependent branch while its required decision remains pending.

## 33. Git and Documentation

Follow the scoped branch, stage only intended phase files after review and preserve prior work. Update the roadmap/evidence after acceptance. Obtain applicable Git authorization; follow the shared migration governance.

## 34. Final Implementation Report

Report scope and requirement IDs, screens/routes/schema, affected files, migrations and ledger evidence, exact commands, test/build/device outcomes, known limitations, next approval and Git state.

## 35. Owner Approval Gate

Owner reviews this phase on a physical mobile device against the checklist and acceptance criteria. Resolve blocking issues within the phase, record explicit owner acceptance and wait for the next assignment.

## Mobile requirement index

- `OBJ-001`
- `OBJ-002`
- `OBJ-003`
- `OBJ-004`
- `OBJ-005`
- `OBJ-006`
- `OBJ-007`
- `OBJ-008`
- `SCP-001`
- `SCP-002`
- `SCP-002-A`
- `SCP-003`
- `SCP-004`
- `SCP-010`
- `SCP-011`
- `SCP-012`
- `SCP-013`
- `SCP-014`
- `ARC-020`
- `ARC-021`
- `ARC-001`
- `ARC-002`
- `ARC-003`
- `ARC-004`
- `ARC-005`
- `ARC-006`
- `ARC-007`
- `ARC-008`
- `ARC-009`
- `ARC-010`
- `ARC-011`
- `ARC-012`
- `ARC-013`
- `ARC-006-C1`
- `ARC-006-C2`
- `ARC-006-C3`
- `ARC-006-C4`
- `ARC-006-C5`
- `ARC-006-C6`
- `ARC-006-C7`
- `ARC-006-C8`
- `ARC-022`
- `ARC-023`
- `ARC-024`
- `ARC-025`
- `ARC-026`
- `ARC-027`
