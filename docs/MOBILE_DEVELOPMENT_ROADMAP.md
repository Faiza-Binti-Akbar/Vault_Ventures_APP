# Vault Ventures Mobile App — Master Roadmap

Baseline reviewed 2026-11-29 on `feature/alvi-profiles` at `2f0402f73a8ec053b9470052984e681eb2fe3603`, with local Phase 3 governance updates. Phase numbers below are the owner-selected feature sequence. Historical Phase 3 Profile work is evidence for new Phase 02. Its tests do not constitute acceptance of new Phase 02 or advance the sequence.

## Objective and authority

Deliver one complete mobile feature group at a time, with production-quality UI, real data, server enforcement, documented tests and physical-device owner acceptance. Preserve correct implementation and the simulation-only product boundary.

1. Apply repository [instructions](../AGENTS.md), [mobile instructions](../apps/mobile/AGENTS.md) and the latest [Decision Register](DECISIONS%202_REV6.md). Respect scoped approvals and retain pending states outside them.
2. Use the [mobile functional master](Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md) for product behavior, [backend specification](Backend_Functional_Specification.md) for service rules, [API contract](API_Contract.md) for interfaces and [database design](Database_Design.md) for entity and integrity requirements. Candidate design entries keep their source status.
3. Apply the [Admin specification](Admin_Dashboard_Specification.md) and [Deal Manager specification](Deal_Manager_Complete_Specification.md) at their respective boundaries, with the [testing specification](Testing_Specification.md) for evidence and acceptance. Historical [Decision Register](DECISIONS%202.md) and [authentication proposal](AUTHENTICATION_OWNER_DECISION_PROPOSAL.md) provide context only. Repository source proves implementation; prior test evidence proves only its stated scope.
4. The [master development prompt](MASTER_DEVELOPMENT_PROMPT.md) and phase prompts allocate work. Legacy specifications/code may clarify a documented question on a read-only basis. G-01/OD-07 exclude legacy implementation and data reuse.

## Current implementation and ownership

The Participant branch has Expo Router, shared theme/form controls, Express REST routes, mysql2 persistence, versioned consent, registration and JWT/opaque-refresh session handling. Actual mobile routes include welcome, registration, login, protected home, profile and editor. Runtime package manifests declare Expo ~58.0.26, React Native 0.88.1, React 19.3.0, TypeScript ~6.0.3, Express ^5.3.0 and mysql2 3.24.6. Package ranges are implementation evidence, not new approvals.

Prior local execution verified M01–M04 plus six Profile batch entries on MariaDB 10.4.32. The previous live API test covered three role profiles, photos, role switching, completion and isolation. Prior automated evidence is 71 backend tests, lint, typecheck and syntax checks. This documentation pass did not rerun them. Identity evidence/review, password recovery/verification and complete role dashboards are not established by these checks. The Admin handover at `origin/feature/faiza-admin` checkpoint `7c2e930aa6b0380f4fc033738628776c84e49a61` describes candidate persistence adapters and unresolved enablement. That checkpoint is separate from the Participant branch.

Alvi owns the Participant features and shared mobile foundation except Deal Manager. Faiza owns the complete separate Web Admin and Deal Manager modules. Faiza syncs published Participant changes against the same database architecture. Coordinate at identity review, account/session suspension, Business moderation, Connection-to-Deal eligibility, Deal delegation, finance and Deal Chat interfaces. Follow [migration governance](../database/migrations/README.md). Compatible local Participant migrations fall under standing authorization; breaking shared changes need joint review.

## Phase progress

Allowed labels are NOT STARTED, PARTIALLY IMPLEMENTED, IMPLEMENTED — VERIFICATION REQUIRED, IN PROGRESS, BLOCKED, READY FOR OWNER REVIEW and OWNER APPROVED — COMPLETE. NOT STARTED here means no implementation evidence for that phase in the reviewed Participant baseline, not a statement about uninspected work on other branches.

