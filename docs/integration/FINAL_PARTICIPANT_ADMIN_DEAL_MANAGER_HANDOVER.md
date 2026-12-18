# Final Participant-to-Admin and Deal Manager Handover

**Project:** Vault Ventures Mobile App
**Audience:** Faiza (Admin and Deal Manager owner), Alvi (Participant/shared foundation), project owner
**Prepared:** 2026-12-19 (Asia/Dhaka)
**Purpose:** Implementation-facing integration handover. This does not approve pending decisions, production activation, migration execution, or Admin/Deal Manager implementation.

> **Status correction (Phase 06.9, 2026-12-19):** This handover was prepared while Phase 06.5 was paused for coordination. Phase 06.5 was subsequently resumed and completed for its approved Participant scope; see `docs/phases/PHASE_06_5_PROTECTED_DOCUMENTS_IMPLEMENTATION_REPORT.md`. Its implementation and migration remain local/unpublished in the inspected working tree. Historical statements below are retained as a record of the handover's original snapshot and should be read with this correction.

## 1. Evidence, branch and authority

### 1.1 Exact source state

- Participant branch: `feature/alvi-profiles`; published `origin/feature/alvi-profiles` commit `44cf9fd75d190d504c1881d86d08225d7d342a38` (2026-12-15, “feat(participant): complete Phase 05 discovery, matching and dashboard integration”).
- Latest local Participant `HEAD` is also `44cf9fd75d190d504c1881d86d08225d7d342a38`, identical to `origin/feature/alvi-profiles`. There is no newer local commit SHA. The workspace has substantial uncommitted/untracked work (81 status lines at inspection); Faiza cannot fetch those changes from GitHub by SHA.
- Admin branch visible locally: `origin/feature/faiza-admin` commit `7c2e930aa6b0380f4fc033738628776c84e49a61` (“Complete Step 18 Admin persistence”). It was inspected as a commit snapshot; it was not checked out or changed.
- **Phase 06.1–06.5 are implemented within their approved Participant scope and have phase-report evidence; their local implementation/migration changes are unpublished at this snapshot.** The Phase 06.5 report records historical isolated MariaDB QA and a later blocked rerun. The working tree also contains other uncommitted/untracked work. This document does not claim local changes were published, merged, or present on the Admin branch. Before integration, use the exact source tree/commit subsequently published by Alvi and compare checksums.
- `docs/Admin_Phase01C_Shared_Integration_Decisions.md` was not present in the working tree or Admin published tree when inspected. The Admin branch contains `docs/Admin_Authentication_Design_Record_Proposal.md`; that document explicitly remains a proposal. This handover does not presume missing Phase01C decisions.

### 1.2 Evidence labels and authority

- **Implemented (local QA evidence):** Phase 06.1–06.5 local Participant source and phase reports state implementation and focused test results. This is not evidence of production deployment or migration on the shared development DB. Phase 06.5 production delivery remains fail-closed pending external authorities and policy integrations.
- **Published:** present in the published Participant SHA above.
- **Approved scope:** explicit bounded project-owner/phase authorization; it does not approve adjacent decisions.
- **Proposed:** recommendation only; approval is listed in section 9.
- **Pending / blocked:** Decision Register status or implementation prerequisite remains unresolved. Do not treat it as approved.

`docs/DECISIONS 2_REV6.md` has priority over other specs. The local version records bounded Phase 06.1–06.2 decisions D1–D9, Phase 06.3 decisions D1–D12, Phase 06.4A bilateral NDA foundation, and technical Phase 06 implementation reports. Those bounded approvals do not resolve DEC-016, DEC-017, DEC-031, G-08/DEC-043, G-03/G-05, OD-08/09/10/11, DEC-038, broad audit/retention policy, or production Admin authorization unless explicitly stated.

### 1.3 Relevant source map

- Participant auth: `services/api/src/modules/auth/`, `services/api/src/middleware/participant-auth.js`, `services/api/src/modules/profiles/profile.roles.js`.
- Business drafts/lifecycle/files: `services/api/src/modules/businesses/`, especially `business.routes.js`, `lifecycle/`, `documents/`, `business.files.js`.
- Discovery/matching/consent: `services/api/src/modules/discovery/`, `matching/`, `profiles/discoverability.routes.js`, `bookmarks/routes.js`.
- Relationships/disclosure: `relationships/`, `disclosures/`, `nda/` and `services/api/src/modules/disclosures/projection.js`.
- Contract/schema catalogue: `docs/API_Contract.md`, `docs/Database_Design.md`, `docs/Backend_Functional_Specification.md` (workspace versions may include uncommitted Phase 06 amendments).
- Migration runner: `services/api/scripts/run-migrations.js`; policy/dependencies: `database/migrations/README.md`.
- Phase reports: `docs/phases/PHASE_05_5_FINAL_IMPLEMENTATION_REPORT.md`, `PHASE_06_1_INTEREST_APPLICATION_CONNECTION_IMPLEMENTATION_REPORT.md`, `PHASE_06_2_CONNECTION_MANAGEMENT_IMPLEMENTATION_REPORT.md`, `PHASE_06_3_STAGED_DISCLOSURE_FOUNDATION_IMPLEMENTATION_REPORT.md`, `PHASE_06_4A_NDA_FOUNDATION_BILATERAL_ACCEPTANCE_IMPLEMENTATION_REPORT.md`, `PHASE_06_4B_STAGE3_PROTECTED_DISCLOSURE_IMPLEMENTATION_REPORT.md`, `PHASE_06_4C_STAGE4_ADVANCED_DISCLOSURE_IMPLEMENTATION_REPORT.md`, and `PHASE_06_5_PROTECTED_DOCUMENTS_IMPLEMENTATION_REPORT.md`.

## 2. Authentication and shared database contracts

### 2.1 Participant identity and session contract

Published M02 `20261119161000_m02_participant_accounts_roles_consents.sql` defines:

- `accounts`: unsigned bigint internal ID, UUID `public_id`, required `email VARCHAR(254)` under `utf8mb4_unicode_ci`, `password_hash`, nullable display name and email/phone verification timestamps, verification tier, status/suspension, last login and timestamps. Unique keys on `public_id` and `email`.
- `account_roles`: account FK (RESTRICT), `role_code`, enrolled/removed timestamps, unique `(account_id, role_code)`. A current role has `removed_at IS NULL`; historical rows are retained.
- `consent_records`: account and legal-document version FKs and unique account/document acceptance.

