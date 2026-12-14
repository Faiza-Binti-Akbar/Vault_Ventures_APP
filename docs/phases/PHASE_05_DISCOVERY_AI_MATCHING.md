# Phase 05 â€” Discovery & AI Matching

Vault Ventures Mobile App Â· NOT STARTED

## 1. Agent Role

Act as senior product/mobile, backend, database, UX and QA engineer. Alvi leads Participant delivery; coordinate Faiza-owned surfaces wherever this phase consumes them.

## 2. Authoritative Sources

Apply [Master Development Prompt](../MASTER_DEVELOPMENT_PROMPT.md). Read [DECISIONS 2_REV6.md](../DECISIONS%202_REV6.md), [Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md](../Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md), [Backend_Functional_Specification.md](../Backend_Functional_Specification.md), [API_Contract.md](../API_Contract.md), [Database_Design.md](../Database_Design.md), [Testing_Specification.md](../Testing_Specification.md). The IDs below point to source contracts, including provisional entries.

## 3. Phase Objective

Help participants find authorized opportunities and understand approved scoring factors.

## 4. Current Project State and Prerequisites

NOT STARTED. No discovery or score service in inspected branch.

Dependency context: [Phase 02](PHASE_02_PROFILE_VERIFICATION.md), [Phase 03](PHASE_03_HOME_DASHBOARD.md), [Phase 04](PHASE_04_BUSINESS_MANAGEMENT.md) Earlier phases supply interfaces; bring integration gaps to the owner without quietly expanding scope.

## 5. Existing Implementation Inspection

Compare the screens below with Expo routes, services, Express route mounts, repository queries, SQL and tests. For each approved journey identify existing, partial, missing, defective and unverified pieces. Reuse working contracts or record a compatibility-safe change. No discovery or score service in inspected branch.

## 6. Targeted Legacy Audit

Use the current specifications first. If the following workflow has a missing field or transition, record the exact question and inspect only its historical documents/code if available: Search/filter â†’ authorized page â†’ detail â†’ back with filters. Compare same inputs for consistent scores; changing filters or actor cannot reveal protected rows, counts or score inputs. Treat findings as historical evidence and record inaccessible sources or contradictions.

## 7. Detailed Feature Scope

FEAT-011â€“FEAT-014.

Search/filter â†’ authorized page â†’ detail â†’ back with filters. Compare same inputs for consistent scores; changing filters or actor cannot reveal protected rows, counts or score inputs.

Use the source requirement index below to cover sourced details and to separate approval-dependent variants.

## 8. Explicitly Out of Scope

No external AI/LLM, no fabricated scores and no AI authority over investment, access or lifecycle.

## 9. User Stories

An Investor filters published opportunities; a Founder sees actionable readiness feedback whose basis is visible.

## 10. Functional Requirements

Support discovery list, filters, result detail, readiness explanation, recommendations, conditional reverse-discovery preview..

Mobile requirement families or explicit IDs: DSC AI PRO-009. Backend families: BE-DSC, BE-AI. For each sourced requirement capture actor, precondition, expected transition and negative case. A conditional row stays pending until its decision is recorded.

## 11. Required Fields and Data Requirements

Reuse published Business and approved profile projections. Require explicit scoring inputs/weights/version and server calculation; persist only if the approved alternative needs it.

**Phase 05.1 scoped owner approval (2026-12-14):** Preserve Professional skill proficiency and actual weekly availability independently from new nullable `professionalExperienceLevel` (`entry | experienced | expert`) and `availabilityCommitment` (`part_time | full_time | flexible`). Preserve Investor free-text `involvementLevel` independently from nullable `involvementPreference` (`passive | advisory | hands_on | flexible`). Null means unknown/unspecified; no hours threshold or automatic inference is authorized. Investor type and Business investment mode stay unmapped while G-09 / DEC-006 is PENDING. These fields are private profile inputs and do not themselves authorize Phase 05.2 scoring formulas or public disclosure.

## 12. User Workflows

Search/filter â†’ authorized page â†’ detail â†’ back with filters. Compare same inputs for consistent scores; changing filters or actor cannot reveal protected rows, counts or score inputs.

## 13. Business Rules

Apply authorization before filtering, ranking, pagination and counts.

## 14. Screen Inventory

Discovery list, filters, result detail, readiness explanation, recommendations, conditional reverse-discovery preview.

## 15. Detailed UI/UX Requirements

Show active filter chips, count, pagination, clear-all, relaxed-filter empty state and preserved back-stack filters. Explain factors, evidence and unknown values.

## 16. Components and Interactions

Reuse common controls where they fit. For discovery list, filters, result detail, readiness explanation, recommendations, conditional reverse-discovery preview., define visible primary/secondary actions, disabled and busy states, confirmation for consequential writes, focus return after dialogs and preservation of drafts where safe. Every rendered action must have an approved functional path.

## 17. Database Entities, Relationships and Migrations

Catalogue references: DB-E027â€“DB-E032, DB-E065â€“DB-E066

Reuse published Business and approved profile projections. Require explicit scoring inputs/weights/version and server calculation; persist only if the approved alternative needs it. Review FK cardinality, nullability, uniqueness, referential actions, indexes for access predicates, rollback/recovery readiness and immutable applied checksums.

## 18. Backend Architecture

Implement behavior in the relevant service and repository behind existing Express routing and error handling. Keep authorization and validation near the operation. Apply authorization before filtering, ranking, pagination and counts. Use transactions for consistency across related writes and test partial failure.

## 19. API Requirements

Catalogue: API-E-028â€“API-E-031