| Phase | Phase prompt | Implementation status | Feature dependencies | Lead | Owner acceptance |
| --- | --- | --- | --- | --- | --- |
| 00 | [Project Foundation & Design System](phases/PHASE_00_FOUNDATION.md) | PARTIALLY IMPLEMENTED | — | Alvi | No recorded acceptance |
| 01 | [Authentication & Account Management](phases/PHASE_01_AUTHENTICATION.md) | PARTIALLY IMPLEMENTED | 00 | Alvi | No recorded acceptance |
| 02 | [User Profiles & Verification](phases/PHASE_02_PROFILE_VERIFICATION.md) | PARTIALLY IMPLEMENTED | 00, 01 | Alvi | No recorded acceptance |
| 03 | [Home, Dashboard & Navigation](phases/PHASE_03_HOME_DASHBOARD.md) | PARTIALLY IMPLEMENTED | 01, 02 | Alvi | No recorded acceptance |
| 04 | [Business & Opportunity Management](phases/PHASE_04_BUSINESS_MANAGEMENT.md) | NOT STARTED | 01, 02, 03 | Alvi | No recorded acceptance |
| 05 | [Discovery & AI Matching](phases/PHASE_05_DISCOVERY_AI_MATCHING.md) | NOT STARTED | 02, 03, 04 | Alvi | No recorded acceptance |
| 06 | [Connections, Applications & Staged Disclosure](phases/PHASE_06_CONNECTION_DISCLOSURE.md) | IN PROGRESS | 02, 04, 05 | Phase 06.1/06.2 conditionally accepted; Phase 06.3 implementation complete for owner review, production fail-closed and device verification outstanding |
| 07 | [Business Team, Hiring & Permission Management](phases/PHASE_07_TEAM_PERMISSIONS.md) | NOT STARTED | 02, 04, 06 | Alvi | No recorded acceptance |
| 08 | [Deal & Investment Management](phases/PHASE_08_DEAL_INVESTMENT.md) | NOT STARTED | 06, 07 | Faiza | No recorded acceptance |
| 09 | [Finance, Funding & Portfolio](phases/PHASE_09_FINANCE_PORTFOLIO.md) | NOT STARTED | 08 | Alvi | No recorded acceptance |
| 10 | [Communication, Reputation & Premium](phases/PHASE_10_COMMUNICATION_TRUST_PREMIUM.md) | NOT STARTED | 07, 08 | Alvi | No recorded acceptance |
| 11 | [Final Integration, Quality Assurance & Release Readiness](phases/PHASE_11_FINAL_INTEGRATION_RELEASE.md) | NOT STARTED | 00, 01, 02, 03, 04, 05, 06, 07, 08, 09, 10 | Alvi | No recorded acceptance |

Update each row with evidence commit/build, device results and dated owner approval as the phase advances. Dependencies are contract/data dependencies and may be transitive. Phase assignment still follows explicit owner authorization.

## Feature and requirement allocation

