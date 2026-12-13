# Phase 10 — Communication, Reputation & Premium

Vault Ventures Mobile App · NOT STARTED

## 1. Agent Role

Act as senior product/mobile, backend, database, UX and QA engineer. Alvi leads Participant delivery; coordinate Faiza-owned surfaces wherever this phase consumes them.

## 2. Authoritative Sources

Apply [Master Development Prompt](../MASTER_DEVELOPMENT_PROMPT.md). Read [DECISIONS 2_REV6.md](../DECISIONS%202_REV6.md), [Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md](../Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md), [Backend_Functional_Specification.md](../Backend_Functional_Specification.md), [API_Contract.md](../API_Contract.md), [Database_Design.md](../Database_Design.md), [Testing_Specification.md](../Testing_Specification.md). The IDs below point to source contracts, including provisional entries.

## 3. Phase Objective

Give participants safe communication and sourced trust/entitlement signals.

## 4. Current Project State and Prerequisites

NOT STARTED. Requires authorized hiring, team and Deal contexts. No participant messaging runtime in inspected branch.

Dependency context: [Phase 07](PHASE_07_TEAM_PERMISSIONS.md), [Phase 08](PHASE_08_DEAL_INVESTMENT.md) Earlier phases supply interfaces; bring integration gaps to the owner without quietly expanding scope.

## 5. Existing Implementation Inspection

Compare the screens below with Expo routes, services, Express route mounts, repository queries, SQL and tests. For each approved journey identify existing, partial, missing, defective and unverified pieces. Reuse working contracts or record a compatibility-safe change. Requires authorized hiring, team and Deal contexts. No participant messaging runtime in inspected branch.

## 6. Targeted Legacy Audit

Use the current specifications first. If the following workflow has a missing field or transition, record the exact question and inspect only its historical documents/code if available: Open eligible context → chat/send/read → revocation → deny all access surfaces. Check notification isolation, feedback eligibility and server-side entitlement enforcement. Treat findings as historical evidence and record inaccessible sources or contradictions.

## 7. Detailed Feature Scope

FEAT-025–FEAT-026, FEAT-028–FEAT-029, FEAT-035.

Open eligible context → chat/send/read → revocation → deny all access surfaces. Check notification isolation, feedback eligibility and server-side entitlement enforcement.

Use the source requirement index below to cover sourced details and to separate approval-dependent variants.

## 8. Explicitly Out of Scope

No chat-driven NDA/Deal transitions, no automatic tier promotion from ratings, no real payment or default Admin access.

## 9. User Stories

Participants message only in authorized conversations; recipients manage approved notifications; eligible users submit feedback.

## 10. Functional Requirements

Support unified conversation list, Hiring/Team/Deal chat, notifications/preferences, feedback/reputation, simulated entitlement screens..

Mobile requirement families or explicit IDs: NTF REP PRM UMSG. Backend families: BE-MSG, BE-NTF, BE-REP, BE-PRM. For each sourced requirement capture actor, precondition, expected transition and negative case. A conditional row stays pending until its decision is recorded.

## 11. Required Fields and Data Requirements

Use conversation/participant/read-state records, messages, recipient notifications/preferences, feedback/events and entitlements. Enforce membership and authorization before list/search/count or send.

## 12. User Workflows

Open eligible context → chat/send/read → revocation → deny all access surfaces. Check notification isolation, feedback eligibility and server-side entitlement enforcement.

## 13. Business Rules

Remove revoked conversations from list, unread counts, search, previews and notifications.

## 14. Screen Inventory

Unified conversation list, Hiring/Team/Deal chat, notifications/preferences, feedback/reputation, simulated entitlement screens.

## 15. Detailed UI/UX Requirements

Show context and composer permissions; accessible unread/empty/error states; avoid protected content in prompts, previews and push. Label premium simulation.

## 16. Components and Interactions

Reuse common controls where they fit. For unified conversation list, Hiring/Team/Deal chat, notifications/preferences, feedback/reputation, simulated entitlement screens., define visible primary/secondary actions, disabled and busy states, confirmation for consequential writes, focus return after dialogs and preservation of drafts where safe. Every rendered action must have an approved functional path.

## 17. Database Entities, Relationships and Migrations

Catalogue references: DB-E045, DB-E049–DB-E052, DB-E063–DB-E064, DB-E067, DB-E078–DB-E080

Use conversation/participant/read-state records, messages, recipient notifications/preferences, feedback/events and entitlements. Enforce membership and authorization before list/search/count or send. Review FK cardinality, nullability, uniqueness, referential actions, indexes for access predicates, rollback/recovery readiness and immutable applied checksums.

## 18. Backend Architecture

