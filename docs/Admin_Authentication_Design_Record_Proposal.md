# Vault Ventures Mobile App — Admin Authentication Design Record (Proposal)

**Status:** Approval proposal only. This document does not approve or authorize implementation, database changes, migration execution, provisioning, or deployment. If it differs from `DECISIONS 2_REV6.md`, the Decision Register takes precedence. No decision status is changed by this document.

## 1. Decision table

| Category | Item | Record |
|---|---|---|
| CONFIRMED REQUIREMENTS | Admin identities | Exactly two fixed accounts: `fixed-admin-account-1` and `fixed-admin-account-2`; equal Full Admin access. |
| CONFIRMED REQUIREMENTS | Account creation | No public or in-app Admin account creation. |
| CONFIRMED REQUIREMENTS | Authentication | Email, password and TOTP MFA. This requirement was owner-confirmed for this proposal; DEC-038 remains PENDING in the Decision Register until formally updated. |
| CONFIRMED REQUIREMENTS | Passwords and secrets | Use the existing Argon2id password-hashing helper. Never hardcode or expose passwords, TOTP secrets, recovery codes or signing keys. |
| PROPOSED TECHNICAL CHOICES | Identity and authorization | Separate Admin identity, session store, token validation and middleware. Both fixed accounts receive the same Admin permission set; its feature scope remains subject to OD-10. |
| PROPOSED TECHNICAL CHOICES | Browser session | Admin-only JWT access credential in a host-only `HttpOnly; Secure; SameSite=Strict` cookie, with server-side session/revocation state, CSRF protection and strict origin validation. No browser storage of tokens. |
| PROPOSED TECHNICAL CHOICES | Session profile | Five-minute access JWT; eight-hour absolute and fifteen-minute idle session limits. These values require approval under G-05 / OD-11. |
| PROPOSED TECHNICAL CHOICES | MFA recovery | Operator-controlled factor reset and re-enrolment; do not generate or disclose recovery codes. |
| PENDING PROJECT-WIDE DECISIONS | Authorization to work | G-10 / DEC-055 remains PENDING. This proposal is not development authorization. |
| PENDING PROJECT-WIDE DECISIONS | Browser authentication conflict | OD-08 remains PENDING; the JWT/browser restriction must be explicitly resolved. |
| PENDING PROJECT-WIDE DECISIONS | Token and session policy | G-03, G-05 and OD-11 remain PENDING. |
| PENDING PROJECT-WIDE DECISIONS | Release and environment | OD-06, OD-10, OD-12 and G-07 remain PENDING where applicable. |
| PENDING PROJECT-WIDE DECISIONS | Admin provisioning | OD-09 remains PENDING; the two fixed identities are confirmed constraints, but the provisioning and disablement methods are not selected. |
| PENDING PROJECT-WIDE DECISIONS | Elevated authentication | DEC-038 remains PENDING in the Decision Register despite the owner-confirmed TOTP requirement stated above. |

## 2. Scope and boundaries

This proposal covers Admin sign-in, MFA, session lifecycle, provisioning and recovery only. It does not define the complete Admin feature inventory or grant capabilities beyond the owner-approved scope. Public and in-app account-creation operations are absent.

Participant authentication is explicitly out of scope. Do not modify participant routes, middleware, token configuration, session behavior, tests, or the M03 participant-session migration. Admin credentials must not authenticate as a participant, and participant credentials must not authenticate as Admin.

## 3. Proposed architecture

- Keep the existing React/TypeScript/Vite Admin scaffold; frontend selection remains subject to OD-12.
- Add a separate Admin API module and `admin-auth` middleware. Do not reuse participant-only authentication middleware for Admin authorization.
- Keep Admin identity separate from participant `accounts` and `account_roles`.
- Proposed JWT claims identify an Admin-specific issuer/audience/type and session ID. Use an Admin-only signing key held outside Git and the database. Algorithm, key custody and rotation require approval.
- Store refresh/session state server-side; persist only a refresh-token hash. Re-check Admin status and session revocation on every protected request.
- Use host-only, `HttpOnly`, `Secure`, `SameSite=Strict` cookies; require a session-bound CSRF token and exact approved Origin validation for unsafe methods. Never put credentials in URLs or browser storage.
- Apply generic credential failures, redacted security/audit logging, and rate limiting without permanent account lockout. Thresholds and rate-limit storage are not selected here.
- Reuse the repository’s existing Argon2id helper without changing participant authentication. Password-policy values remain subject to approval.
- TOTP requires the seed to reach the intended authenticator during enrollment. A one-time, no-store enrollment QR/URI is proposed, not returned in logs, audit records, URLs, source files or this document. The owner must confirm that this restricted transfer is consistent with “never expose TOTP secrets.”