| Phase | Mobile feature specifications | Mobile groups / special IDs | Backend groups |
| --- | --- | --- | --- |
| [00](phases/PHASE_00_FOUNDATION.md#mobile-requirement-index) | FEAT-032 FEAT-033 | ARC MOB OBJ SCP SEC PRV | BE-GEN, BE-CLI, BE-NFR, BE-SEC, BE-AUD, BE-REF |
| [01](phases/PHASE_01_AUTHENTICATION.md#mobile-requirement-index) | FEAT-001–003 | AUTH ROL-002 | BE-AUTH |
| [02](phases/PHASE_02_PROFILE_VERIFICATION.md#mobile-requirement-index) | FEAT-004–008 | PRO VER ROL-003 | BE-USR, BE-VER |
| [03](phases/PHASE_03_HOME_DASHBOARD.md#mobile-requirement-index) | FEAT-030 | DSH | BE-DSH |
| [04](phases/PHASE_04_BUSINESS_MANAGEMENT.md#mobile-requirement-index) | FEAT-009–010 | BIZ | BE-BIZ, BE-DOC |
| [05](phases/PHASE_05_DISCOVERY_AI_MATCHING.md#mobile-requirement-index) | FEAT-011–014 | DSC AI PRO-009 | BE-DSC, BE-AI |
| [06](phases/PHASE_06_CONNECTION_DISCLOSURE.md#mobile-requirement-index) | FEAT-015–017 | CON DIS ROL-004 ROL-005 | BE-INT, BE-DIS |
| [07](phases/PHASE_07_TEAM_PERMISSIONS.md#mobile-requirement-index) | FEAT-034 | BRM | BE-ROL |
| [08](phases/PHASE_08_DEAL_INVESTMENT.md#mobile-requirement-index) | FEAT-018–022 | DLR NEG AGR MIL INV | BE-DLR, BE-NEG, BE-AGR, BE-MIL, BE-INV |
| [09](phases/PHASE_09_FINANCE_PORTFOLIO.md#mobile-requirement-index) | FEAT-023–024 FEAT-027 | FIN PTF PAY | BE-FIN, BE-PAY |
| [10](phases/PHASE_10_COMMUNICATION_TRUST_PREMIUM.md#mobile-requirement-index) | FEAT-025–026 FEAT-028–029 FEAT-035 | NTF REP PRM UMSG | BE-MSG, BE-NTF, BE-REP, BE-PRM |
| [11](phases/PHASE_11_FINAL_INTEGRATION_RELEASE.md#mobile-requirement-index) | FEAT-031 | REL ADM AC NFR LOAD PERF ROL-001 ROL-006 ROL-007 | BE-ADM, BE-TST, BE-AC |

Each phase gives API, DB and test catalogue references and a mobile row index. Source catalogue IDs refer to draft/conditional contracts where applicable; mapping is not approval. FEAT-001–035 are allocated once. `AUTH-015` is Faiza’s Admin dependency in Phase 11, never a Participant login option. `PRO-009` is allocated to Phase 05, with Phase 02 supplying profile data. `PRO-010` and dashboard portfolio, verification and Deal widgets consume the features that produce those data. Phase 00 owns reusable `MOB` behavior; every applicable screen implements it. Phase 11 owns the cross-cutting `AC`, security, performance and release evidence, while feature phases run their relevant checks immediately. Admin-only catalogue entries are dependencies and remain within Faiza ownership. Historical audit rows, provenance IDs and future scope are not new implementation work.

## Sequencing conflicts and decisions

- **01 → 02:** registration can collect sourced role fields in onboarding if the approved variant permits it. Email/phone account verification and identity Tier 1 are separate. Phase 02 keeps editor/photo work independent of unapproved protected evidence storage; identity submission and review require the Admin dependency before that journey can pass.
- **03 → 04–10:** Phase 03 ships only cards backed by approved live data. Later phases supply authorized aggregates, route actions and explicit empty states. Define metrics under DEC-040 before display.
- **04 → 05 → 06:** private draft data is not a Discovery data source. Publication/pre-approval depends on DEC-031. Discovery must apply protection before ranking or counting. Phase 06 milestones are relationship stages; cross-check NDA/Connection order with G-08 before Phase 08 Deal creation.
- **07 → 08–10:** Business grants precede any dependent delegated action. Phase 08 owns exact Deal delegation/confirmations. Phase 09 owns financial versions, attestation and funding. Phase 10 owns conversation access and notifications; Deal UI wiring remains Faiza-owned. Neither releasing ordinary milestone status nor completing the core Deal path depends on later monetary records.
- **Release vs development phases:** verify G-07/R1 allocations independently. DEC-015/042 govern scoring and external AI; DEC-006 governs type-specific placement and terms; BR-DEC and MSG-DEC families remain scoped decisions. G-10 scoped demo authorization does not settle wider release or deployment decisions. DEC-026, DEC-048–051 and OD-04/05/10/11 remain applicable where unresolved. Keep formal profile completion and cross-participant visibility pending outside approved demo behavior.

## Coverage and next assignment

This index maps feature families and Appendix J entries, with cross-cutting and related module scopes attached to named phases. It is a planning trace, not a per-row approval or implementation audit. At phase entry reconcile each source row and variant against the current Decision Register and record explicit exclusions, duplicate references and unresolved requirements. Start with an owner-assigned Phase 00 re-baseline of the existing shell and design system. Reuse verified work and finish that phase’s design and device acceptance before proceeding.

## Phase 06.4A bounded delivery scope - 2026-12-17

Phase 06.4A delivers the NDA version/request/acceptance evidence foundation and minimal Founder/viewer screens in parallel. It reuses Phase 06 Connection Detail, central theme, exact active-role auth, Stage 2 provenance and `legal_document_versions`. Production text/approval and ordinary-development activation remain unavailable. Stage 3/4 authorization, advanced projections, protected document delivery and Phase 06.4B/06.4C are expressly deferred until separate owner assignment.