Later Participant migrations add nullable `accounts.active_role_id` with same-account/current-role checks in DB/application, profile-role tables, purpose-specific email OTP and password-recovery tables. A role is contextual Participant identity; Founder/Investor/Professional permissions are not interchangeable.

Published M03 `20261120120000_m03_participant_auth_sessions.sql` is Participant-only: required `auth_sessions.account_id` FK to `accounts`; unique refresh-token hash and public ID; family ID, issue/expiry, consumed/replacement and revocation fields. Participant JWT has `typ=access`, `sub`, `sid`. Middleware validates signature/type/expiry and reloads active session/account/roles. Refresh rotation and logout are Participant-scoped. Password reset and authenticated password change revoke the account's sessions under bounded Participant decisions. Source TTL values are implementation values, not complete project-wide production session approval.

Current Participant login throttling (`services/api/src/modules/auth/login-rate-limit.js`) uses an in-process Map and monotonic time. It is not shared across processes/restarts or persistent. Purpose-specific reset/OTP storage is not a general limiter.

### 2.2 Proposed Admin identity and principal isolation

The Admin proposal recommends separate `admin_accounts` (unique normalized email, password hash, status, provisioning metadata) and no Participant role linkage. It reports two fixed equal-access Admin accounts/no public registration as confirmed requirements, but physical schema/provisioning remain proposals. OD-09 remains pending. Admin needs dedicated authentication middleware; Admin credentials/tokens must never pass Participant validation and vice versa. Use distinct principal type and token purpose/issuer/audience/key boundary with server-side status/session checks.

Admin provisioning/disable/recovery must be controlled and audited. No self-registration. Runtime app credentials should not create/delete Admin identities. Owner must decide bootstrap authority, disablement/recovery procedure, and whether exactly-two is a hard invariant or initial setup constraint. Email normalization and cross-surface collision semantics are not settled by Participant `utf8mb4_unicode_ci` uniqueness.

### 2.3 Separate `admin_auth_sessions` versus DB-E005

**There is a real specification conflict.** `docs/Database_Design.md` assigns DB-E005 to shared `auth_sessions`; its proposed shape has nullable `account_id` and `admin_account_id` plus CK-03 “exactly one principal.” The Admin authentication proposal recommends separate `admin_auth_sessions`. Published M03 is narrower than either: non-null Participant `account_id`, required family ID and Participant FK. Migration README marks DB-E005 conditional and requires joint review.

**Recommended resolution (proposal):** retain M03 and Participant behavior unchanged; add `admin_auth_sessions` in a reviewed Admin migration. This isolates principal ownership and supports Admin-specific absolute/idle expiry, cookie/CSRF handling and revocation without destabilizing Participant refresh logic. Amend Database Design/API contracts to make DB-E005 explicitly principal-specific/separate stores, or document one logical capability with separate physical tables. Faiza authors Admin migration; Alvi/Faiza jointly approve DB-E005; owner resolves G-03/G-05/OD-08/OD-11 before production.

If owner chooses one physical `auth_sessions`, do not edit M03 in place. Add a forward migration allowing nullable `account_id`/`admin_account_id` with CHECK enforcing exactly one; add Admin FK/indexes; scope reads, rotation, lineage and revocation by principal. M03 self-FK does not enforce same principal/family for replacement lineage, so transaction checks or stronger relational constraints are required. Either option needs Participant regression evidence. Neither option is approved for production currently.

### 2.4 Shared audit, MFA and throttling

No canonical audit table exists in Participant migrations. DB-E053 is in the design catalogue, but nullable `target_type`, actor/target mapping, redaction, privileges, viewer projection and retention remain open. Proposed shape: `audit_log_entries(actor_type, actor_ref, actor_active_role, action_code, target_type?, target_ref?, result, reason?, change_summary?, request_ref?, occurred_at)`, polymorphic and without target FKs. Proposal: append-only writes; same transaction as sensitive mutation/event where possible; redaction allowlist; never audit passwords, bearer/refresh tokens, MFA codes/seeds or unnecessary confidential content. Runtime writer INSERT only; reader SELECT only; neither UPDATE/DELETE or DDL. Retention/purge authority remain human decisions.

Admin MFA proposal calls for `admin_mfa_factors` with encrypted TOTP secret/key version/status/last accepted time-step; and `admin_mfa_challenges` with challenge-token hash, purpose, expiry, bounded attempts and consumed timestamp. Require atomic one-time consume, expiry, attempt/replay protection and no raw code/challenge persistence. Encryption key stays outside DB/Git. One-time enrollment QR/URI transfer needs owner confirmation.

Persistent auth rate limiting is not implemented in Participant and not selected for Admin. Proposal: persist non-reversible/keyed subject key, scope, window/count/expiry; atomic increments and expiry index; least-privilege runtime operations. Thresholds, reset semantics, storage, cleanup and key custody remain pending. Current in-memory Participant throttling is not shared/persistent protection.

### 2.5 Migration ownership and compatibility

Alvi owns Participant migrations; Faiza owns Admin and Deal Manager migrations. Alvi coordinates ordering/shared contracts. Breaking shared changes require joint review. Migration files are immutable once shared/applied; runner sorts names, normalizes CRLF to LF and SHA-256 hashes UTF-8 contents. Creating a migration does not authorize execution. Scoped local Participant authority does not authorize Admin/Deal Manager or production execution.

Phase 06.1–06.5 migrations in section 7 are local/untracked and absent from the inspected published HEAD. Phase 06.5 implementation is complete for approved Participant scope, but publication and shared-ledger application are not established. Do not treat local migrations as shared ledger until Alvi publishes applicable work and Faiza verifies checksums/history. Admin/Deal Manager migrations must be forward-only and follow actual FK parents. Do not migrate `vault_ventures_admin_phase01_test` without execution authorization.

## 3. Participant management contracts

### 3.1 Listing, detail, roles and active role

