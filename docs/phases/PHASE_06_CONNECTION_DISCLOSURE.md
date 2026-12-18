# Phase 06 — Connections, Applications & Staged Disclosure

Vault Ventures Mobile App · NOT STARTED

## 1. Agent Role

Act as senior product/mobile, backend, database, UX and QA engineer. Alvi leads Participant delivery; coordinate Faiza-owned surfaces wherever this phase consumes them.

## 2. Authoritative Sources

Apply [Master Development Prompt](../MASTER_DEVELOPMENT_PROMPT.md). Read [DECISIONS 2_REV6.md](../DECISIONS%202_REV6.md), [Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md](../Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md), [Backend_Functional_Specification.md](../Backend_Functional_Specification.md), [API_Contract.md](../API_Contract.md), [Database_Design.md](../Database_Design.md), [Testing_Specification.md](../Testing_Specification.md). The IDs below point to source contracts, including provisional entries.

## 3. Phase Objective

Turn eligible interest into traceable relationships with server-controlled disclosure.

## 4. Current Project State and Prerequisites

NOT STARTED. Requires published Businesses, identity tiers and authorized protected files.

Dependency context: [Phase 02](PHASE_02_PROFILE_VERIFICATION.md), [Phase 04](PHASE_04_BUSINESS_MANAGEMENT.md), [Phase 05](PHASE_05_DISCOVERY_AI_MATCHING.md) Earlier phases supply interfaces; bring integration gaps to the owner without quietly expanding scope.

## 5. Existing Implementation Inspection

Compare the screens below with Expo routes, services, Express route mounts, repository queries, SQL and tests. For each approved journey identify existing, partial, missing, defective and unverified pieces. Reuse working contracts or record a compatibility-safe change. Requires published Businesses, identity tiers and authorized protected files.

## 6. Targeted Legacy Audit

Use the current specifications first. If the following workflow has a missing field or transition, record the exact question and inspect only its historical documents/code if available: Interest/application → approved response and relationship sequence → version-bound acceptance → Tier 1 plus mutual NDA for Stage 3 → explicit Founder Stage 4. Confirm eligibility with Phase 08 before implementing transitions. Treat findings as historical evidence and record inaccessible sources or contradictions.

## 7. Detailed Feature Scope

FEAT-015–FEAT-017.

Interest/application → approved response and relationship sequence → version-bound acceptance → Tier 1 plus mutual NDA for Stage 3 → explicit Founder Stage 4. Confirm eligibility with Phase 08 before implementing transitions.

Use the source requirement index below to cover sourced details and to separate approval-dependent variants.

## 8. Explicitly Out of Scope

No Deal creation implementation or implicit acceptance through chat; no global disclosure stage.

## 9. User Stories

A participant can track an application or interest; each party knows the exact next condition for protected access.

## 10. Functional Requirements

Support interest/application inbox and detail, connection list, four-stage progress, NDA viewer/acceptance, protected document list..

Mobile requirement families or explicit IDs: CON DIS ROL-004 ROL-005. Backend families: BE-INT, BE-DIS. For each sourced requirement capture actor, precondition, expected transition and negative case. A conditional row stays pending until its decision is recorded.

## 11. Required Fields and Data Requirements

Model interest/application/connection uniqueness, Business-viewer disclosure relationship, immutable NDA version responses and stage events. Scope protected-file access and safe audit metadata.

## 12. User Workflows

Interest/application → approved response and relationship sequence → version-bound acceptance → Tier 1 plus mutual NDA for Stage 3 → explicit Founder Stage 4. Confirm eligibility with Phase 08 before implementing transitions.

## 13. Business Rules

Evaluate tier, relationship, NDA version and stage on every protected read.

## 14. Screen Inventory

Interest/application inbox and detail, connection list, four-stage progress, NDA viewer/acceptance, protected document list.

## 15. Detailed UI/UX Requirements

Explain locked access without leaking content, record version being accepted, separate informational prompts from formal confirmation.

## 16. Components and Interactions

Reuse common controls where they fit. For interest/application inbox and detail, connection list, four-stage progress, NDA viewer/acceptance, protected document list., define visible primary/secondary actions, disabled and busy states, confirmation for consequential writes, focus return after dialogs and preservation of drafts where safe. Every rendered action must have an approved functional path.

## 17. Database Entities, Relationships and Migrations

Catalogue references: DB-E033–DB-E039

Model interest/application/connection uniqueness, Business-viewer disclosure relationship, immutable NDA version responses and stage events. Scope protected-file access and safe audit metadata. Review FK cardinality, nullability, uniqueness, referential actions, indexes for access predicates, rollback/recovery readiness and immutable applied checksums.

## 18. Backend Architecture

Implement behavior in the relevant service and repository behind existing Express routing and error handling. Keep authorization and validation near the operation. Evaluate tier, relationship, NDA version and stage on every protected read. Use transactions for consistency across related writes and test partial failure.

## 19. API Requirements

Catalogue: API-E-045–API-E-050