Map each screen action to an existing route or an approved contract. Compare role context, request/response projection, error/status, pagination and concurrency with the catalogue and existing runtime. Treat Admin entries as Faiza-owned integration contracts. Missing endpoint/data definitions are gaps, not permission to invent a contract.

## 20. Authentication and Authorization

Use current authenticated principal, account state and applicable active role. Apply authorization before filtering, ranking, pagination and counts. Verify caller identity from the session, and cover allowed and denied paths with distinct principals.

## 21. Routing and State Management

Use Expo Router; protect routes during session hydration and on direct entry. Keep domain data outside route files, isolate cache and mutations by principal and role, and invalidate dependent views after successful writes. Restore back-navigation context without displaying stale or unauthorized data.

## 22. Validation and Error Handling

Validate sourced field constraints and action eligibility in the service. Show field-level guidance for validation, safe recovery for network failures and an explicit refresh/review path for stale data. Prevent duplicate submission without relying on the client for correctness. Apply authorization before filtering, ranking, pagination and counts.

## 23. Security and Privacy

Apply authorization before filtering, ranking, pagination and counts. Minimize response fields and logs; keep protected identifiers, file locations and credentials out of diagnostics and notifications. Apply approved audit rules and test access after revocation.

## 24. Loading, Empty, Error and Success States

For discovery list, filters, result detail, readiness explanation, recommendations, conditional reverse-discovery preview., show loading without implying empty data; explain meaningful empty/locked states; preserve safe entries on retryable errors; confirm success only after server acknowledgment and refresh dependent views.

## 25. Accessibility and Mobile Behavior

Test screen-reader labels, logical focus order, enlarged text, contrast, touch targets, visible keyboard actions and safe-area layout. Verify that changing system settings or network connectivity does not trap the user mid-flow.

## 26. Integration Requirements

Demonstrate Search/filter â†’ authorized page â†’ detail â†’ back with filters. Compare same inputs for consistent scores; changing filters or actor cannot reveal protected rows, counts or score inputs. Record actual mobile/API/database round-trip evidence where the phase writes data and test the downstream authorized projection.

## 27. Testing Requirements

Trace TS-TC-029..032,034. Run happy path, invalid input, forbidden/account isolation and retry/concurrency checks relevant to this phase. Use synthetic fixtures; identify mock, real database and physical device evidence separately.

## 28. Build Verification

Run relevant backend unit/API tests, syntax, mobile lint/typecheck and build verification with the approved target. Compare fresh and existing database paths if migrations change. Report actual commands, outputs and blockers.

## 29. Physical Mobile Testing Checklist

Filter, paginate, open details, return to unchanged filters, clear filters, compare authorized accounts and inspect factor explanations.

## 30. Acceptance Criteria

Authorized results and documented factor explanations are reproducible from the same approved inputs. Repeat the negative path and document the expected refusal or recovery. Record acceptance by requirement and screen.

## 31. Definition of Done

All approved journeys work end to end with the specified UI states, durable data where applicable, authorization, automated checks, device evidence and explicit owner acceptance. Record residual conditional scope and its gate.

## 32. Dependencies and Pending Decisions

DEC-015, DEC-019, DEC-042, DEC-018, G-09, PRO-007, PRO-009. Re-read the Decision Register when the phase is assigned. Do not widen scope or enable a dependent branch while its required decision remains pending.

## 33. Git and Documentation

Follow the scoped branch, stage only intended phase files after review and preserve prior work. Update the roadmap/evidence after acceptance. Obtain applicable Git authorization; follow the shared migration governance.

## 34. Final Implementation Report

Report scope and requirement IDs, screens/routes/schema, affected files, migrations and ledger evidence, exact commands, test/build/device outcomes, known limitations, next approval and Git state.

## 35. Owner Approval Gate

Owner reviews this phase on a physical mobile device against the checklist and acceptance criteria. Resolve blocking issues within the phase, record explicit owner acceptance and wait for the next assignment.

## Mobile requirement index

- `PRO-009`
- `DSC-001`
- `DSC-002`
- `DSC-003`
- `DSC-004`
- `DSC-005`
- `DSC-006`
- `DSC-007`
- `DSC-008`
- `DSC-009`
- `DSC-010`
- `DSC-011`
- `DSC-012`
- `DSC-013`
- `DSC-014`
- `DSC-015`

## Phase 05.2 owner-approved execution addendum (2026-12-14)

DEC-015 approves the Investor weights 30/20/15/15/10/10 and Professional weights 40/15/15/15/10/5, deterministic factor formulas, evidence aggregation and grades recorded in the Decision Register. Partial skill evidence is resolved catalogue requirements divided by all declared requirements; unknown candidate skills remain unknown, not mismatches. An overall result requires at least 70% weighted evidence and 100% evidence coverage for Investor industry or Professional skills respectively. Stateless formula version is `participant-match-v1`; unranked candidates remain in a separate stable-ID ordered group.

The owner conditionally approved `PHASE_05_2_MATCHING_PROJECTION_PROPOSAL.md` for Participant implementation, including explicit score/ranking inference disclosure and versioned revocable consent. This does not authorize production disclosures or Admin source changes. Immutable matching inputs remain separate from `business-teaser-v1`; result eligibility requires the current approved submission, explicit Founder publication, exact content/lifecycle revision, active owner, and current purpose-specific Founder and counterparty consent. The only result-emission mode is guarded to isolated synthetic `vault_matching_qa_<12 hex>` schemas under `NODE_ENV=test`; production stays locked pending genuine Admin review/publication/moderation/revocation integration. Founder counterparty discovery remains gated to Phase 05.3. Phase 05.3 has not started.
