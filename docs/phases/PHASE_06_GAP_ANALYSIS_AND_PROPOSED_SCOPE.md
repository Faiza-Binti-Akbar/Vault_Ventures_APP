# Phase 06 — Current Gap Analysis and Proposed Scope

**Project:** Vault Ventures Mobile App  
**Planning date:** 2026-12-16 (Asia/Dhaka)  
**Branch/commit context supplied by owner:** `feature/alvi-profiles` / `44cf9fd75d190d504c1881d86d08225d7d342a38` (Git metadata could not be independently verified because Git reported a dubious-ownership warning; no Git configuration was changed.)  
**Status:** planning only; no Phase 06 application code, schema, migration, or test was changed or run.

## 1. Authority and method

Root and mobile `AGENTS.md`, `MASTER_DEVELOPMENT_PROMPT.md`, `MOBILE_DEVELOPMENT_ROADMAP.md`, `PHASE_06_CONNECTION_DISCLOSURE.md`, Decision Register Revision 6, Mobile Functional Master Specification v2.1, Backend Functional Specification, API Contract, Database Design, Testing Specification, Legacy Capability Register, Phase 04 Business/lifecycle contracts and Phase 04.12/Phase 05.5 reports were inspected for relevant requirements. Source inspection was limited to Participant auth/role, Business lifecycle, discovery/matching/bookmarks, Phase 04 documents/files, dashboards/navigation, migrations and corresponding service routes. The legacy audit was not repeated; its owner-supplied static findings are recorded separately.

Authority labels in this report distinguish: approved scoped requirements; source facts; proposal/assumption; pending owner decision; and unverified runtime behavior. Roadmap mappings do not themselves approve draft/conditional contract variants. DEC-017, DEC-016, DEC-031 and G-08/DEC-043 remain pending where relevant. No pending option is treated as implemented policy.

### Requirement identifiers verified

- Roadmap Phase 06 maps `FEAT-015–FEAT-017`, `CON`, `DIS`, `ROL-004`, `ROL-005`, `BE-INT`, and `BE-DIS`.
- MPS contains FEAT-015 (interest, connection and application), FEAT-016 (staged disclosure), FEAT-017 (NDA), CON-001..005, DIS-001..016, ROL-004 and ROL-005.
- Backend catalogue contains BE-INT-001..007 and BE-DIS-001..012.
- API E045..E050 and Database DB-E033..E039 are draft/contract mappings with conditional variants; existence in a catalogue is not implementation or approval.
- Phase 04 protected files use `business_documents`, `protected_files`, `business_file_access_events`, and business evidence/document version records. They are not Phase 06 `document_access_logs` and do not yet prove viewer access policy.

## 2. Current implementation evidence and ratings

Ratings refer only to the observed repository evidence, not production readiness. `Unverified` means source or runtime evidence is insufficient. Ratings use a 0–10 scale; no score is assigned where a system is absent or a dynamic runtime was not observed.

| Area | Current evidence and classification | Evidence-based rating |
|---|---|---:|
| Authentication and active-role authorization | Implemented Participant auth/session and active-role middleware; role-specific data is keyed by `account_roles`. Role switching/session cache stale-response behavior is foundational and documented; Phase 06 request flows do not yet exist. | 7/10 foundation; Phase 06 paths unverified |
| Founder Business ownership | Implemented owner-scoped Business APIs and Founder-only write gate. Owner identity is `owner_account_role_id`; use this role identity in relationship authorization. | 8/10 reusable boundary |
| Investor/Professional role identity | Implemented distinct `account_roles`, profile stores and active role. No interest/relationship uniqueness model exists yet. | 7/10 identity foundation |
| Published Business eligibility | Business lifecycle has genuine Admin-review-required submission and explicit Founder publication events. Discovery queries require `published`, `approved`, current publication event, owner actor, and current revisions. Production discovery/matching stays fail-closed pending genuine Admin lifecycle integration. | 8/10 policy/source foundation; production availability blocked |
| Immutable approved Business snapshots | Implemented Phase 05 publication-bound immutable matching projections with snapshot digest/version and current revision validation. Projection supports matching; it is not a relationship or disclosure snapshot. | 8/10 for matching projection only |
| Discovery/matching consents | Implemented purpose-separated role/business-bound consent events and Phase 05.3 general discovery, match-candidate consent. Matching requires eligible consent and remains production locked. These consents do not authorize interest or disclosure. | 8/10 for existing scope |
| Saved items | Implemented role-owned private bookmarks, bounded retrieval, idempotent save semantics, and opaque unavailable targets. Bookmarking confers no contact/disclosure rights. | 8/10 for saved-item scope |
| Existing relationship/application infrastructure | No Participant interest, application, Connection, disclosure relationship, NDA response, or stage-event API/module or mobile screen found. Contract drafts and migrations absent from repository. | 0/10 implementation; requirements remain gated |
| Identity verification tiers | Account tier state and verification-facing Participant UI/API foundation exist, but genuine Tier 1 submission/review integration and dynamic Phase 06 authorization were not verified as an end-to-end production path. | 4/10 foundation; Phase 06 gate unverified |
| Phase 04 protected files | Implemented private local file storage, PDF collection, classification tags, immutable file/version metadata, replacement/detachment and Founder access-event history. Current Phase 04 local/synthetic gates and OD-05 production storage limitations apply. No Phase 06 viewer read route or per-party stage/NDA/tier projection was found. | 8/10 owner file lifecycle; viewer authorization absent |
| File replacement and access audit history | Owner-visible Phase 04 file operation/access history survives replacement/detachment with immutable file identity. It records owner-side events, not the required Stage 2+ viewer access audit projection. | 8/10 owner history; Phase 06 viewer audit missing |
| Dashboard/navigation | Role-specific premium dashboard and centralized theme/navigation exist; dashboard has real profile, discovery/match, saved and Business summaries plus loading/error/empty/locked patterns. Navigation has no Connections or Applications destination, summaries or lifecycle states. Actual signed-in runtime/device rendering remains unverified by Phase 05.5. | 7/10 structure; runtime unverified |