- Participant self endpoints include `GET /api/v1/auth/me` and profile APIs. API catalogue includes candidate Admin `GET /admin/users`; directory/detail scope is OD-10 pending. Catalogue entry alone does not prove a live/authorized Admin endpoint.
- Multi-role is one `accounts` identity with distinct `account_roles`. Rows are unique per account/role and historical; current means not removed. Profile data is role-specific. Do not use client-supplied role as authority.
- `PUT /api/v1/me/active-role` is catalogued as context selection, not privilege grant. Selected role must belong to authenticated account and remain current. Switching does not transfer Business/Deal ownership.
- Public profile discovery is projection- and consent-limited. Local Phase 05 source has `GET /api/v1/discovery/participants/:role/:accountId`; response is minimized by role and eligibility. Profile discoverability consent differs from Business publication and matching consent. Do not serialize private/contact data or another role's profile.

### 3.2 Suspension/restoration and session effects

API catalogue E100/E101 proposes suspend/restore with mandatory reason, audit and session revocation; OD-10 and shared status/version behavior are unresolved. No production Admin suspension contract is established by Participant implementation. Compatible proposal: account-first lock; atomically set status/version, revoke only that account's Participant sessions, append audit, commit. Restoration must not revive revoked sessions. Participant login/protected requests refuse suspended accounts; concurrent login/refresh/suspension needs a reviewed transaction contract.

Suspension should fail closed across auth, profile, discovery, matching, relationship, document and future Deal access. Existing paths check current account/role/session/resource authorization, but universal Admin suspension across every endpoint is not evidenced. Admin must not directly edit Participant data except explicitly approved lifecycle APIs with reason/audit.

### 3.3 Verification tiers, requests and evidence

Participant `verification_tier` is on `accounts`; identity-proof records are not profile fields. API catalogue defines Participant submission/status/protected-file routes (E015–E018) and Admin queue/detail/evidence/decision routes (E095–E098). DB-E018 requests, DB-E019 evidence links, DB-E020 immutable events and DB-E017 protected-file metadata are Admin dependencies, not a ready Admin implementation in published Participant SHA. Admin identity and DB-E053 audit are prerequisites.

Required review path: bounded queue; safe request detail/evidence metadata; authorized server-mediated evidence read with access audit; approve/reject/request-more-information with reason and concurrency/version check; update tier, request state, event and audit atomically; expose safe decision state/reason to applicant. Applicant request/evidence access is owner-scoped. Exact statuses/reason/resubmission/open-request uniqueness/reviewer assignment and Tier 1 conditions remain subject to contract and pending DEC-016/OD-10. Never accept client actor, tier, status or decision timestamp.

## 4. Business review and publication

### 4.1 Founder drafts and immutable submissions

Founder creates private Business drafts, edits controlled fields/sections with optimistic revision, and attaches versioned protected-file metadata. Draft is visible to owning Founder and only explicitly authorized members where a separately approved extension applies. `businesses` holds current editable fields/status/revisions; `business_submissions` holds immutable snapshot/content digest; lifecycle history preserves transitions. Current Phase 06 submissions bind disclosure projections to exact submission/content revision. Old snapshots are not edited to represent new content.

Relevant routes include `POST /api/v1/businesses` (idempotency key), `GET /api/v1/businesses`, `GET|PATCH /api/v1/businesses/:businessId`, section updates, and lifecycle `POST /api/v1/businesses/:businessId/submissions`. Lifecycle also exposes `POST .../withdrawal`, `POST .../publication`, and `DELETE .../publication`. The submission route returns 202; other successful transitions return 200. All lifecycle actions use `Idempotency-Key` and the service checks current state/owner. Exact request schemas live in route validators.

### 4.2 Review, decision, feedback and resubmission

Local lifecycle source exposes `GET /api/v1/businesses/:businessId/lifecycle`, `/lifecycle/history`, `/publication-eligibility`, `/preview`, plus the transitions above. Lifecycle response includes `status`, `revision`, `contentRevision`, `lifecycleRevision`, eligibility and allowed actions; it explicitly returns `adminReviewAvailable: false`. Genuine Admin queue/approval integration is unavailable in Participant production flow. States evidenced include `draft`, `pending_review`, `rejected`, `approved`, and `published` on the relevant lifecycle/submission records; use service/migration transition allowlist, not an invented Admin enum. Rejection feedback should bind to reviewed submission with actor/reason/event. Resubmission creates a new immutable submission/revision; pending withdrawal is Founder-controlled and preserves history. The transition service returns 409 `INVALID_TRANSITION` for disallowed state and 409 `IDEMPOTENCY_CONFLICT` if an operation key is reused with a different action/payload.

### 4.3 Approval is not publication

Admin approval is an eligibility/review decision. **It must not publish.** Explicit publication is a separate Founder action (`POST /api/v1/businesses/:businessId/publish`) bound to current approved submission/content/lifecycle revision and server-authored publication event. Phase 05 discovery/matching requires valid explicit Founder publication. Admin cannot impersonate Founder or create that event. DEC-031 remains pending; production paths relying on genuine Admin approval/publication remain fail-closed.

Listing suspension/restoration is distinct Admin moderation (catalogue E102 / DB-E026 candidate), with reason/audit, and must not rewrite Founder submission/publication history. Suspension should remove future discovery/matching eligibility and deny new relationship initiation; restore re-evaluates current submission/publication/consent and must not silently restore stale grants. Effects on existing Connections/Deals and pre-publication moderation remain pending DEC-031/OD-10 and need owner decision.

## 5. Discovery, matching and reference catalogues

### 5.1 Business and participant eligibility

Business discovery uses stable `business-teaser-v1` and eligible published Businesses. It omits funding details, readiness, private requirements/notes, documents, contacts, raw profile data and Admin notes. Code rechecks active Founder ownership, account/role state, current approved submission, explicit Founder publication event, matching revision/digest and visibility. Admin approval, active Connection, bookmark, match score or one-sided Interest never grants protected access.

Participant discovery is role-specific and consent-gated; only safe role projections return. Profile discoverability and matching consents are separate, revocable purposes. Matching uses eligible projections and role-specific deterministic factors. Withdrawal stops future use/emission under scoped implementation; retention/purge of already emitted data remains undecided.

### 5.2 Matching projections and consent

Local Phase 05.2 provides immutable private inputs, explicit-publication-event-bound Business projections and append-only Participant consent events; `business-teaser-v1` stays unchanged. Matching requires current per-purpose consent and revision/provenance. Routes include `GET /api/v1/matches/counterparties`, `GET|PUT|DELETE /api/v1/matches/consents`, `GET /api/v1/matches`, `GET /api/v1/matches/:matchId`; profile/business discoverability routes expose preview and consent. Production result emission is blocked until genuine Admin publication/moderation/revocation integration; synthetic QA is not production evidence.

