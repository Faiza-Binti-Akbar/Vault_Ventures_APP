# Phase 08 — Deal & Investment Management

Vault Ventures Mobile App · NOT STARTED

## 1. Agent Role

Act as senior product/mobile, backend, database, UX and QA engineer. Faiza leads Deal Manager; Alvi coordinates Participant entry points and shared contracts.

## 2. Authoritative Sources

Apply [Master Development Prompt](../MASTER_DEVELOPMENT_PROMPT.md). Read [DECISIONS 2_REV6.md](../DECISIONS%202_REV6.md), [Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md](../Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md), [Backend_Functional_Specification.md](../Backend_Functional_Specification.md), [API_Contract.md](../API_Contract.md), [Database_Design.md](../Database_Design.md), [Testing_Specification.md](../Testing_Specification.md), [Deal_Manager_Complete_Specification.md](../Deal_Manager_Complete_Specification.md). The IDs below point to source contracts, including provisional entries.

## 3. Phase Objective

Give authorized parties a coherent Deal workspace with explicit formal actions.

## 4. Current Project State and Prerequisites

NOT STARTED. No Deal runtime observed in the Participant branch; inspect Faiza’s assigned checkpoint at phase entry.

Dependency context: [Phase 06](PHASE_06_CONNECTION_DISCLOSURE.md), [Phase 07](PHASE_07_TEAM_PERMISSIONS.md) Earlier phases supply interfaces; bring integration gaps to the owner without quietly expanding scope.

## 5. Existing Implementation Inspection

Compare the screens below with Expo routes, services, Express route mounts, repository queries, SQL and tests. For each approved journey identify existing, partial, missing, defective and unverified pieces. Reuse working contracts or record a compatibility-safe change. No Deal runtime observed in the Participant branch; inspect Faiza’s assigned checkpoint at phase entry.

## 6. Targeted Legacy Audit

Use the current specifications first. If the following workflow has a missing field or transition, record the exact question and inspect only its historical documents/code if available: Eligible relationship → Deal → negotiation → two valid confirmations on same version → agreement → milestones and completion. Verify wrong Deal, revoked grants, stale proposal and cross-party restrictions. Treat findings as historical evidence and record inaccessible sources or contradictions.

## 7. Detailed Feature Scope

FEAT-018–FEAT-022.

Eligible relationship → Deal → negotiation → two valid confirmations on same version → agreement → milestones and completion. Verify wrong Deal, revoked grants, stale proposal and cross-party restrictions.

Use the source requirement index below to cover sourced details and to separate approval-dependent variants.

## 8. Explicitly Out of Scope

Faiza owns the Deal module; Phase 09 owns portfolio/finance capabilities and Phase 10 messaging policy. No real investment execution.

## 9. User Stories

Parties negotiate a specific proposal version and independently confirm it; authorized delegates work only within exact Deal authority.

## 10. Functional Requirements

Support my Deals, Deal detail/timeline, delegation, negotiation/history, agreement viewer, milestone list/detail/progress, dispute and completion states..

Mobile requirement families or explicit IDs: DLR NEG AGR MIL INV. Backend families: BE-DLR, BE-NEG, BE-AGR, BE-MIL, BE-INV. For each sourced requirement capture actor, precondition, expected transition and negative case. A conditional row stays pending until its decision is recorded.

## 11. Required Fields and Data Requirements

Use Deal/state history, proposals, confirmations, agreements, delegations/actions, milestone events and investment terms. Link only eligible Connection; formal actions require transaction and concurrency checks.

## 12. User Workflows

Eligible relationship → Deal → negotiation → two valid confirmations on same version → agreement → milestones and completion. Verify wrong Deal, revoked grants, stale proposal and cross-party restrictions.

## 13. Business Rules

Bind delegation to the specific Deal and grant. Formal confirmations stay with authorized parties.

## 14. Screen Inventory

My Deals, Deal detail/timeline, delegation, negotiation/history, agreement viewer, milestone list/detail/progress, dispute and completion states.

## 15. Detailed UI/UX Requirements

Show actor, current state, proposal version and consequences for formal actions. Separate routine progress from formal confirmation; keep financial labels simulated.

## 16. Components and Interactions

Reuse common controls where they fit. For my Deals, Deal detail/timeline, delegation, negotiation/history, agreement viewer, milestone list/detail/progress, dispute and completion states., define visible primary/secondary actions, disabled and busy states, confirmation for consequential writes, focus return after dialogs and preservation of drafts where safe. Every rendered action must have an approved functional path.

## 17. Database Entities, Relationships and Migrations

Catalogue references: DB-E040–DB-E044, DB-E046–DB-E048, DB-E054, DB-E076–DB-E077

Use Deal/state history, proposals, confirmations, agreements, delegations/actions, milestone events and investment terms. Link only eligible Connection; formal actions require transaction and concurrency checks. Review FK cardinality, nullability, uniqueness, referential actions, indexes for access predicates, rollback/recovery readiness and immutable applied checksums.

## 18. Backend Architecture

Implement behavior in the relevant service and repository behind existing Express routing and error handling. Keep authorization and validation near the operation. Bind delegation to the specific Deal and grant. Formal confirmations stay with authorized parties. Use transactions for consistency across related writes and test partial failure.

## 19. API Requirements