### Current architectural facts relevant to scope

- No `interests`, `applications`, `connections`, `disclosure_relationships`, `disclosure_stage_events`, `nda_responses` or `document_access_logs` table exists in current migrations. The API contract's E045..E050 and Database Design's DB-E033..E039 are target contracts only.
- Draft Database Design proposes `interests` unique by account-role and Business, `connections` on mutual interest, independent Professional `applications`, and Business-viewer disclosure state. It describes statuses/keys as proposed and expressly leaves DEC-017 variants pending. It must be reconciled before schema approval.
- `listing_suspended_at` is not in the Participant migration evidence inspected. Phase 06 must not assume it exists; use the approved lifecycle/current Admin contract when available.
- `business_file_access_events` logs Phase 04 owner operations. It is not a drop-in substitute for viewer read audit; preserve and extend existing file operation/audit boundaries without duplicating upload/version storage.
- Dashboard uses existing theme and role-specific components. Phase 06 screens should extend those structures, not change palette or add fabricated dashboard metrics.

## 3. Legacy versus current versus proposed capability matrix

“Legacy finding” is the externally supplied static audit, not independent Codex inspection. “Current” is repository source evidence above. Proposed scope is bounded by approved contracts and pending decision gates.

| ID / capability | Supplied legacy finding | Current Participant | Proposed handling |
|---|---|---|---|
| P6-01 counterparty interest | Interest existed; unilateral interest auto-unlocked Stage 2 without Founder approval. | No interest flow. Discovery/saved items are separate and fail-closed. | Interest alone creates a pending record. Apply only the owner-approved Stage 2 rule after DEC-017; never infer disclosure from match/bookmark. |
| P6-02 Founder outreach | Founder express interest failed without prior disclosure. | Founder can browse opt-in public profiles under Phase 05.3 consent, but no outreach/interest API. | Add Founder-originated interest to eligible role identities and an owned eligible Business, without requiring prior counterparty interest. Requires a canonical interest model and explicit response policy. |
| P6-03 reciprocal interest | Partial/inconsistent. | Missing. | Two-sided, party-scoped state machine; mutual confirmation creates exactly one Connection atomically. |
| P6-04 decline/withdraw/re-express | Only active state; policies absent. | Missing. | No transition can be invented. Decide initiator withdrawal/cancel, Founder decline effects, counterparty decline, terminal/re-expression behavior and idempotent retries. DEC-017 decides re-expression and related disclosure branch. |
| P6-05 listing/status | GET caused writes/N+1; eligibility inconsistent. | No relationship GET. Discovery/bookmark reads are bounded and source-level read-only patterns. | Cursor/page bounded GET, stable order, role+Business authorization in SQL/service, no writes, no N+1; status and counts derived only from persisted rows. |
| P6-06 applications | Connection relabeled as application; fabricated metadata/timeline. | No application entity or UI. | Distinct application entity with truthful audit history and Founder/Professional visibility. Avoid hiring/interview/offer/employment semantics until approved Phase 07 boundary. |
| P6-07 mutual Connection | Transactional creation existed. | Missing. | Unique role-scoped parties + Business invariant, row locks/transaction, concurrency-safe idempotency; no Deal creation. |
| P6-08 four-stage disclosure | Readiness leak, unapproved access, identity uniqueness bug, unreliable client stage, absent wired Stage 4/revocation. | No disclosure routes/tables. Phase 05 teaser projection is allowlisted and production locked. | Preserve `business-teaser-v1`; server computes per Business × viewer role stage; omit restricted fields; append immutable stage events; Stage 3 requires both exact-version NDA accepts + viewer Tier 1; Stage 4 requires explicit Founder action. Enable stages only as decisions and data projection become approved. |
| P6-09 bilateral NDA | Hardcoded/unversioned/overwritten evidence and role collision. | No NDA implementation or approved template text. Legal versions table exists but no supplied approved NDA content. | Require owner-approved exact versioned document before acceptance UI/API; immutable separate role-scoped acceptance/decline records and timestamps. No invented signature/hash/text or expiry/revocation. |
| P6-10 protected documents | Secure storage/access checks existed; UI absent. | Phase 04 owner upload/replacement/version/access history exists; Phase 06 viewer path absent. | Reuse Phase 04 file identity, storage and immutable version APIs. Re-authorize every metadata/content read against current Business, stage, role, Tier and NDA. Fail-closed audit. Classify stage through Founder-controlled metadata only after stage fields are approved. |