### 5.3 Catalogues, saved items and moderation

Reference values use `reference_list_entries` and `GET /api/v1/reference-data/:listCode`. Shared catalogue ownership, code/collation, active/retired semantics and demo seed policy remain unresolved under BE-DEC-10/migration README. Faiza should reuse the canonical registry rather than create parallel enums without agreement. Validators bind inputs to active values.

Bookmarks (`GET|PUT /api/v1/bookmarks`, `DELETE /api/v1/bookmarks/:bookmarkId`) are Participant-owned saved references. They do not grant access, imply consent or preserve visibility after target ineligibility. Authoritative Admin moderation state/event/schema is absent from Participant production flow.

## 6. Deal Manager integration boundary

### 6.1 Implemented Participant groundwork

The local Phase 06.1–06.4C work is relationship/disclosure groundwork, not a full Deal Manager implementation:

- Interests and Professional applications are Business-specific; explicit pending-recipient acceptance creates a unique Connection. Application is not employment, hiring, team membership or a Deal.
- Connection is `Active`/`Closed`; either exact party can close with confirmation and optional bounded reason. History is preserved; closure denies future protected relationship access. No reopen/reconnect.
- Stage 2 is explicit per-Connection Founder grant over role-specific immutable snapshots. States include pending/declined/granted/revoked and event history. Closure or changed publication/projection invalidates access. Stage 2 permits Tier 0 under scoped decision; it does not imply NDA or Deal.
- NDA requests are Connection-scoped and bind immutable legal version/digest and current Stage 2 provenance. Founder initiates/re-requests; exact parties accept separately or decline; bilateral acceptance is recorded. Acceptance alone does not activate Stage 3/4. No production NDA agreement is approved/active; only a synthetic fixture in isolated QA is usable.
- Phase 06.4B/4C technical entitlements add Stage 3/Stage 4 gates/history, with synthetic QA-only activation and current tier/publication/authorization rechecks. Production protected content remains fail-closed pending genuine Admin publication and verification-history integration, approved NDA text/version, tier timing decision and field allowlists.
- **Phase 06.5 status (updated):** implementation completed later for approved Participant scope; local/unpublished at the inspected snapshot. Its migration is inventory entry 42 below. Historical verification and the blocked resumption rerun are reported in the Phase 06.5 report; production document access remains fail-closed on outstanding external dependencies.

These local phases are not in published Participant commit SHA. Do not build against an assumed published migration ledger until Alvi publishes them and Faiza verifies it.

### 6.2 Deal creation and unimplemented Deal Manager domain

API Contract catalogues `POST /api/v1/connections/:connectionId/deals` (E051) as conditional on G-08/DEC-043; Phase 06.1/06.2 explicitly did not activate Deal creation. `GET /api/v1/deals/:dealId`, state history, proposals, agreement confirmation, milestones, financial reports, disputes and delegation are specification/API entries, not proof those modules/tables/routes exist. No Deal Manager module was found in inspected Participant source. Treat Deal Manager behavior below as future contract, not live endpoints.

Exact creation trigger/actor, eligible Connection state, party role and relation to Stage 2/NDA are pending G-08/DEC-043. Do not create a Deal automatically on Interest, Connection, Stage 2 grant or NDA acceptance. Party model must follow approved contract: owning Business Founder and exact Investor counterparty are distinct account-role identities. Professional Connections are not presumed investment Deals. No Deal states, confirmation rules or negotiation rights are invented here.

### 6.3 Boundaries from approved specs (not implementation evidence)

- **Lifecycle/authorization:** specs expect server-side Deal party checks and immutable state history; exact state machine is unimplemented here. No client-selected actor/target state. Admin has no default confidential Deal access.
- **Consent/NDA:** connection consent and bilateral NDA are not Deal terms/legal approval. Current NDA is technical/synthetic only. Deal terms need separately approved versioning.
- **Deal Room/documents/evidence:** do not infer Deal Manager/Admin access from Participant disclosure. A Deal Room must check exact Deal parties/current grants on each request and must not expose storage key/reusable public URL.
- **Negotiation/confirmation:** API/spec describes immutable proposals/counters, separate Founder final confirmation and independent counterparty confirmation. These are future contracts. Finance Manager/Admin cannot confirm for either party absent approved action grant.
- **Delegation:** Business membership/resource grants and Deal Finance Manager delegation are pending and absent from Phase 06.1–06.4C. Future grants must bind exact Business/Deal/resource/action/delegate, be revocable/audited and rechecked per request. Titles alone grant nothing. Founder final approval/milestone authority is not assumed delegable.
- **Milestones/disputes/escalation:** specs describe two-step completion, party dispute flag and Admin escalation candidates. These routes/state changes are not implemented by inspected Participant Deal phases. A generic participant report is not a Deal dispute workflow.
- **History/audit:** relationship/disclosure/NDA evidence is persisted locally. Shared DB-E053 integration is absent. Deal activity event inventory/retention are not approved or implemented.

Faiza owns Admin and Deal Manager frontend/backend/database/testing. Alvi coordinates shared Participant identity, DB, publication/projection, consent, session and audit contracts and publishes Participant changes. Admin review must not edit Founder content or create Founder publication events; Admin has no default confidential Deal access. Deal Manager cannot bypass Participant entitlements or use Admin status as Deal-party identity. Shared changes require joint review and owner approval where pending policy is affected.

## 7. Database/API implementation inventory

### 7.1 Relevant migration sequence and checksums

Checksums are SHA-256 over UTF-8 SQL after CRLF→LF normalization, as in `services/api/scripts/run-migrations.js`. Files through matching/bookmarks are in published Participant history; Phase 06.1–06.5 files are local/untracked and absent from the inspected published HEAD. The 2026-12-19 read-only runner inventory confirmed Phase 06.5 migration sequence 42 and checksum below. This verifies file identity only; no migration was executed and no shared database ledger is claimed. Runner does not define a plan-digest algorithm.

