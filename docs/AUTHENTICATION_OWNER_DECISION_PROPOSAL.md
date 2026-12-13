# Authentication Owner Decision Proposal

**Project:** Vault Ventures Mobile App  
**Step:** Phase 2 — Step 2.3  
**Document status:** **PROPOSED — OWNER REVIEW ONLY**  
**Implementation authority:** None. This proposal does not amend the Decision Register or approve code, API, schema, migration, provider, or test execution.

## 1. Authority, scope and ownership

The source of truth is `DECISIONS 2_REV6.md`; the Backend, Database, API, Mobile and Testing specifications used here are DRAFT. The register records only G-00, G-01 / DEC-046, OD-01 (approach only), OD-03 and OD-07 as approved. Every unresolved item below remains pending.

No local Phase 2.2 decision-package file was found in `docs/`. The recommendations below are therefore reconstructed from the actual specifications and are not presented as prior approval.

- Alvi owns participant authentication end to end.
- Faiza owns Admin authentication and the complete Deal Manager end to end.
- Shared backend, API, database, security and integration interfaces require Alvi/Faiza coordination.
- A Deal Manager is a module/business-scoped capability, not a new global participant role.
- Alvi must not implement Faiza-owned Admin or Deal Manager functionality.

## 2. Decision matrix

| Decision | Current documented status | PROPOSED choice | Must be settled before |
|---|---|---|---|
| G-10 / DEC-055 | PENDING, Tier 1 | Option B for Phase 0 evidence only; later grant a separately explicit participant-auth implementation scope | Any PoC or product coding |
| OD-08 | PENDING, Tier 1 | Option A: formally record G-00 superseding the historical prohibition for native participant JWT; decide Admin browser auth separately | Token contract |
| G-03 / DEC-003 | PENDING, P0, Tier 2 | Option A: short-lived access JWT plus rotating, server-tracked refresh token | Auth API/schema design |
| G-05 / DEC-053 | PENDING, P0, Tier 2 | Option C with defined lifetimes, per-device revocation and recent re-authentication | Session implementation |
| G-04 / DEC-052 | PENDING, P0, Tier 2 | Option A: verified app/universal link; Option C is fallback if signed-link wording is formally revised | Verification/reset contract |
| G-06 / DEC-047 | PENDING, P0, Tier 2 | Option A: server-side source of truth; bounded local cache is non-authoritative | Active-role contract |
| BE-DEC-04 | PENDING | Argon2id and a length-first password policy | Registration/login implementation |
| DEC-016 | PENDING, P1, Tier 3 | Option A: explicitly labelled simulated phone delivery; no added Founder tier rule | Phone verification work |
| OD-04 | PENDING, Tier 3 | Option B for development: captured email plus simulated SMS; production providers deferred | End-to-end delivery tests |
| DEC-005 | PENDING, P1, Tier 3 | Option B: switch and add role | Multi-role UI/API |
| BE-DEC-12 | PENDING | Defer role removal until consequences are approved | Any role-removal endpoint |
| BC-15 legal prerequisites | OPEN; text unavailable | Owner-supplied, immutable, versioned legal documents and consent evidence | Registration release |
| OD-03 boundary; OD-09/OD-11/DEC-038 | OD-03 APPROVED; others PENDING | Strictly separate participant/Admin identities, routes and sessions | Shared auth integration |
| BE-DEC-15 / API-DEC-002 / Database design | PENDING / DRAFT | Approve machine-readable auth contract and named migration ownership before implementation | API/migration coding |

## 3. Owner decision cards

### 3.1 G-10 / DEC-055 — development authorization and permitted scope

- **Current status:** **PENDING**, Tier 1; no development is authorized by the specifications.
- **Recommendation:** **PROPOSED — Option B** only for named Phase 0 environment/PoC evidence, with no product code. After the P0 auth gates and contract/schema reviews close, owners should issue a second, explicit authorization limited to Alvi's participant-auth milestones—not blanket Option C.
- **Why:** It produces evidence without silently approving the full application while P0 decisions remain open.
- **Consequences:** Work must stop at each authorization boundary; scope, owner, environment and permitted artifacts must be named.
- **Dependencies:** G-00 and G-01 (approved), OD-01 approach (approved), OD-02, OD-06; G-03 and OD-08 before auth product implementation.
- **OWNER DECISION: PENDING**

### 3.2 OD-08 — JWT conflict resolution

- **Current status:** **PENDING**, Tier 1. G-00 approves the JWT family but does not resolve the reported P0/P1 prohibition.
- **Recommendation:** **PROPOSED — Option A:** formally record that G-00 supersedes that prohibition for the new native participant client, where tokens use OS secure storage. Admin browser authentication remains a separate Faiza-owned OD-11 decision. **Alternative:** Option B only after owners verify the historical wording and explicitly confirm its browser-storage-only meaning.
- **Why:** A written resolution prevents contradictory implementation authority.
- **Consequences:** JWT must never be placed in insecure mobile storage; this choice does not authorize browser `localStorage` or settle Admin sessions.
- **Dependencies:** G-03, OD-11 and DEC-038.
- **OWNER DECISION: PENDING**