## 4. Proposed schema and migration dependency

All tables and columns below are proposed physical design, not an approved schema.

| Table | Proposed data |
|---|---|
| `admin_accounts` | `id`, `public_id`, unique normalized `email`, `password_hash`, `status`, `mfa_enrollment_status`, `provisioned_at`, nullable `provisioned_by_admin_id`, `last_login_at`, timestamps. |
| `admin_mfa_factors` | `id`, `admin_account_id`, encrypted TOTP secret, encryption-key version, factor status, enrollment/revocation timestamps, `last_accepted_step` for replay prevention. Encryption key remains outside Git and DB. |
| `admin_mfa_challenges` | `id`, nullable `admin_account_id`, challenge-token hash, purpose, expiry, attempt count, consumed timestamp. Never store a TOTP code or raw challenge token. |
| `admin_auth_sessions` | `id`, public session ID, `admin_account_id`, session-family ID, refresh-token hash, issue/absolute-expiry/last-activity timestamps, rotation lineage, revocation timestamp and reason. |

The two-email allowlist and account-count checks belong in the operator provisioning process; a unique-email constraint alone does not enforce “exactly two.” A least-privilege runtime database identity that cannot insert/delete Admin accounts is proposed, subject to database-user and deployment approval.

Admin authentication events depend on shared audit entity **DB-E053**. No DB-E053 migration exists in the current migrations directory. The shared audit schema must be approved and available before Admin auth is enabled; do not invent or duplicate its schema here.

After confirming the authorized state of M01–M03, add a new timestamped forward-only Admin-auth migration after the current migration sequence. Do not alter M03. Migration execution requires separate explicit database-write authorization; creating a migration file does not authorize running it. Follow the [migration policy](./../database/migrations/README.md).

## 5. Proposed provisioning and authentication flows

### Operator provisioning

1. An authorized operator runs a controlled bootstrap tool outside public API and Admin UI.
2. The tool accepts passwords through a protected input channel, hashes them with the existing Argon2id helper, and provisions only the two fixed email identities.
3. It fails closed if the existing Admin account set does not match the expected initial state. It never prints passwords, hashes, TOTP seeds or signing keys.
4. It records the provisioning event through the approved audit mechanism. Operator identity, authorization, repeat-run behavior and emergency disablement remain pending under OD-09 / related decisions.

### Initial MFA enrollment

1. Admin submits email and password.
2. On valid credentials, the API issues only a short-lived, restricted enrollment challenge—not a Full Admin session.
3. The Admin completes TOTP setup through the approved one-time enrollment transfer.
4. A valid TOTP confirmation activates the factor and issues the Admin session. Invalid or expired challenges do not grant access.

### Subsequent login

1. Email/password verification returns a restricted MFA challenge; it never grants protected Admin access by itself.
2. TOTP verification checks expiry and atomically rejects a previously accepted time step.
3. On success, the API issues the proposed Admin-only access JWT and rotating refresh credential in protected cookies and records the audit event.
4. Unknown email, wrong password and failed MFA do not disclose account existence or return secrets. Throttling is distinguishable, bounded, and does not permanently lock an account.

### Expiry, logout and recovery

- Expired absolute/idle sessions and revoked sessions are refused by the server; the UI distinguishes authentication expiry from a transient server error.
- Logout revokes server-side session state and clears cookies; prior credentials are refused.
- Disabled Admin status is checked server-side on every request and applicable sessions are revoked.
- Recovery is proposed as an operator-controlled MFA reset: revoke sessions, reset the factor, require re-enrolment, and audit the action. No recovery codes or public/in-app recovery route are proposed. Identity-verification and operator-authority procedures remain pending.