| Order | Filename | SHA-256 | Scope/status |
|---:|---|---|---|
| 1 | `20261119160000_m01_legal_document_versions.sql` | `e736f46ec566843caa54af3d2c9ef5e462519e9a88f3437ad9c11603f37cabcb` | Published; legal versions |
| 2 | `20261119161000_m02_participant_accounts_roles_consents.sql` | `0ce9ecf57e4f18e65ccbad48b2ecd2f024d6f49bfe55dd5ad0597a7d424ea405` | Published; identities/roles/consent |
| 3 | `20261120120000_m03_participant_auth_sessions.sql` | `4250df54a5f51b89c0814bbd9b8e2adbfc7a62486566dcc03bb91516021a1d8c` | Published; Participant sessions |
| 4 | `20261122120000_m04_participant_profiles.sql` | `027101900186ac23c07dd50fc03aa42dd498142022e6aeba116a9ac004d8a4de` | Published; profiles |
| 5 | `20261128120000_participant_profile_catalog_schema.sql` | `d8f7aae7e930674829c4d929dac4b08e7471640c7cff989d9aaa7a8d3d1b6278` | Published; catalog schema |
| 6 | `20261128120100_participant_profile_demo_catalog.sql` | `3c5b62c8f1f50c7fa8b77e1d40aa2a360589cd65ad0b0010303458baacf0fd9f` | Published; separately gated demo seed |
| 7 | `20261128120200_participant_profile_photos.sql` | `6e81b432f58ef26c836034d6f13c7430a3183f723eeac1e7a607ba0f66ed3ca7` | Published; profile photos |
| 8 | `20261128120300_participant_active_role.sql` | `1bdb16ecdc7177d9edb6d6395fde4ef1933c5d00cdc732545f8cf0c26e31e3ad` | Published; active role |
| 9 | `20261128120400_participant_profile_m04_corrections.sql` | `af57d4e3e7e8f6cad2dc1932e6aa71e3a6da6be1082fbfec299100226857473e` | Published; forward corrections |
| 10 | `20261129120000_founder_experience_industry.sql` | `0b0a52c2d03b485a8a200294956a09fc754ca8dc485b912f61c05905f48c7e5b` | Published; catalog FK |
| 11 | `20261129130000_participant_signup_profile.sql` | `d3430ed6206ba2cbaec0017d0a4102ebd47bdbfbf1ebb8f30db2b1e4089f676e` | Published; signup profile |
| 12 | `20261130120000_participant_email_otp.sql` | `cb9bd70f20ffde36cce9c9c8cdf516ff796531cdffe5a3dfd79a96cdd5cba450` | Published; OTP |
| 13 | `20261130130000_participant_password_recovery.sql` | `cbc864cc41f624863d19da0b23f3d8f2f75cba7951a8562edcb6a196a40edd6d` | Published; recovery |
| 14 | `20261201120000_participant_profile_covers.sql` | `17488c5fd63a5ad83cf10d7609450754e2b428ad4b058aa02cc9903508452d85` | Published; profile covers |
| 15 | `20261202120000_investor_profile_headline.sql` | `d7598e92450820eff450d751cda36db2c47dd44982e572cb5d1142d4aec6f099` | Published; Investor profile |
| 16 | `20261202130000_participant_experience_portfolio.sql` | `ef9d80b082c1a52aff050b2a1976fbac87491142ea5f45f27ee1542de7f0d2a5` | Published; portfolio |
| 17 | `20261209120000_participant_business_drafts.sql` | `c4aa9079428bef3b567a7334a6c92829050b70d54a2a3e17206cefee3066dc43` | Published; Business drafts |
| 18 | `20261209130000_participant_business_wizard.sql` | `07b83fc909c446174f00b720a512362e419b8aae68e6fcc8cd7a43cc451a06b5` | Published; Business fields |
| 19 | `20261209140000_participant_business_requirements.sql` | `24cbd81dc8988742e6341f815983d777fe2a6c40b80505b2f4ad9735e7b179f7` | Published; requirements |
| 20 | `20261209150000_participant_business_files.sql` | `82334983b72e8718bf8cac1147bb5badb5a6a0af5fde402d9349d98878f41ac7` | Published; files |
| 21 | `20261210120000_participant_readiness.sql` | `44d35ab27ec73724780b6525c216cf7bdb4e0aec4e0ef504aea356b6cfd8d65b` | Published; readiness |
| 22 | `20261210130000_participant_business_lifecycle.sql` | `1cc4b8f798fa95c32085520b0722401ce0e8fcecbae007190c418b5d7af79657` | Published; lifecycle/submissions |
| 23 | `20261210140000_business_owner_updated_index.sql` | `b05caf27bb59b196fc79817d5a78ed2bb49dfb12e78365c0c61657f5cb3ef77c` | Published; index |
| 24 | `20261211120000_business_demand_details.sql` | `1cdf355cde9e4cec235ab35bbae97af1c1cf827707a1eaa398ede43629d2430b` | Published; demand details |
| 25 | `20261211121000_business_narrative_details.sql` | `0c6b3f2af1c6ff178d33123a63c978b0d2afb619c2108eb9d19002a76b7c12f1` | Published; narrative details |
| 26 | `20261211130000_business_file_access_events.sql` | `8bb1d3c5b52b5f5c8e796c9e7c5177f59b7067393d48efafea9464fd4fd88ace` | Published; file-access events |
| 27 | `20261211140000_business_catalogue_flexibility.sql` | `b4c6843c4984ec44f9b48bbe9ff71b6455aabb20029911c8e7467d129d0ea980` | Published; catalog flexibility |
| 28 | `20261211141000_business_declared_team_size.sql` | `4796be3fea2cf961e96798691de1ad6d48450b245aa61ac490ad25cd32794221` | Published; team size |
| 29 | `20261211142000_business_investment_intent.sql` | `0c6d9222c264c0d419edfc3e3fb36bb52eecd2afb72dfeb38d9d198b4eb07a70` | Published; investment intent |
| 30 | `20261211143000_business_evidence_collection.sql` | `9189f2dfbe903614ba5a25227f931e685851cd8dc88ebefa6c2d1dec91bee968` | Published; evidence collection |
| 31 | `20261211144000_business_evidence_history_index.sql` | `e27a844684105cf7dc79aa15ab4ad7f11bdd8a6ddadc3914d329111c1a7cd461` | Published; history index |
| 32 | `20261213120000_business_discovery_indexes.sql` | `6dc42dc5c9a735f9a517df5b7c92a9860f045fe4d5dc91d154ee36a77e6ebdaa` | Published; discovery indexes |
| 33 | `20261213121000_matching_profile_alignment.sql` | `b062a3fb011fe4aac637d8854ab3e1bd23f5a18c065ed40a13d7295eeca2d1b4` | Published; matching alignment |
| 34 | `20261214120000_participant_matching_foundation.sql` | `40316403ebfa35f1bf8c02ca1c08741f5814b83a024cd50e68f088d6827264cb` | Published; matching/projections/consent |
| 35 | `20261214130000_participant_discovery_bookmarks.sql` | `4ad0cb1e1cce8a5d05b6fcf01e68db37944f235e261680b44cefe1bbfaf08e70` | Published; bookmarks |
| 36 | `20261216120000_participant_interest_application_connections.sql` | `2c7b810969f67a1eb231343247c321b4e6fdbe2a55b1557b863f90670aa94fee` | Local only; Phase 06.1 |
| 37 | `20261216153000_participant_connection_lifecycle.sql` | `8bef40826d2474cc1dfd1b45361df7fb4685e4a7c2f770088a4355b5e81c2d0c` | Local only; Phase 06.2 |
| 38 | `20261216170000_participant_stage2_disclosure.sql` | `2091881904170b09ccd1b0719eed87e2727d477c6deaa019720795aa7cc14993` | Local only; Phase 06.3 |
| 39 | `20261216183000_participant_nda_foundation.sql` | `8e56b71567b0cbdf87e4ad55b46f417bfaa47bf3df43c524a7e653737cffed67` | Local only; Phase 06.4A |
| 40 | `20261217100000_participant_stage3_entitlement.sql` | `9fa0430f119c6e8dc5f0f0ffed3de26b71f5487328f4759c95049f44f45a80a2` | Local only; Phase 06.4B |
| 41 | `20261217120000_participant_stage4_and_entitlement_recheck.sql` | `f056a71d4cab3cc5f1e7d80cafeb23cad84e9686196a76e08212cf82ce7038ff` | Local only; Phase 06.4C |
| 42 | `20261217140000_participant_protected_document_access.sql` | `b4768790e09e5b84ff477f44f45f5b3cb2e7045f81c80ee00a95583a0fd846ca` | Local, unpublished; Phase 06.5 Participant implementation complete. Historical isolated MariaDB suite reported 1/1 pass (MariaDB 10.4.32, synthetic fresh/upgrade schemas); a 2026-12-19 rerun stopped before schema creation because the configured QA identity lacked pre-provisioned QA/upgrade schema privileges. Production remains gated by external authorities/policy. Faiza must verify ordered checksum and schema-history compatibility before integration. |

