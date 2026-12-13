# Phase 09 — Finance, Funding & Portfolio

Vault Ventures Mobile App · NOT STARTED

## 1. Agent Role

Act as senior product/mobile, backend, database, UX and QA engineer. Alvi leads Participant delivery; coordinate Faiza-owned surfaces wherever this phase consumes them.

## 2. Authoritative Sources

Apply [Master Development Prompt](../MASTER_DEVELOPMENT_PROMPT.md). Read [DECISIONS 2_REV6.md](../DECISIONS%202_REV6.md), [Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md](../Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md), [Backend_Functional_Specification.md](../Backend_Functional_Specification.md), [API_Contract.md](../API_Contract.md), [Database_Design.md](../Database_Design.md), [Testing_Specification.md](../Testing_Specification.md), [Admin_Dashboard_Specification.md](../Admin_Dashboard_Specification.md). The IDs below point to source contracts, including provisional entries.

## 3. Phase Objective

Make simulated BDT funding and reporting transparent to authorized participants.

## 4. Current Project State and Prerequisites

NOT STARTED. Requires approved Deal terms, milestones and financial authorization semantics.

Dependency context: [Phase 08](PHASE_08_DEAL_INVESTMENT.md) Earlier phases supply interfaces; bring integration gaps to the owner without quietly expanding scope.

## 5. Existing Implementation Inspection

Compare the screens below with Expo routes, services, Express route mounts, repository queries, SQL and tests. For each approved journey identify existing, partial, missing, defective and unverified pieces. Reuse working contracts or record a compatibility-safe change. Requires approved Deal terms, milestones and financial authorization semantics.

## 6. Targeted Legacy Audit

Use the current specifications first. If the following workflow has a missing field or transition, record the exact question and inspect only its historical documents/code if available: Draft → version → approved submission/attestation → authorized read → discrepancy and history. Assert version integrity, actor restrictions and exact approved calculations; feed only real simulated records to portfolio. Treat findings as historical evidence and record inaccessible sources or contradictions.

## 7. Detailed Feature Scope

FEAT-023–FEAT-024, FEAT-027.

Draft → version → approved submission/attestation → authorized read → discrepancy and history. Assert version integrity, actor restrictions and exact approved calculations; feed only real simulated records to portfolio.

Use the source requirement index below to cover sourced details and to separate approval-dependent variants.

## 8. Explicitly Out of Scope

No wallets, payments, banks, escrow or custody. Admin review never edits reported facts.

## 9. User Stories

A Founder submits an identifiable report version; an eligible Investor can read it and raise a discrepancy.

## 10. Functional Requirements

Support financial summary, report editor/history, evidence, attestation, discrepancies, simulated funding/commission and portfolio details..

Mobile requirement families or explicit IDs: FIN PTF PAY. Backend families: BE-FIN, BE-PAY. For each sourced requirement capture actor, precondition, expected transition and negative case. A conditional row stays pending until its decision is recorded.

## 11. Required Fields and Data Requirements

Use immutable submitted report versions with period, revenue, expenses and sourced P&L; protected evidence, discrepancies/events and simulated funding/commission records. Use exact decimal BDT. Reconcile Finance Manager draft/submit and Founder attestation.

## 12. User Workflows

Draft → version → approved submission/attestation → authorized read → discrepancy and history. Assert version integrity, actor restrictions and exact approved calculations; feed only real simulated records to portfolio.

## 13. Business Rules

Preserve submitted versions and separate financial verification from identity verification.

## 14. Screen Inventory

Financial summary, report editor/history, evidence, attestation, discrepancies, simulated funding/commission and portfolio details.

## 15. Detailed UI/UX Requirements

Label simulated money, time periods, versions, evidence access and separate financial verification state. Show pending/stale states and audit-visible status without promising returns.

## 16. Components and Interactions

Reuse common controls where they fit. For financial summary, report editor/history, evidence, attestation, discrepancies, simulated funding/commission and portfolio details., define visible primary/secondary actions, disabled and busy states, confirmation for consequential writes, focus return after dialogs and preservation of drafts where safe. Every rendered action must have an approved functional path.

## 17. Database Entities, Relationships and Migrations

Catalogue references: DB-E055–DB-E062

Use immutable submitted report versions with period, revenue, expenses and sourced P&L; protected evidence, discrepancies/events and simulated funding/commission records. Use exact decimal BDT. Reconcile Finance Manager draft/submit and Founder attestation. Review FK cardinality, nullability, uniqueness, referential actions, indexes for access predicates, rollback/recovery readiness and immutable applied checksums.

## 18. Backend Architecture