Implement behavior in the relevant service and repository behind existing Express routing and error handling. Keep authorization and validation near the operation. Remove revoked conversations from list, unread counts, search, previews and notifications. Use transactions for consistency across related writes and test partial failure.

## 19. API Requirements

Catalogue: API-E-062–API-E-069, API-E-085–API-E-092

Map each screen action to an existing route or an approved contract. Compare role context, request/response projection, error/status, pagination and concurrency with the catalogue and existing runtime. Treat Admin entries as Faiza-owned integration contracts. Missing endpoint/data definitions are gaps, not permission to invent a contract.

## 20. Authentication and Authorization

Use current authenticated principal, account state and applicable active role. Remove revoked conversations from list, unread counts, search, previews and notifications. Verify caller identity from the session, and cover allowed and denied paths with distinct principals.

## 21. Routing and State Management

Use Expo Router; protect routes during session hydration and on direct entry. Keep domain data outside route files, isolate cache and mutations by principal and role, and invalidate dependent views after successful writes. Restore back-navigation context without displaying stale or unauthorized data.

## 22. Validation and Error Handling

Validate sourced field constraints and action eligibility in the service. Show field-level guidance for validation, safe recovery for network failures and an explicit refresh/review path for stale data. Prevent duplicate submission without relying on the client for correctness. Remove revoked conversations from list, unread counts, search, previews and notifications.

## 23. Security and Privacy

Remove revoked conversations from list, unread counts, search, previews and notifications. Minimize response fields and logs; keep protected identifiers, file locations and credentials out of diagnostics and notifications. Apply approved audit rules and test access after revocation.

## 24. Loading, Empty, Error and Success States

For unified conversation list, Hiring/Team/Deal chat, notifications/preferences, feedback/reputation, simulated entitlement screens., show loading without implying empty data; explain meaningful empty/locked states; preserve safe entries on retryable errors; confirm success only after server acknowledgment and refresh dependent views.

## 25. Accessibility and Mobile Behavior

Test screen-reader labels, logical focus order, enlarged text, contrast, touch targets, visible keyboard actions and safe-area layout. Verify that changing system settings or network connectivity does not trap the user mid-flow.

## 26. Integration Requirements

Demonstrate Open eligible context → chat/send/read → revocation → deny all access surfaces. Check notification isolation, feedback eligibility and server-side entitlement enforcement. Record actual mobile/API/database round-trip evidence where the phase writes data and test the downstream authorized projection.

## 27. Testing Requirements

Trace TS-TC-017..018,057..060; Testing §§12–13. Run happy path, invalid input, forbidden/account isolation and retry/concurrency checks relevant to this phase. Use synthetic fixtures; identify mock, real database and physical device evidence separately.

## 28. Build Verification

Run relevant backend unit/API tests, syntax, mobile lint/typecheck and build verification with the approved target. Compare fresh and existing database paths if migrations change. Report actual commands, outputs and blockers.

## 29. Physical Mobile Testing Checklist

Send messages in each approved context, revoke access and check list/search/unread; exercise preferences, eligible feedback and premium labels.

## 30. Acceptance Criteria

Revoked access is removed across every message surface; simulation labels and eligibility rules hold. Repeat the negative path and document the expected refusal or recovery. Record acceptance by requirement and screen.

## 31. Definition of Done

All approved journeys work end to end with the specified UI states, durable data where applicable, authorization, automated checks, device evidence and explicit owner acceptance. Record residual conditional scope and its gate.

## 32. Dependencies and Pending Decisions

DEC-008, DEC-009, DEC-010, DEC-027, DEC-028, MSG-DEC-001..013, OD-04. Re-read the Decision Register when the phase is assigned. Do not widen scope or enable a dependent branch while its required decision remains pending.

## 33. Git and Documentation

Follow the scoped branch, stage only intended phase files after review and preserve prior work. Update the roadmap/evidence after acceptance. Obtain applicable Git authorization; follow the shared migration governance.

## 34. Final Implementation Report

Report scope and requirement IDs, screens/routes/schema, affected files, migrations and ledger evidence, exact commands, test/build/device outcomes, known limitations, next approval and Git state.

## 35. Owner Approval Gate

Owner reviews this phase on a physical mobile device against the checklist and acceptance criteria. Resolve blocking issues within the phase, record explicit owner acceptance and wait for the next assignment.

## Mobile requirement index

- `REP-001`
- `REP-002`
- `REP-003`
- `REP-004`
- `REP-005`
- `REP-006`
- `REP-007`
- `REP-008`
- `REP-009`
- `PRM-001`
- `PRM-002`
- `PRM-003`
- `PRM-004`
- `PRM-005`
- `PRM-006`
- `PRM-007`
- `PRM-008`