## 4. Proposed architecture and dependencies

1. **Identity/principal:** derive account, account-role and active role from authenticated server session. Never accept a client-supplied party identity. Founder-originated actions bind to an owned Business and its current eligible publication revision.
2. **Eligibility:** use the canonical Business lifecycle and genuine Admin approval plus explicit Founder publication and current revision checks. Keep production fail-closed until Admin integration is real. Do not add legacy-named status columns or treat `listing_suspended_at` as present.
3. **Interest:** role-scoped party-to-Business records; independent originator/recipient states; explicit lifecycle and uniqueness policy; no relationship grant from scoring, discovery consent, or bookmark. Founder outreach and counterparty outreach are both supported by the contract, subject to approved action policy.
4. **Applications:** separate Professional application entity, with explicit application scope and truthful persisted status events. Do not label a Connection an application. `Applied / Under Review / Interview/Negotiation / Offer / Joined / Declined` appears in MPS, but Backend Functional Specification marks a unified lifecycle assumption and Legacy Capability Register X08 places hiring pipeline at Phase 06/07 product-contract boundary. Restrict Phase 06.1 to an application record/status only after owner resolves fields and which statuses belong before Phase 07.
5. **Connection:** unique Business + two account-role identities; transactionally created only after approved mutual condition. Constraint and transaction settle races. Keep separate from application and Deal. G-08/DEC-043 is a Deal sequencing decision and blocks Deal integration, not this core Connection invariant; Phase 06 creates no Deal.
6. **Disclosure:** server-owned current projection per Business × viewer account-role; Stage 1 strictly allowlisted; stages/event history immutable; no client `stage` parameter; lock projection omits restricted values. Each subsequent read recalculates access from current lifecycle, relationship, tier, NDA version/acceptances, and revocation state.
7. **NDA:** read immutable approved template version; accept requires exact version after the required reading interaction; store one immutable party/role/version/timestamp response per response event. Decline remains auditable. Exact NDA text is absent (CF-11), so acceptance cannot activate until owner supplies/approves content and version process.
8. **Documents:** retain Phase 04 `protected_files`, immutable evidence versions, replacement and owner event history. Add viewer access logging as an append-only authorization outcome/delivery event, in a fail-closed transaction before returning content. Define stage classification and safe locked metadata before UI/API. Never reveal storage key, raw path, protected file ID, or confidential filename outside approved locked metadata.
9. **API:** target E045..E050 are planning references, not implementation authorization. E045 only Investor/Professional is narrower than legitimate Founder outreach; propose a role-neutral action endpoint or equivalent explicit command only after contract amendment/approval. All list/detail GETs remain read-only, cursor-bounded, indexed and role/Business scoped. Do not let URL/query body parameters set party, stage, role, or NDA state.
10. **Mobile:** minimal usable screens are delivered with each milestone: role-specific interest inbox/outbox and detail; Professional application tracker only when lifecycle approved; Business-specific Connection list/detail; server-derived stage indicator, factual locked explanation, versioned NDA reader/acceptance, and protected documents as their gates activate. Reuse theme/dashboard sections; add loading, empty, retryable error, denial/locked and acknowledged-success states. Clear sensitive cache on account/role/Business switch and discard stale responses.
11. **Dashboard:** show only server-backed counts for incoming/outgoing pending interests, active Connections, and applications once real entities exist. Do not show match totals as relationship counts or synthesize activity timelines. Add quick actions/sections after their API is available.
12. **Later boundaries:** Phase 07 owns interview, offer, onboarding, employment/team membership and full hiring semantics. Phase 08 owns Connection-to-Deal eligibility/state sequence under G-08/DEC-043. No Deal creation, negotiation, Deal Room, investment agreement, funding, portfolio or messaging is part of Phase 06.

## 5. Lightweight database health verification

The API's approved local environment was used through mysql2 against `127.0.0.1:3307/vault_ventures_mobile`. No credential value was printed or recorded. Checks were read-only except that the existing dotenv library loaded local configuration.