Implement behavior in the relevant service and repository behind existing Express routing and error handling. Keep authorization and validation near the operation. Preserve submitted versions and separate financial verification from identity verification. Use transactions for consistency across related writes and test partial failure.

## 19. API Requirements

Catalogue: API-E-077–API-E-084, API-E-103–API-E-105

Map each screen action to an existing route or an approved contract. Compare role context, request/response projection, error/status, pagination and concurrency with the catalogue and existing runtime. Treat Admin entries as Faiza-owned integration contracts. Missing endpoint/data definitions are gaps, not permission to invent a contract.

## 20. Authentication and Authorization

Use current authenticated principal, account state and applicable active role. Preserve submitted versions and separate financial verification from identity verification. Verify caller identity from the session, and cover allowed and denied paths with distinct principals.

## 21. Routing and State Management

Use Expo Router; protect routes during session hydration and on direct entry. Keep domain data outside route files, isolate cache and mutations by principal and role, and invalidate dependent views after successful writes. Restore back-navigation context without displaying stale or unauthorized data.

## 22. Validation and Error Handling

Validate sourced field constraints and action eligibility in the service. Show field-level guidance for validation, safe recovery for network failures and an explicit refresh/review path for stale data. Prevent duplicate submission without relying on the client for correctness. Preserve submitted versions and separate financial verification from identity verification.

## 23. Security and Privacy

Preserve submitted versions and separate financial verification from identity verification. Minimize response fields and logs; keep protected identifiers, file locations and credentials out of diagnostics and notifications. Apply approved audit rules and test access after revocation.

## 24. Loading, Empty, Error and Success States

For financial summary, report editor/history, evidence, attestation, discrepancies, simulated funding/commission and portfolio details., show loading without implying empty data; explain meaningful empty/locked states; preserve safe entries on retryable errors; confirm success only after server acknowledgment and refresh dependent views.

## 25. Accessibility and Mobile Behavior

Test screen-reader labels, logical focus order, enlarged text, contrast, touch targets, visible keyboard actions and safe-area layout. Verify that changing system settings or network connectivity does not trap the user mid-flow.

## 26. Integration Requirements

Demonstrate Draft → version → approved submission/attestation → authorized read → discrepancy and history. Assert version integrity, actor restrictions and exact approved calculations; feed only real simulated records to portfolio. Record actual mobile/API/database round-trip evidence where the phase writes data and test the downstream authorized projection.

## 27. Testing Requirements

Trace TS-UAT-005; Testing §13. Run happy path, invalid input, forbidden/account isolation and retry/concurrency checks relevant to this phase. Use synthetic fixtures; identify mock, real database and physical device evidence separately.

## 28. Build Verification

Run relevant backend unit/API tests, syntax, mobile lint/typecheck and build verification with the approved target. Compare fresh and existing database paths if migrations change. Report actual commands, outputs and blockers.

## 29. Physical Mobile Testing Checklist

Submit a report, inspect history, flag a discrepancy and reconcile simulated portfolio totals across authorized accounts.

## 30. Acceptance Criteria

Submitted evidence and versions are protected and simulated financial summaries reconcile. Repeat the negative path and document the expected refusal or recovery. Record acceptance by requirement and screen.

## 31. Definition of Done

All approved journeys work end to end with the specified UI states, durable data where applicable, authorization, automated checks, device evidence and explicit owner acceptance. Record residual conditional scope and its gate.

## 32. Dependencies and Pending Decisions

DEC-007, DEC-012, DEC-013, DEC-039, DEC-045, BR-DEC-007/012, OD-05. Re-read the Decision Register when the phase is assigned. Do not widen scope or enable a dependent branch while its required decision remains pending.

## 33. Git and Documentation

Follow the scoped branch, stage only intended phase files after review and preserve prior work. Update the roadmap/evidence after acceptance. Obtain applicable Git authorization; follow the shared migration governance.

## 34. Final Implementation Report

Report scope and requirement IDs, screens/routes/schema, affected files, migrations and ledger evidence, exact commands, test/build/device outcomes, known limitations, next approval and Git state.

## 35. Owner Approval Gate

Owner reviews this phase on a physical mobile device against the checklist and acceptance criteria. Resolve blocking issues within the phase, record explicit owner acceptance and wait for the next assignment.

## Mobile requirement index

- `FIN-001`
- `FIN-002`
- `FIN-003`
- `FIN-004`
- `FIN-005`
- `FIN-006`
- `FIN-007`
- `FIN-008`
- `FIN-009`
- `FIN-010`
- `FIN-011`
- `FIN-012`
- `PTF-001`
- `PTF-002`
- `PTF-003`
