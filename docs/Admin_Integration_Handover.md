# Vault Ventures Mobile App — Admin Integration Handover

**Scope:** Step 18 Admin persistence handoff
**Status:** Admin-specific adapter code and synthetic-query tests are ready for joint integration review. No migration was created or executed, no live database was contacted, and production Admin authentication remains fail-closed.

## Completed Admin implementation

The implementation reuses the canonical entities and contracts in the Decision Register, Admin SQL draft, Database Design and API Contract. The new repositories are candidate adapters only; they do not establish that the draft schemas have been approved or applied.

- Admin auth persistence uses DB-E003, the existing Argon2id helper, encrypted TOTP factors, replay-step updates, hashed recovery codes and a candidate DB-E005 opaque-session adapter. Recovery revokes Admin sessions within the same injected transaction. Versioned keys, challenge storage, rate-limit storage, credentials and session services remain injected.
- Tier 1 Verification has a MySQL repository for the pending queue, detail, row locking, decisions, Tier 1 update and dashboard counts. Its decision path locks the Participant account before the verification request and writes through injected unit-of-work and audit dependencies. It returns no evidence content or storage metadata.
- User directory reads and the three scoped Overview metrics use MySQL account, role and verification queries. Additional Overview role/account counts and date-bounded verification decision counts are database-backed.
- Admin operations have candidate persistence for Participant suspension/restoration, targeted Participant-session revocation, post-publication Business listing flag/suspend/restore, moderation history and redacted Audit Log reads. Mutations require version checks, transaction-scoped reauthorization and audit writes. Business listing visibility is stored separately from the Business publication lifecycle.
- `createMySqlAdminPersistence({ pool, clock })` composes injectable repositories and services without opening a connection. Its read and operations routers retain their non-production guard. The normal API composition was not changed to mount these dependencies.
- Existing Admin UI files and Participant modules were not changed. No SQL was added to `database/migrations/`.