| Check | Result |
|---|---|
| Authenticated application connectivity | Passed as `vault_mobile_app@localhost`; endpoint `127.0.0.1:3307`, schema `vault_ventures_mobile`. |
| `SELECT 1` | Passed (`1`). The repository command `npm.cmd run db:check` also passed. |
| Server/version | `10.4.32-MariaDB`. |
| Expected database availability | Passed: selected database was `vault_ventures_mobile`. |
| Migration ledger | Read-only query succeeded; 31 rows readable; latest recorded version `20261211144000_business_evidence_history_index`. Later Phase 05 migration files are not recorded in this schema. |
| Phase 04/05/06 table availability | Present: `accounts`, `account_roles`, `businesses`, `business_submissions`, `business_documents`, `protected_files`, `business_file_access_events`, `readiness_assessments`. Missing: `matching_consents`, `participant_discoverability_consent_events`, `participant_bookmarks`, and all Phase 06 target entities `interests`, `applications`, `connections`, `disclosure_relationships`, `disclosure_stage_events`, `nda_responses`, `document_access_logs`. |
| Application grants | `SHOW GRANTS FOR CURRENT_USER()` succeeded. The application account has SELECT/INSERT/UPDATE/DELETE/CREATE/REFERENCES/INDEX/ALTER on the expected schema, plus pre-existing grants to many synthetic QA schemas. Unrelated grant records are intentionally not reproduced here. The verified scope is broader than least privilege; assess separately before production. |
| Repaired `mysql.db` system table | Not queried. It was outside the database's read-only application schema check and no need was established to access unrelated grant records. Owner's supplied repair report is recorded as context, not independently reverified. |

One initial metadata query failed due to MariaDB syntax around an unquoted alias; the corrected read-only query succeeded. A first output-mapping attempt used mysql2 result key casing incorrectly; the corrected table-presence query succeeded. No repair, seed, migration, reset, or write SQL was issued. The live DB checks do not prove file storage availability, table row correctness, Admin integration, or Phase 06 behavior.

## 6. Consolidated owner decisions

Options below are proposals for owner decision, not current implementation policy. Benefits/risks describe product consequences. “Phase 06.1 blocker” means the recommended core cannot be delivered truthfully without the choice. A dependent branch may be excluded while independent work proceeds.