Map each screen action to an existing route or an approved contract. Compare role context, request/response projection, error/status, pagination and concurrency with the catalogue and existing runtime. Treat Admin entries as Faiza-owned integration contracts. Missing endpoint/data definitions are gaps, not permission to invent a contract.

## 20. Authentication and Authorization

Use current authenticated principal, account state and applicable active role. Evaluate tier, relationship, NDA version and stage on every protected read. Verify caller identity from the session, and cover allowed and denied paths with distinct principals.

## 21. Routing and State Management

Use Expo Router; protect routes during session hydration and on direct entry. Keep domain data outside route files, isolate cache and mutations by principal and role, and invalidate dependent views after successful writes. Restore back-navigation context without displaying stale or unauthorized data.

## 22. Validation and Error Handling

Validate sourced field constraints and action eligibility in the service. Show field-level guidance for validation, safe recovery for network failures and an explicit refresh/review path for stale data. Prevent duplicate submission without relying on the client for correctness. Evaluate tier, relationship, NDA version and stage on every protected read.

## 23. Security and Privacy

Evaluate tier, relationship, NDA version and stage on every protected read. Minimize response fields and logs; keep protected identifiers, file locations and credentials out of diagnostics and notifications. Apply approved audit rules and test access after revocation.

## 24. Loading, Empty, Error and Success States

For interest/application inbox and detail, connection list, four-stage progress, NDA viewer/acceptance, protected document list., show loading without implying empty data; explain meaningful empty/locked states; preserve safe entries on retryable errors; confirm success only after server acknowledgment and refresh dependent views.

## 25. Accessibility and Mobile Behavior

Test screen-reader labels, logical focus order, enlarged text, contrast, touch targets, visible keyboard actions and safe-area layout. Verify that changing system settings or network connectivity does not trap the user mid-flow.

## 26. Integration Requirements

Demonstrate Interest/application → approved response and relationship sequence → version-bound acceptance → Tier 1 plus mutual NDA for Stage 3 → explicit Founder Stage 4. Confirm eligibility with Phase 08 before implementing transitions. Record actual mobile/API/database round-trip evidence where the phase writes data and test the downstream authorized projection.

## 27. Testing Requirements

Trace TS-TC-023..025,028,033. Run happy path, invalid input, forbidden/account isolation and retry/concurrency checks relevant to this phase. Use synthetic fixtures; identify mock, real database and physical device evidence separately.

## 28. Build Verification

Run relevant backend unit/API tests, syntax, mobile lint/typecheck and build verification with the approved target. Compare fresh and existing database paths if migrations change. Report actual commands, outputs and blockers.

## 29. Physical Mobile Testing Checklist

Use two synthetic parties, open interest and NDA flows, confirm exact version, test Tier 0 denial and Founder-only advancement.

## 30. Acceptance Criteria

Protected content remains locked until every required relationship, tier and NDA condition holds. Repeat the negative path and document the expected refusal or recovery. Record acceptance by requirement and screen.

## 31. Definition of Done

All approved journeys work end to end with the specified UI states, durable data where applicable, authorization, automated checks, device evidence and explicit owner acceptance. Record residual conditional scope and its gate.

## 32. Dependencies and Pending Decisions

G-08, DEC-017, DEC-016, OD-05, NDA template text. Re-read the Decision Register when the phase is assigned. Do not widen scope or enable a dependent branch while its required decision remains pending.

## 33. Git and Documentation

Follow the scoped branch, stage only intended phase files after review and preserve prior work. Update the roadmap/evidence after acceptance. Obtain applicable Git authorization; follow the shared migration governance.

## 34. Final Implementation Report

Report scope and requirement IDs, screens/routes/schema, affected files, migrations and ledger evidence, exact commands, test/build/device outcomes, known limitations, next approval and Git state.

## 35. Owner Approval Gate

Owner reviews this phase on a physical mobile device against the checklist and acceptance criteria. Resolve blocking issues within the phase, record explicit owner acceptance and wait for the next assignment.

## Mobile requirement index

- `ROL-004`
- `ROL-005`
- `DIS-001`
- `DIS-002`
- `DIS-003`
- `DIS-004`
- `DIS-005`
- `DIS-006`
- `DIS-007`
- `DIS-008`
- `DIS-009`
- `DIS-010`
- `DIS-011`
- `DIS-012`
- `DIS-013`
- `DIS-014`
- `DIS-015`
- `DIS-016`
- `CON-001`
- `CON-002`
- `CON-003`
- `CON-004`
- `CON-005`


## Phase 06.5 implementation contract ? 2026-12-17

Participant document access reuses Phase 04 Business file entities and immutable versions: Pitch Deck is Stage 3; Business Plan is Stage 4, which preserves separately valid lower-stage access. Viewer requests dynamically recheck exact Connection, role, publication/projection, Stage 2 grant, bilateral exact-version NDA, verification tier and current entitlement. Historical versions are never exposed through viewer routes. Owner history is bounded and records authorized request evidence without claiming confirmed delivery. See the Phase 06.5 implementation report for verification and production blockers.