### 3.3 G-03 / DEC-003 — access, refresh, session and revocation architecture

- **Current status:** **PENDING**, P0, Tier 2; JWT family alone is approved.
- **Recommendation:** **PROPOSED — Option A:** a short-lived signed access JWT and a high-entropy opaque refresh token. Rotate refresh tokens on use, store only their hashes in server-side `DB-E005 auth_sessions`, detect reuse and revoke the token family. Store mobile credentials only in OS secure storage.
- **Why:** It supports real logout, per-device sessions, remote revocation and bounded stolen-token exposure.
- **Consequences:** JWT claims (`sub`, session ID, audience/type, issue/expiry) are hints, not sole authority for mutable status, tier, roles or permissions; protected requests check current server state. Signing-key lifecycle and refresh/reuse behavior must be tested.
- **Dependencies:** G-00, G-02, G-05, OD-08, `API-DEC-002`; `DB-E001`, conditional `DB-E005`, and `DB-E053` audit.
- **OWNER DECISION: PENDING**

### 3.4 G-05 / DEC-053 — lifetime, re-authentication, devices and logout

- **Current status:** **PENDING**, P0, Tier 2.
- **Recommendation:** **PROPOSED — Option C:** access token 15 minutes; refresh session 7-day idle and 30-day absolute limit; one token family per device; current-device logout revokes that family; sign-out-all, password reset/change and suspension revoke all participant families; require credentials/recent authentication within 10 minutes for sensitive actions. Biometric local unlock is outside the minimum scope.
- **Why:** These simple bounded values provide practical protection and server-side control for a university project.
- **Consequences:** Clients must handle expiry/rotation without replay; authentication failures and logout remain neutral and idempotent where specified. Multi-device sessions are allowed but independently visible/revocable.
- **Dependencies:** G-03; OD-11 is separate for Admin. Exact times are proposals and require owner approval.
- **OWNER DECISION: PENDING**

### 3.5 G-04 / DEC-052 — email verification and password reset

- **Current status:** **PENDING**, P0, Tier 2.
- **Recommendation:** **PROPOSED — Option A:** an HTTPS app/universal link carrying a random, single-purpose token; keep only its hash in `DB-E004`. Proposed expiry: 24 hours for email verification and 30 minutes for reset; single use, attempt/rate limits, and resend invalidation. **Alternative:** Option C (typed code) only if owners formally reinterpret the signed-link requirement.
- **Why:** App links retain the source's signed/single-purpose flow and give a coherent mobile experience.
- **Consequences:** Reset-request and login responses must be neutral to prevent account enumeration; successful reset revokes all participant sessions. A link-association PoC and safe token redaction are required.
- **Dependencies:** G-03, OD-04, `API-E-004..006`, `DB-E001`, `DB-E004`.
- **OWNER DECISION: PENDING**

### 3.6 G-06 / DEC-047 — active participant role persistence

- **Current status:** **PENDING**, P0, Tier 2.
- **Recommendation:** **PROPOSED — Option A:** server-side active-role source of truth. A bounded local cache may improve startup but must be validated against `GET /me/roles`; `PUT /me/active-role` accepts held roles only.
- **Why:** It avoids two authoritative values and remains consistent after enrollment changes or revocation.
- **Consequences:** Active role selects context only; it never grants a role. Every protected operation still enforces current role and resource authorization on the server.
- **Dependencies:** DEC-005, `API-E-008..010`, `DB-E002 account_roles`.
- **OWNER DECISION: PENDING**

### 3.7 BE-DEC-04 — password hashing and policy

- **Current status:** **PENDING**; only adaptive salted hashing is sourced/proposed by `BE-AUTH-004`.
- **Recommendation:** **PROPOSED:** Argon2id, initially `m=19456 KiB, t=2, p=1`, benchmarked and raised when the deployment permits. Accept 15–128 Unicode characters (including spaces), no composition rule, no silent truncation, reject common/compromised passwords without sending them to a third party, and do not force periodic expiry. Password change requires current/recent authentication.
- **Why:** A long passphrase policy is usable; Argon2id is memory-hard. **Alternative:** bcrypt at an approved cost only if Argon2id is unavailable, with its 72-byte limitation explicitly handled.
- **Consequences:** Hash parameters must be stored with each hash and support rehash-on-login. Passwords and hashes never enter logs, responses or Git.
- **Dependencies:** Runtime benchmark, rate limiting, G-03/G-05, `DB-E001 password_hash`, `API-E-001/002/005`.
- **OWNER DECISION: PENDING**