| Decision / references | Options and benefits/risks | Recommendation and reason | Blocks |
|---|---|---|---|
| Interest initiation and reciprocal boundary — FEAT-015, CON-001, BE-INT-001/002; API E045..047 | A. Both Founder and counterparty may initiate; broad legitimate outreach, but needs directional state and recipient rules. B. Only Investor/Professional initiate; simpler, but leaves the explicit Founder-outreach defect unresolved. | **A.** Supports FEAT-015 reciprocity and P6-02 while avoiding prior-interest prerequisite. Require an eligible owned Business for Founder side, party authorization, explicit response, and no access grant from unilateral interest unless separately approved. | Yes for endpoint shape; eligibility existing contracts can be reused. |
| Stage 1→2 rule — DIS-002, BE-DIS-002, DEC-017 | A. Interest auto-grants Stage 2, Founder may later decline/revoke; fast but exposes extended fields before Founder response. B. Hold Stage 1 until Founder approves; safer and aligned with the requested disclosure caution, but changes MPS default and adds explicit Founder approval state. C. Mutual interest advances to Stage 2; reciprocal but also changes the stated default and couples disclosure to connection. | **B.** For a conservative privacy policy, require explicit Founder approval before Extended disclosure, while retaining mutual Connection as a separate condition. This requires a scoped MPS/backend contract amendment; recommendation does not override DEC-017. | Does not block a 06.1 interest/Connection foundation if stage remains Stage 1; blocks Stage 2 activation (06.3). |
| Decline/withdraw/cancel/re-expression — CON-005, DIS-004/006, BE-INT-003/008, DEC-017 | A. Terminal decline, viewer cannot re-express; simplest and prevents repeated pressure, but may need a correction/recovery path. B. Founder reset then new interest; explicit control and history, but more actions/state. C. Allow new expression after cooldown; lower friction but needs abuse/cooldown rule. Separately: allow initiator withdrawal before response or prohibit; add NDA withdrawal/expiry or keep undefined. | **B** for re-expression (Founder reset creates a new event, never overwrites decline); **allow initiator withdrawal only while pending**, as an explicit separate event; do not add NDA expiry/withdrawal in this scope absent policy. Define counterparty decline and post-Connection closure independently. Owner must decide all branches. | Decline/re-expression rules block final 06.1 lifecycle/status completion, but may be isolated behind pending decision; NDA expiry/withdrawal only later 06.4. |
| Professional application fields and lifecycle — FEAT-015, CON-003, BE-INT-004, DB-E034, DB-DEC-18, X08 | A. Separate application entity with status events and only Applied/Under Review/Declined in 06; later hiring statuses Phase 07. Honest separation, extra table. B. Applications are interests with a type; less schema, but conflates employment with Connection and is rejected by the legacy finding. C. Defer applications entirely to Phase 07; avoids unresolved fields but omits MPS FEAT-015. | **A**, with owner decision on minimum application payload, whether Founder can update Under Review/Declined, and which transition creates/does not create a Connection. Reserve Interview/Negotiation, Offer, Joined, onboarding and membership to Phase 07. | Genuine application record needs decision/schema approval for 06.1; later statuses need Phase 07 only. |
| Tier 1 before interest, Connection and disclosure — ROL-005, CON-004, DIS-003, DEC-016 | A. Tier 0 may browse/interest; require Tier 1 only to accept/activate Stage 3 NDA; minimum friction and matches MPS. B. Tier 1 before interest/Connection; higher trust, but unsupported by current rule and suppresses outreach. C. Require Founder Tier 1 too; extra assurance but no approved Founder rule. | **A.** MPS explicitly allows Tier 0 interest; ROL-005 gates Stage 3+ viewer. Keep existing publish eligibility for Founder; do not add a new Founder tier. This recommendation is bounded to Phase 06 and does not resolve DEC-016's phone/SMS choice. | No for 06.1; yes for activation of Stage 3 until exact Tier 1 verification/review integration is real. |
| Exact Stage 2 and Stage 4 fields — DIS-009/013, BE-DIS-006, DB-E022 | A. Owner-approved field-by-field allowlist, typed projections and locked metadata; precise and safer, but needs owner content mapping. B. Reuse proposed `min_stage` JSON group boundary as-is; quick but field mapping is explicitly UNKNOWN and risks over-disclosure. | **A.** Stage 1 teaser remains the canonical `business-teaser-v1`; document fields/labels and Business section mapping for each role before activation. Stage 4 should contain only explicitly approved full-proposal fields. | 06.1/02 not blocked; Stage 2/4 activation is blocked. |
| NDA template/version and separate acceptance — DIS-005/007, BE-DIS-007, DB-E007, CF-11 | A. Owner supplies and approves exact confidentiality text/version/hash, then each party separately accepts that version with UTC timestamp and role identity. B. Use demo placeholder or generated text; enables UI but fabricates legal content and is prohibited. | **A.** Require immutable exact-version evidence, separate accept/decline per party, original timestamps/history, and explicit confidentiality-only copy. No typed signature claim unless separately specified. | No for 06.1; hard blocker for NDA viewer/acceptance and Stage 3 (06.4). |
| NDA decline, re-request, expiry and revocation — DIS-006/008, BE-DIS-008, DEC-017 | A. Record decline, retain history, allow a new request only after an explicit Founder-initiated new version/request; no expiry or withdrawal. B. Add expiry/withdrawal; clearer validity but requires terms and effects on existing Stage 3 documents. | **A** as narrowest; the original decline remains immutable, a new request/event never overwrites it. New-version handling must be decided before coding. | 06.1 no; 06.4 acceptance lifecycle partly blocked until re-request/version rule is decided. |
| Connection closure and disclosure effect — CON-002, DIS-010/011, BE-INT-006, DEC-017 | A. Close Connection and revoke Stage 2+ on all later reads; strong privacy, but needs audit/history and role-visible reason. B. Close listing only, retain disclosure; preserves continuity but risks lasting access. C. Keep Connection active and model disclosure revocation separately; precise but more state. | **A.** A closed relationship should deny subsequent protected reads immediately and append a reasoned event; retain historical Connection and audit. Define who may close and whether the other party is notified. | Yes for 06.2 lifecycle; no for initial mutual creation in 06.1. Stage revocation implementation belongs 06.3+. |
| Stage 4 Founder confirmation and revocation — DIS-003/004/010, BE-DIS-004/005 | A. Explicit per-viewer Founder confirmation; may be revoked by Founder, future reads downgrade and audit. B. Confirmation irreversible; simpler but cannot correct mistaken access. | **A.** MPS requires explicit confirmation but does not settle revocation; reversible current authorization with immutable grant/revoke history best contains mistakes. No client stage parameter. | Stage 4 only, later 06.4/06.5; not 06.1. |
| Protected document stage and safe locked metadata — DIS-008/011, BE-DIS-006/011, BE-DOC-005, OD-05 | A. Founder assigns Public/2/3/4 using existing Phase 04 document controls; locked UI displays only approved filename + stage tag; authorize every content request and fail closed if audit unavailable. B. Infer document stage from slot/kind or omit locked metadata; easy but source has no reliable mapping and risks leakage. | **A**, after owner confirms stage-tag vocabulary and filename safety. Reuse protected file IDs/versions/storage; viewer access audit must be separate from owner file history and fail closed. Production media/storage remains OD-05 gated. | Later 06.5; not 06.1. |
| Founder outreach eligibility / published Business source — P6-02, BE-INT-001, DEC-031, Phase 04.6 and Phase 05.5 | A. Require active owner role, currently Admin-approved submission, explicit Founder publication event, current revision and lifecycle eligibility. B. Permit submitted/unapproved Businesses or infer from draft state; risks exposing unapproved content. | **A.** Reuse Phase 04.6 publication contract and Phase 05 matching eligibility predicate; production remains fail-closed until real Admin integration. Do not invent suspension columns. | Yes for actual production-originated Founder interest until Admin integration; synthetic isolated fixtures only in explicitly authorized future test milestone. |
| Connection-to-Deal order — FEAT-015 outputs, API E051, G-08/DEC-043 | A. No Deal in Phase 06; Phase 08 decides trigger/state sequencing. B. Auto-create Deal on Connection; simplifies transition but conflicts with pending G-08 and phase boundary. | **A.** Preserve Connection as a complete relationship entity and stop before Deal. | No for 06.1; blocks only Phase 08 Deal creation/integration. |