Previous Admin handover reported combined M01–M03 plan digest `f0c98367043dce0679d66ed4763479820914595c0861e6fd956feac6a286ea32`. Runner defines per-file normalized SHA-256 but no combined digest serialization/algorithm, so the digest remains **unconfirmed**, neither verified nor shown mismatched. Request Faiza's exact digest procedure/input. Also obtain missing `docs/Admin_Phase01C_Shared_Integration_Decisions.md` from Faiza; it was absent from the Admin published tree.

### 7.2 Entity inventory (selected integration entities)

- **Identity/auth:** `legal_document_versions`; `accounts`; `account_roles`; `consent_records`; `auth_sessions`; profile-role tables; purpose-specific token/OTP tables. No `admin_accounts`, `admin_auth_sessions`, MFA tables or canonical `audit_log_entries` migration is in Participant history.
- **Business:** `businesses`, draft sections/details/requirements, immutable `business_submissions`, lifecycle/status history, file metadata/version/access-event and evidence tables, readiness inputs/assessments. Lifecycle services control current revisions; prior submission/event evidence is retained.
- **Discovery/matching:** reference catalogue entries; matching input/projection/consent entities and append-only events; bookmarks. Projection rows bind source revision/publication provenance and role/purpose; bookmarks have no authorization force.
- **Relationship (local Phase 06.1–06.2):** interest rows/events; Professional applications, relevant-skill snapshots and application events; unique Connection and lifecycle events. Business/account-role FKs, uniqueness, revision guards, bounded-list indexes and append-only event guards.
- **Disclosure (local Phase 06.3–06.4C):** immutable Stage 2 role-specific submission projections; per-Connection grants/events; NDA requests, exact-party acceptances/events and legal-version/digest snapshot; Stage 3/4 entitlement/events. These are local and unpublished.
- **Admin/Deal Manager prerequisites absent from Participant migrations:** DB-E003 identity; DB-E053 audit; Admin verification requests/evidence links/events; DB-E026 moderation; Deal/delegation/proposal/agreement/milestone/dispute/escalation/financial entities. Faiza owns these migrations, coordinated with shared owners.

### 7.3 Current Participant endpoint map (local source)

All paths are under `/api/v1`. Exact JSON schemas/envelopes are in API Contract and route validators. Mutations require authenticated principal/current account-role/resource ownership and revisions/idempotency where applicable.