### 3.8 DEC-016 and OD-04 — phone/email delivery

- **Current status:** **DEC-016 PENDING**, P1, Tier 3; **OD-04 PENDING**, Tier 3.
- **Recommendation:** **PROPOSED — DEC-016 Option A** and **OD-04 Option B** for development: clearly labelled simulated phone verification, no new Founder Tier 1 prerequisite, local/dev email capture, and simulated SMS. Select and privacy-review real providers in a later owner decision before any production-like release.
- **Why:** It avoids provider cost and invented assurance while keeping testable development flows.
- **Consequences:** Simulation must be obvious in UI/data and cannot issue a universal hardcoded OTP. Codes are single-purpose, expiring, attempt-limited and stored hashed in conditional `DB-E006`. Development email capture must not be mistaken for real delivery.
- **Dependencies:** G-04, `BE-DEC-07`, `API-E-007`, `DB-E006`; push remains outside this decision.
- **OWNER DECISION (DEC-016): PENDING**
- **OWNER DECISION (OD-04): PENDING**

### 3.9 DEC-005 and BE-DEC-12 — multiple roles and removal

- **Current status:** **DEC-005 PENDING**, P1, Tier 3; **BE-DEC-12 PENDING**.
- **Recommendation:** **PROPOSED — DEC-005 Option B:** role switching plus add-role. **PROPOSED — BE-DEC-12:** do not expose removal until owners define effects on owned Businesses, interests, Deals, access history and audit; preserve `removed_at` capability only as a draft data-design possibility.
- **Why:** This covers the main multi-role need without inventing destructive ownership-transfer rules.
- **Consequences:** Enrollment must be idempotent and role data isolated. Role removal cannot be inferred from a nullable database column.
- **Dependencies:** G-06, `BE-USR-001..004`, `DB-E002`, role-specific authorization; Deal Manager policies remain Faiza-owned.
- **OWNER DECISION (DEC-005): PENDING**
- **OWNER DECISION (BE-DEC-12): PENDING**

### 3.10 BC-15 — versioned Terms of Service and simulation disclaimer

- **Current status:** **OPEN / content unavailable**; required by `BE-AUTH-002`, while `DB-E007/E008` shapes remain DRAFT.
- **Recommendation:** **PROPOSED:** owners supply the exact Terms of Service and simulation disclaimer. Assign immutable document code, version, effective timestamp and content hash; registration records the exact accepted versions and timestamp atomically with the account. Never ship placeholder legal text.
- **Why:** Consent cannot be evidenced against mutable or absent content.
- **Consequences:** Registration must fail safely when required active versions are unavailable; later versions require an explicit re-consent policy and UI state.
- **Dependencies:** Owner/legal content, `API-E-001` and `API-E-011`, `DB-E007 legal_document_versions`, `DB-E008 consent_records`, `AC-020`.
- **OWNER DECISION (texts, versions and re-consent policy): PENDING**

### 3.11 Participant/Admin authentication isolation

- **Current status:** **OD-03 APPROVED** for separate Web Admin and no public Admin registration; **OD-09, OD-11, DEC-038, BE-DEC-16 and BE-DEC-18 PENDING**.
- **Recommendation:** **PROPOSED:** keep participant `DB-E001 accounts` and Admin `DB-E003 admin_accounts` distinct; participant `/auth/*` and Admin `/admin/auth/*` routes use separate principal/session namespaces, token audience/type, authorization middleware and preferably signing keys. Reuse reviewed primitives only, not identities or permission claims.
- **Why:** It prevents participant tokens and mutable role claims from crossing into privileged Admin operations.
- **Consequences:** `API-E-093/094` and Admin browser storage/session design are Faiza-owned and cannot be inferred from participant JWT choices. Public Admin registration remains prohibited. Admin and Deal Manager implementation is out of Alvi's scope.
- **Dependencies:** OD-08, OD-09, OD-11, DEC-038, G-05; shared coordination between Alvi and Faiza.
- **OWNER DECISION (remaining Admin auth model): PENDING**

### 3.12 Auth API Contract and database migration authorization

- **Current status:** **BE-DEC-15 PENDING**; `API_Contract.md` 0.3-DRAFT and `Database_Design.md` 0.3-DRAFT authorize neither implementation nor migration. `API-DEC-002` is PENDING.
- **Recommendation:** **PROPOSED:** approve a versioned, machine-readable auth slice with a named owner and change process. Review draft participant operations `API-E-001..013`—especially register, login/logout, reset, verification and `/me`—and assign exact IDs/paths for refresh and sign-out-all before coding. Separately approve migration ordering/ownership and the auth subset of `DB-E001`, `E002`, conditional `E004..E006`, `E007`, `E008` and `E053`.
- **Why:** Clients, backend, tests and schema need one approved contract; draft endpoint/table catalogues are not implementation permission.
- **Consequences:** No migration may run and no draft physical column becomes policy by implementation. Contract review must preserve the approved response envelope and neutral errors. Faiza reviews shared types/boundaries without transferring Admin ownership.
- **Dependencies:** G-10, OD-08, G-03..G-06, BE-DEC-04, DEC-005/016, OD-04, BC-15; migration tool/profile and non-production environment authorization.
- **OWNER DECISION (API contract): PENDING**
- **OWNER DECISION (migration design and execution scope): PENDING**