Catalogue: API-E-051–API-E-061, API-E-070–API-E-076, API-E-113

Map each screen action to an existing route or an approved contract. Compare role context, request/response projection, error/status, pagination and concurrency with the catalogue and existing runtime. Treat Admin entries as Faiza-owned integration contracts. Missing endpoint/data definitions are gaps, not permission to invent a contract.

## 20. Authentication and Authorization

Use current authenticated principal, account state and applicable active role. Bind delegation to the specific Deal and grant. Formal confirmations stay with authorized parties. Verify caller identity from the session, and cover allowed and denied paths with distinct principals.

## 21. Routing and State Management

Use Expo Router; protect routes during session hydration and on direct entry. Keep domain data outside route files, isolate cache and mutations by principal and role, and invalidate dependent views after successful writes. Restore back-navigation context without displaying stale or unauthorized data.

## 22. Validation and Error Handling

Validate sourced field constraints and action eligibility in the service. Show field-level guidance for validation, safe recovery for network failures and an explicit refresh/review path for stale data. Prevent duplicate submission without relying on the client for correctness. Bind delegation to the specific Deal and grant. Formal confirmations stay with authorized parties.

## 23. Security and Privacy

Bind delegation to the specific Deal and grant. Formal confirmations stay with authorized parties. Minimize response fields and logs; keep protected identifiers, file locations and credentials out of diagnostics and notifications. Apply approved audit rules and test access after revocation.

## 24. Loading, Empty, Error and Success States

For my Deals, Deal detail/timeline, delegation, negotiation/history, agreement viewer, milestone list/detail/progress, dispute and completion states., show loading without implying empty data; explain meaningful empty/locked states; preserve safe entries on retryable errors; confirm success only after server acknowledgment and refresh dependent views.

## 25. Accessibility and Mobile Behavior

Test screen-reader labels, logical focus order, enlarged text, contrast, touch targets, visible keyboard actions and safe-area layout. Verify that changing system settings or network connectivity does not trap the user mid-flow.

## 26. Integration Requirements

Demonstrate Eligible relationship → Deal → negotiation → two valid confirmations on same version → agreement → milestones and completion. Verify wrong Deal, revoked grants, stale proposal and cross-party restrictions. Record actual mobile/API/database round-trip evidence where the phase writes data and test the downstream authorized projection.

## 27. Testing Requirements

Trace TS-TC-044..056; DM-TC catalogue; TS-UAT-001..004. Run happy path, invalid input, forbidden/account isolation and retry/concurrency checks relevant to this phase. Use synthetic fixtures; identify mock, real database and physical device evidence separately. Use DM-F-001…030, DM-S-001…015 and DM-TC catalogue, including finance and messaging handoffs.

## 28. Build Verification

Run relevant backend unit/API tests, syntax, mobile lint/typecheck and build verification with the approved target. Compare fresh and existing database paths if migrations change. Report actual commands, outputs and blockers.

## 29. Physical Mobile Testing Checklist

Use two parties and a delegate to counter, confirm a proposal, run milestone actions and verify revoked/foreign Deal access.

## 30. Acceptance Criteria

The agreement arises once from valid independent confirmation of the same proposal version. Repeat the negative path and document the expected refusal or recovery. Record acceptance by requirement and screen.

## 31. Definition of Done

All approved journeys work end to end with the specified UI states, durable data where applicable, authorization, automated checks, device evidence and explicit owner acceptance. Record residual conditional scope and its gate.

## 32. Dependencies and Pending Decisions

G-08, G-09, DEC-011, DEC-014, DEC-030, DEC-035, DEC-039, DEC-044, DEC-045, BR-DEC-006/009/011/012. Re-read the Decision Register when the phase is assigned. Do not widen scope or enable a dependent branch while its required decision remains pending.

## 33. Git and Documentation

Follow the scoped branch, stage only intended phase files after review and preserve prior work. Update the roadmap/evidence after acceptance. Obtain applicable Git authorization; follow the shared migration governance.

## 34. Final Implementation Report

Report scope and requirement IDs, screens/routes/schema, affected files, migrations and ledger evidence, exact commands, test/build/device outcomes, known limitations, next approval and Git state.

## 35. Owner Approval Gate

Owner reviews this phase on a physical mobile device against the checklist and acceptance criteria. Resolve blocking issues within the phase, record explicit owner acceptance and wait for the next assignment.

## Mobile requirement index

- `DLR-001`
- `DLR-002`
- `DLR-003`
- `DLR-004`
- `DLR-005`
- `DLR-006`
- `DLR-006-B`
- `DLR-007`
- `DLR-008`
- `DLR-009`
- `DLR-010`
- `DLR-011`
- `DLR-012`
- `DLR-013`
- `DLR-014`
- `NEG-001`
- `NEG-002`
- `NEG-003`
- `NEG-004`
- `NEG-005`
- `NEG-006`
- `AGR-001`
- `AGR-002`
- `MIL-001`
- `MIL-002`
- `MIL-003`
- `MIL-004`
- `MIL-005`
- `MIL-006`
- `MIL-007`
- `MIL-008`
- `MIL-009`
- `MIL-010`
- `INV-001`
- `INV-002`
- `INV-003`
- `INV-004`
- `INV-005`
- `INV-006`
- `INV-007`
- `INV-008`
- `INV-009`
- `INV-010`
- `INV-011`