The affected adapters and their focused tests are listed under [Changed files](#changed-files). The production API continues to use the approved fail-closed Admin auth foundation; none of these adapters enables successful login, session issuance, real data access or production Admin routes.

## Database dependencies and blockers

No Admin schema is present in the tracked migration set. In particular, the current M03 creates Participant-only `auth_sessions`; there is no tracked migration for `admin_accounts`, Admin MFA/recovery, DB-E053 audit, verification tables or DB-E026. The current migration review and schema mismatch notes remain in [database/migrations/README.md](../database/migrations/README.md#participant-and-admin-integration-review).

| Entity or contract | Exact remaining dependency before integration or enablement |
|---|---|
| DB-E003 `admin_accounts` | Approve the exact canonical columns and email comparison/collation. No Admin identities, passwords or seed records may be placed in a migration. Provisioning method and operator authority remain pending; any real provisioning requires separate documented approval from both Alvi and Faiza. |
| Admin TOTP and recovery | Review the factor/recovery SQL draft, constraints and ciphertext/key-version handling. Approve key custody, rotation operations and recovery API/procedure. A successful recovery must atomically consume a code, require TOTP re-enrollment, invalidate the factor, revoke Admin sessions and write audit. |
| DB-E005 `auth_sessions` | Jointly review the proposed extension after M03 and DB-E003. Confirm exactly-one-principal constraints, nullability, unique hash behavior, CHECK/index support, expiry/touch/revocation queries and that Participant refresh replacement remains Participant-only. Do not apply the extension or wire it into Participant auth. |
| DB-E053 `audit_log_entries` | Resolve the documented `target_type` nullability difference between the SQL draft (`NOT NULL`) and Database Design (nullable). Approve actor/result/action mapping, public-reference projection, JSON allowlist, runtime INSERT/SELECT grants, append-only enforcement, access auditing and retention/purge authority. No DB-E053 migration currently exists. |
| DB-E017..E020 Verification | Confirm protected-file (E017), request (E018), evidence-link (E019) and event (E020) fields, status/reason rules, generated open key, row-version semantics and engine support. Jointly approve account → request → event/audit lock ordering and concurrent Participant login/refresh/suspension behavior. E019/evidence retrieval remains disabled until OD-05 storage, access and scanning decisions are approved. |
| Participant suspension | Approve `accounts.admin_status_version`, `suspended_at` behavior, reason/audit fields and an account-first concurrency contract shared with Participant login/refresh. Confirm revocation affects only the target Participant's sessions and that restore never revives them. Confirm implications for owned Businesses, interests and Deals. No Participant code was modified in this step. |
| DB-E021/DB-E026 Business moderation | The Business foundation migration is not present. Jointly confirm the exact `title`/Stage 1 summary projection, `listing_suspended_at`, `listing_row_version`, publication-state interaction and the DB-E026 action allowlist/history. Review effects on discovery, interests and Deals. Pre-publication approval is not implemented. |
| Challenge, rate limit and runtime auth | Choose and inject an approved, atomic short-TTL challenge store and rate-limit store; confirm trusted-client-IP/proxy handling and the approved progressive delay implementation. Approve exact HTTPS Origin, CSRF, cookie and runtime settings. The seven production auth routes keep their foundation 503 behavior until successful-response and deployment contracts are ready. |
| Environment and grants | Approve a target and schema/ledger baseline, a least-privilege application account with no DDL/provisioning powers, a separate migration account and the exact database-engine compatibility checks. The MySQL configuration in `services/api/src/config/database.js` requires `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` and `DB_NAME`; do not commit a `.env` or credentials. |
| Project gates | G-10 / DEC-055 remains pending for project-wide work. OD-05, OD-08, OD-09, OD-10, OD-11, OD-12 and linked API/security choices retain their recorded statuses outside their exact scoped approvals. This handover does not change any decision status. |

These are shared integration dependencies, not reasons to discard or delay the independently testable Admin adapters. They do block applying schemas, enabling shared writes, real provisioning, evidence access and production authentication.

## Migration order for joint review

This is a dependency order for a future reviewed migration plan, **not an authorization to create or execute migrations**. Preserve all existing migration filenames, contents and checksums; use the canonical sequence and fresh-target/ledger gates in the migration README.

1. Jointly verify the target's actual `schema_migrations` ledger and physical schema. Review and separately authorize the existing Participant foundation in its recorded order: M01 → M02 → M03. If applying the published profile batch, follow the README's M04/profile ordering and correction gate; do not reorder, edit or replay applied migrations.
2. After a separate schema decision, add canonical DB-E003 Admin identity.
3. Add canonical DB-E053 audit and approved grants/projection prerequisites.
4. Add Admin TOTP factor and recovery persistence.
5. After M03 and DB-E003, add the reviewed DB-E005 Admin-principal/session extension.
6. Add the reviewed Participant status-version extension and the atomic suspension/session-revocation integration. This is shared work and needs Alvi/Faiza review.
7. Add DB-E017 protected-file metadata, then DB-E018 Verification requests, then DB-E019 evidence links and DB-E020 transition events. Enable the complete workflow only after the request, event, audit and authorized evidence paths are all ready.
8. Add/review the DB-E021 Business foundation and its listing-suspension/version extension, then DB-E026 moderation history. Review discovery, interest and Deal effects before enabling listing actions.

Every step requires an immutable reviewed migration filename/checksum, engine/constraint review, least-privilege grants, target-specific preflight and the separate explicit execution authorization described in the migration README. No migration was run for this work.

## Integration instructions

1. Alvi and Faiza review the candidate SQL/schema deltas together, including shared account/session locking, suspension revocation, audit mapping/projection, Verification, and Business listing effects. Update the Decision Register and joint migration review record for any decision that must change; do not infer approval from this document or the adapter code.
2. Verify a non-production isolated target and its applied migration ledger before comparing it with these candidate queries. The adapters assume the draft columns/tables and are not schema discovery or migration tools.
3. Once the dependencies above are approved and applied by an authorized operator, create the approved pool and clock and pass them to `createMySqlAdminPersistence({ pool, clock })`. Inject the approved Admin session/security dependencies, challenge store, rate-limit store, session resolver and cursor key. Do not create a public provisioning path.
4. Compose the read and operations routers only in the approved non-production path initially. Verify authorization, CSRF/origin handling, redaction, audit projection and transaction behavior using synthetic accounts. Review before enabling any production routes.
5. Run isolated real-MySQL compatibility and transaction/concurrency tests only after joint review and separate authorization for the named target. Keep production authentication fail-closed until security/API contracts and all schema prerequisites are verified.

### Runtime configuration requirements

- Database settings: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`; use a separately controlled, least-privilege application account. Migration credentials remain separate and must never be exposed to the API.
- Passwords use the existing Argon2id helper. The dummy hash and password policy need approved runtime values; never log or return a password or hash.
- TOTP needs an injected versioned key provider that returns exactly 32-byte AES-256 keys and can resolve prior approved key versions. Keep key material outside SQL, source control, audit payloads and logs.
- Session issuance needs injected opaque-credential generation and SHA-256 hashing (the database adapter accepts a 32-byte digest only). The cookie security helper needs an exact HTTPS Origin, approved cookie name/SameSite value, CSRF header and session-bound CSRF provider. Do not select deployment-specific values from the code defaults.
- MFA challenge and login-rate state are not MySQL entities in the approved schema. Inject approved atomic TTL stores and fail closed on their unavailability. Trusted proxy/IP rules and the delay schedule still require approval.
- Do not set migration authorization flags, run `db:migrate`, seed Admin accounts, read a legacy database or place secrets in this repository.

## Changed files

- `services/api/src/modules/admin-auth/admin-auth.repository.mysql.js`
- `services/api/src/modules/admin-auth/admin-auth.persistence.js`
- `services/api/src/modules/admin-persistence.mysql.js`
- `services/api/src/modules/admin-read/admin-audit.repository.mysql.js`
- `services/api/src/modules/admin-read/admin-operations.repository.mysql.js`
- `services/api/src/modules/admin-read/admin-operations.routes.js`
- `services/api/src/modules/admin-verification-queue/admin-verification-queue.repository.mysql.js`
- `services/api/test/admin-auth.persistence.test.js`
- `services/api/test/admin-auth.repository.mysql.test.js`
- `services/api/test/admin-audit.repository.mysql.test.js`
- `services/api/test/admin-operations.repository.mysql.test.js`
- `services/api/test/admin-persistence.mysql.test.js`
- `services/api/test/admin-verification-queue.repository.mysql.test.js`
- `services/api/package.json`
- `docs/Admin_Integration_Handover.md`