## 4. Proposed shared interface boundary

- Participant principal: participant account ID, current server-validated status/tier and explicit active role; no Admin identity or Deal Manager global role.
- Admin principal: separate internal Admin ID and privileges, provisioned by a still-pending policy; no participant token accepted.
- Shared response/error vocabulary may be coordinated, but login endpoints, credentials, session cookies/tokens and authorization middleware remain isolated.
- All mutable permissions/statuses are evaluated from current server state; JWT claims alone never authorize Admin, participant role, Business, Deal or Deal Manager actions.
- Shared audit events redact passwords, tokens and verification codes; correlation IDs may cross module boundaries.
- Alvi owns participant contract implementation; Faiza owns Admin and Deal Manager contracts; both approve changes to shared schemas and integration behavior.

## 5. Approval checklist and milestone gates

### Before Phase 0 authentication evidence

- [ ] G-10 / DEC-055 explicitly names owners, environment and allowed Option B artifacts.
- [ ] OD-08 records the JWT conflict resolution.
- [ ] OD-06 provides an authorized non-production environment where required.

### Before participant auth contract/schema freeze

- [ ] G-03 / DEC-003 approves access/refresh/rotation/revocation/storage/key principles.
- [ ] G-05 / DEC-053 approves exact lifetimes, device, logout and re-authentication policy.
- [ ] G-04 / DEC-052 approves link versus code and reset/verification semantics.
- [ ] G-06 / DEC-047 approves active-role persistence.
- [ ] BE-DEC-04 approves password policy and hashing parameters/process.
- [ ] DEC-005 and BE-DEC-12 approve multi-role scope and removal handling.
- [ ] DEC-016 and OD-04 approve simulated/real delivery boundaries.
- [ ] Owners supply/version BC-15 Terms and simulation disclaimer.
- [ ] BE-DEC-15 and API-DEC-002 approve contract ownership/format and complete auth operations.

### Before migrations or product implementation

- [ ] Owners approve the auth entity/field subset and migration naming, order, rollback and shared ownership.
- [ ] G-10 explicitly authorizes the named participant-auth implementation milestone.
- [ ] Alvi and Faiza sign off the participant/Admin isolation interface; OD-09/OD-11 remain Faiza-owned gates for Admin work.
- [ ] Testing scope maps `TS-TC-001..016`, auth API tests and relevant security tests; execution waits for G-10 and an approved build/environment.

### Before integrated or release testing

- [ ] Neutral login/reset behavior, token reuse/revocation, suspension, cross-role denial, consent evidence and secret redaction have approved acceptance criteria.
- [ ] Real-provider testing occurs only after provider, privacy and environment approval; otherwise the build is visibly simulation-only.
- [ ] Admin auth and Deal Manager tests are planned and owned by Faiza; participant auth tests are owned by Alvi; shared boundary tests are coordinated.

## 6. Proposed Phase 2.4+ sequence

1. **PROPOSED Phase 2.4:** owners complete this checklist and record decisions in the authoritative Decision Register; no code.
2. **PROPOSED Phase 2.5:** freeze the participant auth API/error/state contract and shared Admin boundary after BE-DEC-15 approval.
3. **PROPOSED Phase 2.6:** review and authorize auth migrations; design first, execute only under a separately explicit instruction.
4. **PROPOSED Phase 2.7:** implement backend participant identity, password, legal consent and one-time-token foundations under G-10 authorization.
5. **PROPOSED Phase 2.8:** implement rotating sessions, refresh/revocation/logout and current-state authorization.
6. **PROPOSED Phase 2.9:** implement Alvi-owned mobile registration/login/verification/reset/role-context UI with secure token storage.
7. **PROPOSED Phase 2.10:** execute participant positive/negative/security tests and coordinated boundary tests; Faiza independently implements Admin authentication and Deal Manager when their decisions are authorized.

## 7. Review assertion

Every recommendation in this document is **PROPOSED**. Every requested owner decision remains **PENDING**. The proposal preserves G-00's JWT-family direction, OD-03's separate Web Admin/no-public-registration boundary, G-01's independent-new-system direction, OD-07's fresh-database direction, and OD-01's approach-only limit; it does not convert any DRAFT API or database shape into an approved requirement.