### Already settled or bounded — do not reopen

- Four conceptual disclosure stages; per Business/viewer relationship; server-side stage authority; no skipped stage; Stage 4 requires explicit Founder action; Stage 3+ needs mutual NDA and viewer Tier 1 — MPS ROL-004/005 and DIS-001/003/005, with conditional source labels retained.
- Match scores and bookmarks do not grant disclosure or relationship access — MPS/Phase 05.3 scoped approval and DIS-014 rule family.
- Stage 1 uses existing `business-teaser-v1` approved allowlist; no private Readiness, financing details, documents or owner contact.
- Published Business requires Admin-reviewed approved submission plus explicit Founder publication/current revision; production discovery/matching remains fail-closed until genuine Admin integration (Phase 04.6 scoped approval, DEC-031 pending, Phase 05.5).
- Protected Phase 04 files and immutable versions are reused; no duplicate upload/version/storage subsystem.
- No automatic Deal; no Phase 07 employment or Phase 08 Deal Room scope is included here.

## 7. Refined milestone sequence

The requested 06.1–06.7 sequence is retained with dependencies tightened. Ship a small functional mobile surface with each backend slice. A milestone may implement only the branch whose owner decisions and dependencies are resolved; its acceptance requires explicit handling of excluded branches rather than implicit defaults.

### Phase 06.1 — Interest, applications and atomic Connection foundation

- **Scope:** role-scoped interest create/list/respond; Founder-originated outreach; bidirectional response; atomic idempotent mutual Connection; separate genuine Professional application record only after its minimum fields and statuses are approved. No disclosure grant, Deal, hiring, or fake timeline.
- **Dependencies:** session/active-role; owned Business identity; approved published eligibility for Founder actions; DEC-017 lifecycle decisions or explicit exclusion of unresolved transitions; application contract decision. Genuine Admin publication integration for production eligible Business access.
- **APIs:** target references E045–E047 need extension for Founder-originated actor and approved response actions; bounded read-only E046. New/extended application API must be specified before implementation. No API-E-051 Deal route.
- **Database:** proposed DB-E033 interests, DB-E034 applications, DB-E035 connections; canonical role-specific composite uniqueness/FKs, append-only status events where history is required, supporting indexes, transaction and concurrency design. Reconcile Database Design drafts with approved lifecycle before migration. No live DB migration as part of planning.
- **Mobile:** minimal inbox/outbox, interest detail/response and pending/connected confirmation; optional Professional application tracker after its decision. Real states, loading/empty/error/retry and duplicate-submit protection.
- **Security:** identity from session; role/Business authorization; do not leak target existence; enforce active account/role and publication on every write/read; no matching/bookmark shortcuts; idempotency/version checks; all lists bounded.
- **Acceptance:** counterparty and Founder initiation round-trip; single mutual Connection under concurrent/retry requests; correct Business/role isolation; read-only GET confirmed; no Deal/disclosure state created; application remains distinct and only stored statuses render. If lifecycle decision is pending, ship no affected transitions.

### Phase 06.2 — Connection management and relationship lifecycle

- **Scope:** complete Connection list/detail, server statuses, filters and pagination, approved close/decline/withdraw actions and append-only history. No fabricated Match Score or last-activity values; omit fields without persisted source.
- **Dependencies:** 06.1 persisted entities; owner decisions on decline, withdrawal, closure, re-expression, notification and relationship history.
- **APIs:** read-only bounded E048 extension for cursor/status/Business filter; explicit state-action commands; safe server-derived status and timestamps.
- **Database:** lifecycle event/history and closure reason only as approved; unique keys remain stable; add indexes for party/status/Business sort; transaction/version protection.
- **Mobile:** Business-specific connections with All/Pending/Active/Completed only where states map to approved persisted transitions; detail and explicit close/decline confirmation; role-switch stale-result clearing.
- **Security:** party-only visibility; closed-state recheck; no writes inside GET; efficient bounded queries and no totals outside authorized scope.
- **Acceptance:** stable cursor pages with no duplicates; correct filters and counts; no N+1 scaling; closure visible to both parties according to approved policy; retries do not duplicate events.