| Area | Methods and paths | Authorization / behavior |
|---|---|---|
| Auth | GET `/auth/signup-resources`; POST `/auth/register`, `/auth/login`, `/auth/password-reset-requests`, `/auth/password-resets`, `/auth/password-change`, `/auth/email-verification-requests`, `/auth/email-verifications`, `/auth/refresh`, `/auth/logout`; GET `/auth/me` | Public registration/login/recovery as applicable; authenticated Participant for own password/email/logout/me. No Admin credentials share these routes. |
| Profile | GET/PATCH `/me/profile`; GET/PUT/DELETE `/me/profile/{photo-kind}`; GET/PUT/DELETE `/me/discoverability/consents`; GET `/me/discoverability/preview` | Authenticated Participant; own active role/profile and purpose-scoped consent. |
| Business | POST/GET `/businesses`; GET/PATCH `/businesses/:businessId`; section updates; POST `/businesses/:businessId/submit`; lifecycle/preview/eligibility/history reads; Founder publish/withdraw actions | Owning Founder; revision/idempotency checks. Admin review is not live in Participant production flow. |
| Business files | GET `/businesses/:id/documents`, `/viewer-access-history`, `/:documentId/versions`, `/:documentId/:fileId/content`; document slot POST/PUT/DELETE; protected upload/read | Owner or current exact stage/grant authorization as implemented; no reusable public key. Phase 06.5 adds protected Connection document listing/content and Founder viewer-access history endpoints in local/unpublished Participant source; see the Phase 06.5 report and migration 42. |
| Discovery/matching | GET `/discovery/businesses`, `/discovery/businesses/:id`, `/discovery/participants/:role/:accountId`; GET `/matches/counterparties`, `/matches`, `/matches/:id`; GET/PUT/DELETE `/matches/consents` | Authenticated Participant plus current published projection and relevant role/purpose consent. Production matching gated on genuine Admin integration. |
| Bookmarks | GET/PUT `/bookmarks`; DELETE `/bookmarks/:bookmarkId` | Participant-owned saved references only; no access grant. |
| Relationships | POST/GET `/interests`; GET `/interests/:id`; POST `/interests/:id/respond|withdraw`; POST/GET `/applications`; GET `/applications/:id`; POST `/applications/:id/respond|withdraw`; GET `/connections`; GET `/connections/:id`; POST `/connections/:id/close` | Exact account-role party/Business scope; lifecycle actions only; production create/accept gated on Admin-backed publication eligibility. |
| Disclosure | GET `/connections/:id/disclosure`, `/connections/:id/documents`, `/connections/:id/documents/:docId/content`, `/connections/:id/disclosure/history`; POST `/connections/:id/disclosure/{request,grant,decline,revoke,...}`; GET `/businesses/:id/disclosure-requests` | Exact party/owning Founder; server derives stage/current projection. Admin approval does not create Founder grant. Production gated. |
| NDA | GET `/connections/:id/nda`, `/connections/:id/nda/requests`; POST `/connections/:id/nda/requests`; GET `/nda/requests/:id[/history]`; POST `/nda/requests/:id/{accept,decline}` | Exact parties. Synthetic legal fixture only in isolated test mode; no approved production agreement. |
| Deal Manager | No Deal Manager routes found in inspected Participant source. Deal routes in API catalogue are conditional/specification only. | No runtime Deal authorization/capability should be inferred. |

Common errors include 400 validation, 401 missing/expired/invalid auth, 403 forbidden, existence-hiding 404, 409 stale revision/conflict/terminal state, 413 oversized upload, 429 with `Retry-After`, and 503 unavailable schema/integration. Exact codes are route-specific; examples include `STALE_VERSION`, `RATE_LIMITED` and fail-closed unavailable responses. Do not turn integration 503 into success or bypass it for Admin.

#### Lifecycle request/response details for independent integration

- Relationship routes return `{ data, meta: { requestId } }`; create/submit normally returns 201, idempotent duplicate Interest/NDA initiation may return 200, and reads/transitions return 200. Production-gated Interest/application create/respond routes call `assertEligibleProduction` and fail closed unless the configured eligibility integration is available. Interest response body is exactly `{ "action": "accept" | "decline" }`; withdraw accepts an empty body. Application response body action is `under_review | shortlisted | declined`; withdrawal is a separate empty-body endpoint. Professional submission validates required `interestedRole` and `applicationNote`. Connection closure uses revision guard and optional reason per the scoped contract; inspect `applications.js` validation for exact field names before composing the request.
- Interest status begins `pending`; recipient may accept/decline, sender may withdraw only while pending. Application states are `applied`, `under_review`, `shortlisted`, `declined`, `withdrawn`; only allowed transitions are accepted, terminal states cannot reopen. Connection states are `Active`, `Closed`; close retry is idempotent and does not rewrite history.
- Disclosure routes return `{ data, meta: { requestId, duplicate? } }`, private/no-store. Request returns 201 new / 200 duplicate; grant/decline/revoke and advanced transitions return 200. Core actions are `POST /connections/:id/disclosure/{request,grant,decline,revoke}`. Advanced actions are `/disclosure/stage3/reevaluate`, `/disclosure/stage4/authorize`, `/disclosure/stage4/revoke`. Server derives stage; do not send stage/tier/actor or treat the proposal/admin review state as a grant. Grant checks the current preview version/digest and expected revision (see `disclosures/repository.js` mutation validation).
- NDA initiation accepts an empty body only; agreement/actor data are server-derived. It returns 201 for a new request, 200 on duplicate. Accept/decline return request snapshot and duplicate marker. Do not submit a client-selected legal version/text or infer production eligibility from synthetic QA.
- Lifecycle history defaults to 20 rows, max 50, cursor-based. Lifecycle transition responses expose current status and revision values; submission returns 202. `publication-eligibility` and preview are read-only. `adminReviewAvailable:false` is an intentional integration signal, not a UI hint to bypass.

## 8. Verification evidence and limits

Phase 06.1–06.4C reports record focused isolated MariaDB QA for relationship, closure, Stage 2, bilateral NDA and Stage 3/4 behavior plus targeted lint/syntax checks. Phase 06.4A report states `1 passed, 0 failed, 0 skipped`; Phase 06.4B reports selected synthetic entitlement and closure/revocation race scenarios. These are historical report-recorded results, not rerun now. They do not establish production readiness or migration execution on shared DB.

No test suite was run for the original handover. Static inspection/checksum calculation does not establish Admin compatibility with physical schema, publication of local Phase 06, or production Admin/Deal Manager readiness. No database execution was performed for the original handover. Phase 06.5 has its own report-recorded historical test evidence; it was not rerun as part of that handover. This correction independently recalculated the migration checksum using the runner without connecting to a database.

## 9. Final decision checklist

“Local testing blocker” means an integrated test needs a contract/schema/fixture decision. “Production blocker” means activation/deployment remains blocked. No approval is claimed.

