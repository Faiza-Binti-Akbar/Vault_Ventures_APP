# Phase 07 — Business Team, Hiring & Permission Management

Vault Ventures Mobile App · NOT STARTED

## 1. Agent Role

Act as senior product/mobile, backend, database, UX and QA engineer. Alvi leads Participant delivery; coordinate Faiza-owned surfaces wherever this phase consumes them.

## 2. Authoritative Sources

Apply [Master Development Prompt](../MASTER_DEVELOPMENT_PROMPT.md). Read [DECISIONS 2_REV6.md](../DECISIONS%202_REV6.md), [Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md](../Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md), [Backend_Functional_Specification.md](../Backend_Functional_Specification.md), [API_Contract.md](../API_Contract.md), [Database_Design.md](../Database_Design.md), [Testing_Specification.md](../Testing_Specification.md). The IDs below point to source contracts, including provisional entries.

## 3. Phase Objective

Enable Business membership and task work with enforceable least privilege.

## 4. Current Project State and Prerequisites

NOT STARTED. Requires Business ownership and professional role context; BR decisions remain conditional.

Dependency context: [Phase 02](PHASE_02_PROFILE_VERIFICATION.md), [Phase 04](PHASE_04_BUSINESS_MANAGEMENT.md), [Phase 06](PHASE_06_CONNECTION_DISCLOSURE.md) Earlier phases supply interfaces; bring integration gaps to the owner without quietly expanding scope.

## 5. Existing Implementation Inspection

Compare the screens below with Expo routes, services, Express route mounts, repository queries, SQL and tests. For each approved journey identify existing, partial, missing, defective and unverified pieces. Reuse working contracts or record a compatibility-safe change. Requires Business ownership and professional role context; BR decisions remain conditional.

## 6. Targeted Legacy Audit

Use the current specifications first. If the following workflow has a missing field or transition, record the exact question and inspect only its historical documents/code if available: Invite → accept/decline → assign allowed grant → exercise only permitted action → revoke and immediately deny. Verify wrong Business/resource and concurrent stale grant handling. Treat findings as historical evidence and record inaccessible sources or contradictions.

## 7. Detailed Feature Scope

FEAT-034.

Invite → accept/decline → assign allowed grant → exercise only permitted action → revoke and immediately deny. Verify wrong Business/resource and concurrent stale grant handling.

Use the source requirement index below to cover sourced details and to separate approval-dependent variants.

## 8. Explicitly Out of Scope

No global role promotion, no Deal-specific delegation or formal Founder/party confirmation powers.

## 9. User Stories

A Professional accepts an invitation and can act only within current approved grants.

## 10. Functional Requirements

Support invitations, member list/detail, role/grant editor, effective grants, Team Workspace, task list/detail/assignment..

Mobile requirement families or explicit IDs: BRM. Backend families: BE-ROL. For each sourced requirement capture actor, precondition, expected transition and negative case. A conditional row stays pending until its decision is recorded.

## 11. Required Fields and Data Requirements

Account membership is Business-scoped. Track invitation lifecycle, role definitions/assignments, explicit grants and tasks. Resolve Finance/Business/Project/Custom role merge and grant semantics before writes.

## 12. User Workflows

Invite → accept/decline → assign allowed grant → exercise only permitted action → revoke and immediately deny. Verify wrong Business/resource and concurrent stale grant handling.

## 13. Business Rules

Resolve effective permissions per Business and operation at request time.

## 14. Screen Inventory

Invitations, member list/detail, role/grant editor, effective grants, Team Workspace, task list/detail/assignment.

## 15. Detailed UI/UX Requirements

Expose Business context and approval state; use reviewed permission descriptions, preview impact of revocation and explain permission loss without exposing unrelated resources.

## 16. Components and Interactions

Reuse common controls where they fit. For invitations, member list/detail, role/grant editor, effective grants, Team Workspace, task list/detail/assignment., define visible primary/secondary actions, disabled and busy states, confirmation for consequential writes, focus return after dialogs and preservation of drafts where safe. Every rendered action must have an approved functional path.

## 17. Database Entities, Relationships and Migrations

Catalogue references: DB-E070–DB-E075

Account membership is Business-scoped. Track invitation lifecycle, role definitions/assignments, explicit grants and tasks. Resolve Finance/Business/Project/Custom role merge and grant semantics before writes. Review FK cardinality, nullability, uniqueness, referential actions, indexes for access predicates, rollback/recovery readiness and immutable applied checksums.

## 18. Backend Architecture