## 6. Proposed API contract

The draft contract contains login/logout entries API-E093/E094. Their request/response semantics require revision to support MFA. Proposed routes:

| Method and route | Purpose |
|---|---|
| `POST /api/v1/admin/auth/login` | Verify email/password; return a restricted MFA/enrollment challenge, not a full session. |
| `POST /api/v1/admin/auth/mfa/enrollment/start` | Start restricted TOTP enrollment; no-store response. |
| `POST /api/v1/admin/auth/mfa/enrollment/confirm` | Verify initial TOTP and activate the factor. |
| `POST /api/v1/admin/auth/mfa/verify` | Complete login MFA and issue the Admin session. |
| `POST /api/v1/admin/auth/refresh` | Rotate refresh credential and renew the approved session. |
| `GET /api/v1/admin/auth/session` | Return safe current-session state for frontend reload; no credential material. |
| `POST /api/v1/admin/auth/logout` | Revoke the current server-side session and clear cookies. |

The route list, cookie contract, CSRF/origin rules, challenge responses, error taxonomy, throttling behavior and audit events require API-contract approval. Provisioning and MFA recovery remain operator procedures, not public API routes.

## 7. Implementation order

1. Approve dependencies and create the reviewed Admin schema migration, including the approved DB-E053 prerequisite.
2. Create and test the operator-controlled provisioning tool.
3. Implement separate Admin auth API, middleware, session revocation, CSRF and origin checks.
4. Implement TOTP enrollment, verification, replay prevention and operator recovery.
5. Implement Admin sign-in/MFA/session frontend states using the approved frontend choice.
6. Add and run backend, migration, security, frontend and participant-regression tests in an authorized non-production environment.

No phase starts before G-10 authorization. Migration execution and operational provisioning each require their own explicit authorization.

## 8. Security tests and deployment prerequisites

**Required tests:** exactly two fixed accounts; no third/public/in-app creation; Argon2id hashing and no plaintext; generic unknown-email/wrong-password response; MFA required before protected access; invalid/expired/replayed TOTP refusal; challenge attempt limits; Admin/participant credential isolation; cookie attributes; CSRF and Origin enforcement; refresh rotation/replay; logout and disabled-account revocation; absolute/idle expiry; no permanent account lockout; audit completeness and secret redaction; migration ordering and FK/uniqueness checks.

**Deployment prerequisites:** approved G-10 and linked auth decisions; authorized non-production environment (OD-06); approved Admin origin and TLS; DB-E053 available; separate secret/key custody and rotation process; operator provisioning/recovery authorization; approved rate-limit store/thresholds; approved frontend, JWT/TOTP dependencies and session policy. Do not deploy credentials or secrets in Git or this document.

**Rollback:** migrations are forward-only. If DDL partially fails, inspect the database and repair with a reviewed forward migration; do not edit/delete applied migrations or automatically drop Admin data. Disable Admin auth fail-closed and revoke sessions if application rollback is needed. A database backup/restore or migration execution requires separate authorization.

## 9. Approval record

This is a proposal for owner review. Approval must be recorded in the Decision Register; this document does not amend it.

| Decision area | Proposed owner action | Current status |
|---|---|---|
| Owner-confirmed account, equal-access, no-self-registration, password-hashing and TOTP requirements | Preserve as requirements; reconcile TOTP with DEC-038 in the authoritative register. | Requirements confirmed; register update pending |
| OD-09 provisioning, disablement and operator recovery | Approve or replace the controlled operator process. | PENDING |
| OD-08 browser/JWT conflict; OD-11 Admin web session | Explicitly approve or reject the proposed browser-cookie session model. | PENDING |
| G-03 token/signing model; G-05 limits and re-authentication | Approve or replace each proposed technical value/model. | PENDING |
| OD-10 Full Admin feature scope; OD-12 frontend; OD-06 environment | Approve the required inventory and technical/environment choices. | PENDING |
| DB-E053 schema, API contract, dependencies and migration execution | Approve shared schema/contracts and separately authorize execution when ready. | PENDING |
| G-10 / DEC-055 | Explicitly authorize the development phase and owners/sequencing. | PENDING |

No implementation, migration, provisioning, deployment or testing is authorized by this proposal.