### Phase 06.3 — Disclosure foundation: Stage 1 and approved Stage 2 only

- **Scope:** role-scoped Business/viewer disclosure row, immutable stage/decision events, Stage 1 teaser projection, explicit approved Stage 2 rule. Do not activate Stage 3 or 4.
- **Dependencies:** approved DEC-017 Stage 1→2/decline rule; exact Stage 2 field allowlist and safe document metadata; 06.1/06.2 relationships; current publication/Admin gate. Otherwise Stage 1 only and keep Extended unavailable.
- **APIs:** stage response derived server-side on Business/Connection; explicit approval/decline if selected; no client stage target or parameter; safe disclosure detail.
- **Database:** DB-E036/037 with Business + viewer `account_role_id` uniqueness and immutable event history; approved typed stage projections and indexed authorization predicates. No `listing_suspended_at` assumption.
- **Mobile:** stage indicator and factual locked explanations; no protected values in locked payload; screen distinguishes “interest pending” from “Extended access pending/available.”
- **Security:** canonical `business-teaser-v1` only; disclosure independent of match/bookmark; check eligibility/revision/relationship on each read; history append-only; event write failure denies advancement.
- **Acceptance:** role/Business cross-isolation, approved/unapproved visibility denial, no readiness leak, no stage skips, stale lifecycle/revocation denies; GET makes no database mutation.

### Phase 06.4 — Bilateral NDA and advanced disclosure

- **Scope:** approved immutable NDA version reader, separate party accept/decline, exact version evidence, Stage 3 only after both required accepts and viewer Tier 1; explicit Founder Stage 4 action. No expiry/withdrawal unless separately decided.
- **Dependencies:** owner-approved NDA text/version/hash and publication process (CF-11); owner decisions on decline/re-request and Stage 4 revocation; Tier 1 real review path; 06.3.
- **APIs:** E049/E050 only after contract amended for immutable event history and account-role parties; read-only current template/acceptance state; confirmation requests carry expected version/current stage, never target stage.
- **Database:** DB-E007 exact legal version, DB-E038 party-role response events, DB-E036/037 stage event; immutable timestamps and no overwrite; concurrency-safe last acceptance.
- **Mobile:** NDA scroll/read screen with exact version and separate Accept/Decline; “waiting on counterparty” from server; explicit Founder Stage 4 confirmation dialog; timestamp confirmation. No hardcoded agreement copy/signature.
- **Security:** Tier 1 check at acceptance and every protected read; active version bound; deny stale-version replay; role-scoped identity; no legal enforceability claim; no advancement on audit failure.
- **Acceptance:** each party's distinct event/time/version returned; dual acceptance under concurrency creates exactly one Stage 3 event; decline remains visible in authorized history; Stage 4 only Founder; no expiry behavior without approval.

### Phase 06.5 — Protected information and documents

- **Scope:** approved role-specific Stage 2–4 field projection, safe locked document metadata, authorized protected file reads, viewer access history. Reuse Phase 04 upload/replacement/immutable versions/owner history.
- **Dependencies:** final field and document-stage map; approved file/content delivery and OD-05 production policy; 06.3/06.4; secure stage-change/revocation decisions.
- **APIs:** extend existing document endpoints with viewer-specific metadata and content authorization; owner APIs remain owner-scoped. Do not create parallel upload/version endpoints.
- **Database:** minimal viewer access audit linked to Business, current version/file and account-role; immutable event plus delivery result; indexes for owner history; retention only under approved policy.
- **Mobile:** locked/available files list, safe explanations, authorized viewer/open state and Founder access-history view; no download link until authorized server response.
- **Security:** re-evaluate account/role, Business eligibility, relationship, current stage, tier, bilateral NDA and exact file version on every content read; fail closed if audit cannot commit; cross-Business isolation.
- **Acceptance:** Tier 0, missing NDA party, closed/revoked access and wrong Business denied without existence leak; successful Stage 2+ reads appear in Owner history; replacement leaves historic version/history intact.

### Phase 06.6 — Mobile workflow and dashboard integration

- **Scope:** polish and connect delivered slices, role-specific dashboard counts/next action, accessible navigation and consistent statuses. It is integration/finish work; screens are built earlier as above.
- **Dependencies:** real APIs and approved state meanings from prior milestones.
- **APIs/database:** no new entity or status for display convenience; counts are server-derived from authorized records and bounded/indexed.
- **Mobile:** add Connections/Applications destinations or contextual dashboard actions to existing architecture; preserve global palette; loading, empty, error/retry, locked, stale and acknowledged-success states; clear caches on role/account change.
- **Security:** reject stale writes/responses; no placeholders, demo values or inferred timelines/counts; screen reader labels and minimum touch targets.
- **Acceptance:** Founder/Investor/Professional journeys use actual server state; dashboard counts reconcile to authorized list; narrow-screen and accessibility review recorded on actual runtime.