| Decision ID | Existing Contract | Proposed Resolution | Affected Modules | Required Approver | Blocking Status |
|---|---|---|---|---|---|
| OD-09 | Admin provisioning **PENDING**; public registration prohibited | Approve operator provisioning/bootstrap, disablement/recovery authority and audit; confirm fixed-account constraint | Admin, DB, Ops | Owner; Faiza implements | Admin provisioning QA and production |
| OD-11 / OD-08 / G-03 / G-05 / DEC-038 / DB-E005 | Admin web auth/JWT conflict/session transport-lifetime-revocation **PENDING**; M03 is Participant-only | Approve browser transport/CSRF/origin, token boundary, expiry/rotation/revocation and separate `admin_auth_sessions` (recommended) vs shared table; preserve Participant contract | Admin, Participant auth, shared DB/API | Owner; Alvi + Faiza joint schema review | Integrated Admin auth QA and production |
| DB-E003 | Separate Admin principal principle; physical schema/email/provisioning **PROPOSED** | Separate `admin_accounts`; define normalized email/collision semantics, status and constraints | Admin, Participant identity | Owner + Alvi/Faiza joint | Admin schema QA and production |
| DB-E053 / BE-DEC-14 / AD-DEC-07 | No canonical table/migration; nullable target, actor mapping, grants, redaction, retention open | Approve schema, event vocabulary, immutable privileges, redaction and retention/purge authority; do not invent period | Admin, Participant, Deal Manager, DB | Owner; Alvi + Faiza joint | Audited-flow QA and production |
| MFA / rate limiter | Admin schemas/persistent storage absent; thresholds/key custody/enrollment transfer pending | Approve factor/challenge persistence, key custody, atomic replay/consume, limiter storage/privileges/thresholds and recovery | Admin, Ops, DB | Owner; Faiza implements | Admin MFA/throttle QA and production |
| OD-10 | Minimum Admin inventory/directory/suspension/moderation/audit scope **PENDING** | Approve exact R1 routes/actions/data access and confidential-data limits | Admin | Owner | Admin acceptance and production |
| DB-E017–E020 / DEC-016 | Review path specified, but Admin schema/history/reason/resubmission/tier timing not integrated | Agree states, uniqueness, evidence access, actor mapping, races, feedback and atomic tier/event/audit; decide Tier 1 timing | Admin, Participant verification, DB | Owner; Alvi + Faiza joint | Verification integrated QA and production |
| OD-03 / DEC-031 / DB-E026 | Separate Web Admin direction approved; publication/moderation policy pending | Define Admin review vs Founder publication, rejection/resubmit/withdraw, moderation and existing relationship/Deal effects. Approval never auto-publishes | Admin, Participant Business/discovery, DB | Owner; Alvi + Faiza joint | Discovery/relationship integration QA and production |
| Matching publication/consent integration | Participant projection/consent exists; production emission waits for genuine Admin publication/moderation/revocation | Define authoritative Admin state/version/event and revocation consumed by Participant; retain purpose/revision consent | Admin, Participant matching/discovery | Owner; Alvi + Faiza joint | Production matching; integrated QA needs seam |
| BE-DEC-10 reference catalogues | Participant registry exists; shared code ownership/collation/retirement/demo policy unresolved | Adopt canonical registry, stable codes/ownership; Admin reuses it; isolate demo values | Admin, Participant, Deal Manager, DB | Owner; Alvi + Faiza | Catalogue integration QA and production |
| Phase 06 publication/sync | Phase 06.1–06.5 local/uncommitted/untracked; absent from inspected published HEAD. Phase 06.5 implementation complete but migration not shared | Alvi publishes exact authorized completed scope; Faiza verifies ordered checksums/history and parent compatibility before dependencies | Participant, Admin, Deal Manager, DB | Alvi publishes; Faiza syncs; joint review | Integration QA and production until synced |
| Migration digest / Phase01C | Reported M01–M03 digest `f0c98367043dce0679d66ed4763479820914595c0861e6fd956feac6a286ea32` lacks reproducible runner algorithm; `Admin_Phase01C_Shared_Integration_Decisions.md` missing | Faiza supplies exact file and digest serialization/input; recompute against published files | Admin, Participant, DB | Faiza provides; Alvi verifies; owner for decisions in file | Coordination/local integration planning; production if dependent contracts remain unresolved |
| G-08 / DEC-043 | Connection-to-Deal trigger/lifecycle **PENDING**; no Deal module in Participant | Decide eligible Connection, trigger, parties, states and atomic/idempotency contract before routes | Deal Manager, Participant relationships | Owner; Faiza + Alvi joint | Deal QA and production activation |
| BR-DEC-001..012 / delegation | Business membership/grants and delegation **PENDING**; absent from Phase 06.1–06.4C | Resolve exact Business/Deal/resource/action scopes, revocation/history and final approval/milestone authority; no title-only grants | Deal Manager, Participant Business/Deal | Owner; Faiza + Alvi joint | Delegation QA and production |
| DEC-016/017, NDA/legal, Stage 3/4 | Tier timing/disclosure policy partly open; production NDA text/version unapproved | Provide authoritative NDA text/version/effectivity; resolve tier timing, field allowlists and revocation | Participant disclosure, Admin/legal, Deal Manager | Owner/legal authority | Production NDA/Stage 3+; synthetic tests only through isolated fixture |
| Deal lifecycle/terms/audit/retention | Specs/API entries exist; Deal module unimplemented; BR decisions and audit retention open | Approve transitions, party confirmations, proposal versions, milestones/disputes, Admin boundary, events and retention before build | Deal Manager, Participant, Admin, DB | Owner; Faiza + Alvi joint on shared schema | Deal QA after contract; production |
| OD-06 / OD-12 / G-07 | Environment/frontend/release allocation pending where applicable | Decide environment and frontend/release prerequisites before deployment | Admin, Deal Manager, Ops | Owner | Deployment only |

## 10. Independent continuation instructions for Faiza

1. Keep published Participant SHA and local Phase 06 evidence separate. Use exact published Participant commit once available; do not assume local migration ledger is shared.
2. Continue Admin/Deal Manager work only in Faiza-owned modules. Use these Participant contracts as interfaces; do not alter Participant behavior to work around missing Admin gates.
3. Before shared schema changes, record DB-E003/005/053 and dependency decisions with Alvi and owner. Do not alter M01–M03 or execute migrations against isolated Admin DB without applicable authorization.
4. Use fail-closed adapters and explicitly synthetic-only test seams where authorized. Keep Admin approval separate from Founder publication and principals separate from Participant account-role authority.
5. Update evidence only when a concrete commit, migration checksum, test result and approval record exists. A proposal/test fixture is not production integration evidence.

**Historical scope note:** The original handover task created the handover document only; at that time Phase 06.5 was not resumed. Phase 06.5 was later resumed and completed, as recorded in its implementation report. This status correction records the local migration inventory and checksum; it does not claim publication, shared database application, Admin/Deal Manager integration or production activation.