Implement behavior in the relevant service and repository behind existing Express routing and error handling. Keep authorization and validation near the operation. Resolve effective permissions per Business and operation at request time. Use transactions for consistency across related writes and test partial failure.

## 19. API Requirements

Catalogue: API-E-032–API-E-044

Map each screen action to an existing route or an approved contract. Compare role context, request/response projection, error/status, pagination and concurrency with the catalogue and existing runtime. Treat Admin entries as Faiza-owned integration contracts. Missing endpoint/data definitions are gaps, not permission to invent a contract.

## 20. Authentication and Authorization

Use current authenticated principal, account state and applicable active role. Resolve effective permissions per Business and operation at request time. Verify caller identity from the session, and cover allowed and denied paths with distinct principals.

## 21. Routing and State Management

Use Expo Router; protect routes during session hydration and on direct entry. Keep domain data outside route files, isolate cache and mutations by principal and role, and invalidate dependent views after successful writes. Restore back-navigation context without displaying stale or unauthorized data.

## 22. Validation and Error Handling

Validate sourced field constraints and action eligibility in the service. Show field-level guidance for validation, safe recovery for network failures and an explicit refresh/review path for stale data. Prevent duplicate submission without relying on the client for correctness. Resolve effective permissions per Business and operation at request time.

## 23. Security and Privacy

Resolve effective permissions per Business and operation at request time. Minimize response fields and logs; keep protected identifiers, file locations and credentials out of diagnostics and notifications. Apply approved audit rules and test access after revocation.

## 24. Loading, Empty, Error and Success States

For invitations, member list/detail, role/grant editor, effective grants, Team Workspace, task list/detail/assignment., show loading without implying empty data; explain meaningful empty/locked states; preserve safe entries on retryable errors; confirm success only after server acknowledgment and refresh dependent views.

## 25. Accessibility and Mobile Behavior

Test screen-reader labels, logical focus order, enlarged text, contrast, touch targets, visible keyboard actions and safe-area layout. Verify that changing system settings or network connectivity does not trap the user mid-flow.

## 26. Integration Requirements

Demonstrate Invite → accept/decline → assign allowed grant → exercise only permitted action → revoke and immediately deny. Verify wrong Business/resource and concurrent stale grant handling. Record actual mobile/API/database round-trip evidence where the phase writes data and test the downstream authorized projection.

## 27. Testing Requirements

Trace TS-TC-035..043. Run happy path, invalid input, forbidden/account isolation and retry/concurrency checks relevant to this phase. Use synthetic fixtures; identify mock, real database and physical device evidence separately.

## 28. Build Verification

Run relevant backend unit/API tests, syntax, mobile lint/typecheck and build verification with the approved target. Compare fresh and existing database paths if migrations change. Report actual commands, outputs and blockers.

## 29. Physical Mobile Testing Checklist

Use owner and Professional accounts in two Businesses; accept an invitation, change and revoke grants while a task screen is open.

## 30. Acceptance Criteria

Revoked permission fails on the next request, including with an old screen or stale cached grant. Repeat the negative path and document the expected refusal or recovery. Record acceptance by requirement and screen.

## 31. Definition of Done

All approved journeys work end to end with the specified UI states, durable data where applicable, authorization, automated checks, device evidence and explicit owner acceptance. Record residual conditional scope and its gate.

## 32. Dependencies and Pending Decisions

BR-DEC-001..005, BR-DEC-008..010, BR-DEC-012. Re-read the Decision Register when the phase is assigned. Do not widen scope or enable a dependent branch while its required decision remains pending.

## 33. Git and Documentation

Follow the scoped branch, stage only intended phase files after review and preserve prior work. Update the roadmap/evidence after acceptance. Obtain applicable Git authorization; follow the shared migration governance.

## 34. Final Implementation Report

Report scope and requirement IDs, screens/routes/schema, affected files, migrations and ledger evidence, exact commands, test/build/device outcomes, known limitations, next approval and Git state.

## 35. Owner Approval Gate

Owner reviews this phase on a physical mobile device against the checklist and acceptance criteria. Resolve blocking issues within the phase, record explicit owner acceptance and wait for the next assignment.

## Mobile requirement index

- `BRM-001`
- `BRM-002`
- `BRM-003`
- `BRM-004`
- `BRM-005`
- `BRM-006`
- `BRM-007`
- `BRM-008`
- `BRM-009`
- `BRM-010`
- `BRM-011`
- `BRM-012`
- `BRM-013`
- `BRM-014`
- `BRM-015`