### Phase 06.7 — Focused verification and acceptance

- **Scope:** requirement-focused API/service/mobile/database tests, security negatives, concurrency, authorization revocation, query bounds, migration checksum/upgrade checks in isolated synthetic schema, device walkthrough and owner acceptance.
- **Dependencies:** prior implementation and resolved owner decisions; explicit test DB/fixture authorization; real Admin interface at integration boundary. Production remains locked if Admin integration is absent.
- **Verification:** tests from Testing Specification TS-TC-033, TS-TC-023/024, TS-UI and relevant TS-SEC/UAT mappings, expanded to Founder-originated outreach, role collision, repeat/withdraw/decline and read-only GET/query count. No full regression/export/native build unless specifically included and resource-approved.
- **Acceptance:** all selected P0/P1 cases executed; exact failures reported; no security/data-integrity blocker; mobile/server/database round trip; owner physical-device review; no production readiness claim without genuine Admin lifecycle integration.

## 8. Actual blockers and readiness

### Hard blockers before production Phase 06 relationship writes

1. **Database target unavailable:** Phase 06 interest/application/Connection and Phase 05 match/bookmark migrations are absent from current development DB; no 06 schema exists. Planning did not migrate it.
2. **Business production eligibility integration:** DEC-031 remains PENDING, and Phase 05.5 records production discovery/matching locked pending genuine Admin approval, publication, moderation and revocation integration. Participant must not invent suspension state or bypass fail-closed behavior.
3. **Core lifecycle owner decisions:** DEC-017 leaves re-interest after decline and Stage 1→2 interpretation pending; MPS/Backend omit withdrawal/cancel/Connection closure details. Do not implement those transitions by inference.
4. **Professional application contract:** BE-INT-004 labels the unified lifecycle an assumption; application fields/record lifecycle and Phase 07 boundary need owner direction before DB-E034/API/mobile behavior is finalized.

### Later milestone blockers

- Stage 2/4 exact Business field mapping and safe file metadata (DIS-013) are not enumerated.
- NDA text/version content is absent (CF-11); DEC-017 NDA decline/re-request semantics and expiry/withdrawal are unresolved.
- DEC-016 remains pending for SMS/Founder tier interpretation; the existing MPS says Tier 0 may interest and ROL-005 places Tier 1 at Stage 3+, so do not extend the tier gate by assumption.
- OD-05 production storage/scanning/retention and file delivery policy remains external to the local Phase 04 implementation.
- Connection-to-Deal sequencing is G-08/DEC-043 pending and is Phase 08; do not create a Deal in Phase 06.

### Phase 06.1 readiness verdict

**Not ready to implement its full accepted scope.** Source and API/DB drafts provide a strong implementation outline for role-scoped interest and atomic mutual Connection, but actual DB tables and routes are absent; the approved publication integration is not production available; lifecycle details are pending; Professional application schema/status is conditional; and the proposed E045 actor contract omits Founder initiation. The owner can authorize a narrow preparatory implementation only after deciding the Phase 06.1 blockers and recording any explicit out-of-scope branches. No Phase 06.1 implementation should begin without explicit owner approval, as requested.

## 9. Checks run and not run

- Passed `npm.cmd run db:check` from `services/api`: authenticated application connection and `SELECT 1`.
- Passed additional read-only MariaDB checks: database/version, 31-row migration-ledger read, expected table existence and current-account grant visibility (unrelated grants not reproduced).
- Source/contract inspections only; no tests, application builds, Expo commands, full regression, browser automation, native build, seed, migration, database repair, database writes, or legacy access were run.
- Git status/HEAD could not be verified because Git rejected repository ownership as dubious. No global safe-directory configuration or Git mutation was made.

## 10. Owner-facing summary

The Participant app already has role-scoped identity, genuine Business lifecycle/publication safeguards, an allowlisted Stage 1 teaser foundation, purpose-specific discovery consent, bookmarks, and reusable protected-file storage/version/owner history. It has no interest, application, Connection, disclosure relationship, NDA or viewer document-access implementation. Phase 06 should add a role-scoped mutual-interest foundation with atomic Connections, keep Professional applications separate, and then enable disclosure only as owner decisions, exact field maps, NDA content and genuine Admin lifecycle integration become available. The live local DB check passed but confirmed that Phase 05/06 tables are not applied. Phase 06.1 is therefore **not ready for implementation approval yet**. No application code or database state was changed. Planning stops here pending explicit owner review and authorization.
