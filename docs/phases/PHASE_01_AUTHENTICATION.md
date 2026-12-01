# Phase 01 — Authentication & Account Management

## Step 01.1 — Owner-approved Sign Up scope

Apply the four-step flow recorded in the [Revision 6 approval log](../DECISIONS%202_REV6.md#19-approval-log) for this feature. Collect one starting participant role, required personal and account fields, the selected role's minimum fields, and two separate initially unchecked legal acceptances after a review with edit actions. Preserve edits while navigating the wizard. Never include passwords in the review summary. Keep NID, selfie, bank details, business plans and financial documents outside registration.

The minimum fields in the approval log are collected before submission, superseding the AUTH-002 deferral option for this set. A successful write must atomically save the account, membership, profile information and versioned consents and make the information available in the user's profile. Confirm only persisted success and require explicit Sign In. Verification implementation remains subject to its decision gates.

Acceptance for this step covers all three roles, validation, duplicate registration, both consent checks and version integrity, rollback, profile readback, network failure, and security. Step 01.2 requires a separate assignment after owner acceptance.

Local implementation uses one starting membership, the existing account display name and E.164 phone fields, and nullable additive signup profile fields. Investor preferences reuse the existing budget and catalog relationships. Professional availability uses weekly hours and a start date. Overall experience level uses the existing proficiency labels, independently of per-skill proficiency. Primary skills are catalog-linked without asserting proficiency for individual skills. Signup-only additions are displayed in the authenticated owner Profile.

Vault Ventures Mobile App · PARTIALLY IMPLEMENTED

## Step 01.2 — Sign In implementation notes

Legacy source review found Laravel 12 and Sanctum 4.3, a normalized email request with Bcrypt password input validation, generic invalid-credential feedback, and login limits by email/IP and IP. The web guard regenerates the cookie session after login and returns role and verification data. Logout invalidates the session. These are static findings from the legacy backend.

The mobile screen uses the existing participant session API, native secure storage and protected route guards. It validates email and password presence, focuses the password field from the email keyboard, and guards against overlapping submissions from the keyboard and button. Recovery entry feedback is informational.

Participant Sign In enforces the approved 5/30 limits in 60-second fixed windows before validation and credential checking, after JSON parsing. Blocked requests do not extend windows. HTTP 429 carries a generic error and Retry-After in seconds. The mobile client displays a wait message and does not automatically retry.

The limiter uses the direct socket address and ignores forwarding headers. Clients behind a proxy or shared NAT can share a quota. The local demo uses bounded per-process memory. A restart clears counters and multiple instances each enforce independent quotas. The capacity ceiling temporarily rejects new buckets rather than evicting active limits. Proxy deployments and shared quotas require trusted ingress configuration and shared enforcement.

No physical-device Sign In acceptance evidence is recorded in this checkpoint.

## Step 01.3 — Email OTP preparation

The Participant API exposes authenticated request/resend and confirmation for the email stored on the account. The forward-only migration adds a current challenge and account-scoped rolling quota events. Requests serialize on the account row. Failed transport attempts consume delivery quota, and only successful confirmation updates the email verification timestamp. Verification does not change Tier 0 or gate existing participant routes. Expired events are pruned per active account and event type; a global retention job remains future operational work. Verification infrastructure is implemented; live delivery and physical-device acceptance remain deferred.

Live delivery is deferred. Runtime routes use the disabled delivery adapter. Before live activation, select and install an approved SMTP adapter for the reusable delivery interface, configure host, port, TLS mode, sender, SMTP username/password and a separate persistent random OTP HMAC key of at least 32 bytes through secret configuration. Require explicit enablement after configuration and migration ledger verification. Check TLS, sender authentication, real inbox/spam delivery, resend invalidation, rate limits, expiry, verification persistence across relaunch, and continuation of permitted Tier 0 workflows on a physical device. Keep SMTP and OTP values out of logs and committed files. The isolated transport is injected only into the opt-in automated integration test.

## Step 01.4 — Forgot Password request

The owner approved G-04 / DEC-052 Option C: an emailed one-time code is entered in the mobile app. The Forgot Password screen submits only a normalized email and always receives the same `202` response for known, unknown, inactive, cooldown-limited, or quota-limited addresses. A known active account receives a six-digit code through the reusable delivery interface; the code is valid for ten minutes, the prior code is replaced on resend, and delivery requests are limited to five per account per rolling hour with a 60-second cooldown. Failed delivery attempts consume quota and are logged without email or code values. Recovery codes use their own table and HMAC domain/key, separate from Email Verification. Confirmation limits are recorded for Step 01.5 but code confirmation and password mutation are not implemented here.

Live delivery remains disabled. Automated integration injects an isolated in-memory test transport only. Before live activation, configure and explicitly enable an approved SMTP adapter with host, port, TLS mode, sender, SMTP username/password, and a distinct persistent random `PASSWORD_RECOVERY_HMAC_KEY` of at least 32 bytes (base64-encoded); verify the migration ledger and target first. Test TLS, sender authentication, real inbox/spam delivery, delivery failure reporting, resend replacement, 10-minute expiry, 60-second cooldown, five delivery requests/account/hour, and physical-device accessibility/retry behavior. Keep provider credentials and HMAC keys out of logs and committed files.

Focused legacy audit: the active repository contains no legacy Laravel password-recovery routes or implementation to inspect. G-01 identifies the old platform as read-only reference, but no legacy source files were supplied in this workspace; therefore no legacy delivery, token, or expiry behavior is asserted. The current API catalogue provides API-E-004 for neutral requests and API-E-005 for completion; Step 01.4 implements only API-E-004.

## Step 01.5 — Reset Password

The app collects the recovery code and new password in two views. The server validates the code when submitting the password change. Password update, code consumption and revocation of all Participant sessions run in one transaction. Sign in again with the new password.

Live SMTP remains disabled. Before activation, complete the Step 01.4 SMTP and key checklist. On a physical device, verify inbox delivery, code entry, password visibility and confirmation, accessibility, retry after connectivity loss, invalid or expired codes, fresh Sign In, and that an existing session on another device can no longer access the account.

## Step 01.6 — Session management and logout

The focused legacy audit uses the recorded static Laravel/Sanctum findings in Step 01.2 and the Mobile Master Specification's AUD-D02. The legacy cookie logout invalidated the session, and its web restore collapsed transient failures into an unauthenticated state. No legacy runtime behavior was verified for this step. The Participant app retains Phase 00 native SecureStore and web page-memory storage, server-validated restoration, and separate retry and signed-out states.

Participant logout revokes the current device's refresh family, including a successor issued by rotation. Logout, refresh rotation, Sign In and password reset coordinate through the Participant account row. Other device families are isolated. A failed SecureStore deletion keeps protected routes closed and offers a retry. If a network failure prevents confirmation of server revocation, the app explains that local sign-out completed without server confirmation. The app has no deferred server-revocation queue.

The production session model, final lifetimes and multi-device policy, idle lock, sensitive-action re-authentication and manual sign-out-everywhere remain pending under G-03 / DEC-003 and G-05 / DEC-053. The scoped Step 01.5 reset rule still revokes all existing Participant sessions. Live email remains disabled.

Physical acceptance is pending on Android and iOS. With the configured local API (`npm.cmd start` from `services/api`) and Expo (`npm.cmd start` from `apps/mobile`), use synthetic accounts to check cold-launch restoration, expired-access rotation, offline restore and retry, online and offline sign-out, Back and direct-entry protection, suspension, and isolation between two devices. For reset-driven cross-device revocation, complete the separate SMTP and live-device acceptance checklist from Steps 01.4–01.5 when approved. Confirm accessible loading, failure and retry feedback.

## Step 01.7 — Integrated authentication verification

**Phase transition (2026-12-01, Asia/Dhaka).** The owner authorized Phase 02 Step 02.1. Phase 01 automated verification is recorded below. Live SMTP activation, phase-wide physical-device acceptance and pending production policies retain their existing status.

**Results.** API `npm.cmd test` passed 75 tests. The opt-in test was skipped in that run and passed separately against local MySQL with `RUN_LOCAL_SIGNUP_INTEGRATION=true` and `node --test test/signup.integration.test.js`, including the two-family reset assertion. Mobile `npm.cmd test` passed 9 tests. Backend syntax, Expo lint and TypeScript typecheck passed. `npm.cmd exec expo export -- --platform all --output-dir .expo/step-01-7-export` completed for Android, iOS and web.

**Automated coverage.** Real MySQL fixtures exercise Participant registration for Founder, Investor and Skilled Professional, explicit Sign In, consent and profile readback, invalid inputs, duplicates and rollback. The suite exercises Sign In throttling, Email Verification and recovery through isolated in-memory delivery, recovery cooldown and quotas, code expiry and reuse rejection, concurrent reset, old-password rejection and fresh Sign In. Reset revocation is checked against two existing session families on the same account. Refresh replay, device-scoped logout, account isolation and suspension are also covered. Mobile automated checks cover the API client, restore and refresh retry, and route guards. The four-step wizard's physical navigation and accessibility are covered by the checklist below. Step 01.1 has separately recorded owner acceptance.

**Current limitations and pending policy.** The local Sign In limiter is in-process and relies on the direct peer IP. Native sessions use SecureStore. Web preview keeps sessions in page memory and a full reload signs out. Offline logout can clear local credentials while server revocation remains unconfirmed. There is no deferred revocation queue. G-03 / DEC-003 and broader G-05 / DEC-053 remain pending for the production session model, lifetimes, multi-device policy, idle lock, sensitive-action re-authentication and manual sign-out-everywhere. The scoped password-reset revocation rule is approved. Final consent text (BC-15), phone verification (DEC-016 / OD-04) and Admin authentication decisions remain outside this acceptance.

### Consolidated physical-device acceptance checklist

Run `npm.cmd start` in `services/api` and `npm.cmd start` in `apps/mobile` with the approved local configuration. Use a device-reachable API URL and synthetic accounts. Record device/OS, build, date, result and evidence without passwords, OTPs or tokens. Exercise Android and iOS and use two devices for session isolation.

- [ ] **Sign Up.** Complete role selection, personal/account fields, role fields, and review/consents for each of the three roles. Check Back and Edit preserve fields, password is absent from review, both consents start unchecked, and missing/weak/mismatched inputs are blocked.
- [ ] **Signup recovery and profile.** Check duplicate email, offline or unavailable API and retry. Confirm successful registration requires explicit Sign In, starts at unverified Tier 0, and shows the submitted role-specific data and personal fields in the correct profile.
- [ ] **Sign In.** Check keyboard submission, password visibility, busy state, neutral credential errors, server throttling and retry after cooldown. Check suspended users cannot sign in. Use synthetic fixtures for throttle tests.
- [ ] **Restore and protected navigation.** Cold-launch with a stored session, repeat with expired access, and simulate unavailable API or connectivity loss. Confirm retry restores access after reconnect. Check launch without a session, revoked or suspended sessions, protected direct entry, and Back after logout.
- [ ] **Logout and isolation.** Sign in on two devices, sign out on one and confirm the other still works. Test offline logout feedback, relaunch after logout, and switching to a different account without stale profile data.
- [ ] **Accessibility.** Check screen reader labels and focus, enlarged text, small-screen keyboard behavior, loading, validation, errors and retry across all authentication screens.
- [ ] **Email flows while disabled.** Check Email Verification and Forgot Password show an actionable unavailable state, leave verification unchanged, and do not block existing permitted workflows. Check recovery email validation and return navigation.
- [ ] **Email Verification after SMTP activation.** Confirm delivery and resend in a test inbox, replacement of the previous code, expiry, wrong-code and rate-limit handling, successful verification across relaunch, and continued Tier 0 access.
- [ ] **Forgot/Reset Password after SMTP activation.** Check neutral request feedback, resend and cooldown, invalid/expired/used code handling, new-password visibility and confirmation, and offline retry. Confirm the old password fails, the new password works, both existing devices lose access, and the profile and unrelated accounts are preserved.

### Deferred SMTP activation and acceptance

Live email remains disabled. Steps 01.3 and 01.4 record adapter approval, TLS and sender configuration, separate persistent secret keys, ledger checks and explicit enablement. After activation is approved, verify real inbox and spam delivery, sender authentication and delivery failure handling before running the live-device checklist items. Automated isolated-transport results establish infrastructure behavior. Phase-wide physical acceptance and owner sign-off remain open.

## 1. Agent Role

Act as senior product/mobile, backend, database, UX and QA engineer. Alvi leads Participant delivery; coordinate Faiza-owned surfaces wherever this phase consumes them.

## 2. Authoritative Sources

Apply [Master Development Prompt](../MASTER_DEVELOPMENT_PROMPT.md). Read [DECISIONS 2_REV6.md](../DECISIONS%202_REV6.md), [Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md](../Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md), [Backend_Functional_Specification.md](../Backend_Functional_Specification.md), [API_Contract.md](../API_Contract.md), [Database_Design.md](../Database_Design.md), [Testing_Specification.md](../Testing_Specification.md). The IDs below point to source contracts, including provisional entries.

## 3. Phase Objective

Let participants create and recover an account with clear session and account-state feedback.

## 4. Current Project State and Prerequisites

PARTIALLY IMPLEMENTED. Registration, login, versioned demo consent, secure session restore/rotation and logout paths exist. Verification and reset require separate evidence and decisions.

Dependency context: [Phase 00](PHASE_00_FOUNDATION.md) Earlier phases supply interfaces; bring integration gaps to the owner without quietly expanding scope.

## 5. Existing Implementation Inspection

Compare the screens below with Expo routes, services, Express route mounts, repository queries, SQL and tests. For each approved journey identify existing, partial, missing, defective and unverified pieces. Reuse working contracts or record a compatibility-safe change. Registration, login, versioned demo consent, secure session restore/rotation and logout paths exist. Verification and reset require separate evidence and decisions.

## 6. Targeted Legacy Audit

Use the current specifications first. If the following workflow has a missing field or transition, record the exact question and inspect only its historical documents/code if available: Role → email/password and sourced minimum role data or approved onboarding → consent → Tier 0 → approved verification flow. Test duplicate registration, generic login/reset responses, offline refresh, logout and deep-link expiry. Treat findings as historical evidence and record inaccessible sources or contradictions.

## 7. Detailed Feature Scope

FEAT-001–FEAT-003.

Role → email/password and sourced minimum role data or approved onboarding → consent → Tier 0 → approved verification flow. Test duplicate registration, generic login/reset responses, offline refresh, logout and deep-link expiry.

Use the source requirement index below to cover sourced details and to separate approval-dependent variants.

## 8. Explicitly Out of Scope

Role editing is Phase 02; Admin login and provisioning belong to Faiza. SSO and biometrics are conditional.

## 9. User Stories

A new participant selects a role and accepts exact legal versions; a returning participant signs in without reselecting a role; a locked-out user requests recovery safely.

## 10. Functional Requirements

Support welcome, sign in, stepped sign-up, terms/disclaimer viewer, verification/resend, forgot/reset password, suspended/session recovery states..

Mobile requirement families or explicit IDs: AUTH ROL-002. Backend families: BE-AUTH. For each sourced requirement capture actor, precondition, expected transition and negative case. A conditional row stays pending until its decision is recorded.

## 11. Required Fields and Data Requirements

Reuse accounts, account_roles, legal versions, consent and sessions. Approved verify/reset paths use purpose-scoped one-time credentials; never expose hashes. Test replay, revocation and suspension.

## 12. User Workflows

Role → email/password and sourced minimum role data or approved onboarding → consent → Tier 0 → approved verification flow. Test duplicate registration, generic login/reset responses, offline refresh, logout and deep-link expiry.

## 13. Business Rules

Reject reused/superseded credentials and prevent account enumeration; clear cache on principal change.

## 14. Screen Inventory

Welcome, sign in, stepped sign-up, terms/disclaimer viewer, verification/resend, forgot/reset password, suspended/session recovery states.

## 15. Detailed UI/UX Requirements

Show role descriptions, password guidance, unchecked consent and inline accessible errors. Preserve safe entries on recoverable errors; clear password and token state at appropriate boundaries.

## 16. Components and Interactions

Reuse common controls where they fit. For welcome, sign in, stepped sign-up, terms/disclaimer viewer, verification/resend, forgot/reset password, suspended/session recovery states., define visible primary/secondary actions, disabled and busy states, confirmation for consequential writes, focus return after dialogs and preservation of drafts where safe. Every rendered action must have an approved functional path.

## 17. Database Entities, Relationships and Migrations

Catalogue references: DB-E001–DB-E002, DB-E004–DB-E008

Reuse accounts, account_roles, legal versions, consent and sessions. Approved verify/reset paths use purpose-scoped one-time credentials; never expose hashes. Test replay, revocation and suspension. Review FK cardinality, nullability, uniqueness, referential actions, indexes for access predicates, rollback/recovery readiness and immutable applied checksums.

## 18. Backend Architecture

Implement behavior in the relevant service and repository behind existing Express routing and error handling. Keep authorization and validation near the operation. Reject reused/superseded credentials and prevent account enumeration; clear cache on principal change. Use transactions for consistency across related writes and test partial failure.

## 19. API Requirements

Catalogue: API-E-001–API-E-008, API-E-011

Map each screen action to an existing route or an approved contract. Compare role context, request/response projection, error/status, pagination and concurrency with the catalogue and existing runtime. Treat Admin entries as Faiza-owned integration contracts. Missing endpoint/data definitions are gaps, not permission to invent a contract.

## 20. Authentication and Authorization

Use current authenticated principal, account state and applicable active role. Reject reused/superseded credentials and prevent account enumeration; clear cache on principal change. Verify caller identity from the session, and cover allowed and denied paths with distinct principals.

## 21. Routing and State Management

Use Expo Router; protect routes during session hydration and on direct entry. Keep domain data outside route files, isolate cache and mutations by principal and role, and invalidate dependent views after successful writes. Restore back-navigation context without displaying stale or unauthorized data.

## 22. Validation and Error Handling

Validate sourced field constraints and action eligibility in the service. Show field-level guidance for validation, safe recovery for network failures and an explicit refresh/review path for stale data. Prevent duplicate submission without relying on the client for correctness. Reject reused/superseded credentials and prevent account enumeration; clear cache on principal change.

## 23. Security and Privacy

Reject reused/superseded credentials and prevent account enumeration; clear cache on principal change. Minimize response fields and logs; keep protected identifiers, file locations and credentials out of diagnostics and notifications. Apply approved audit rules and test access after revocation.

## 24. Loading, Empty, Error and Success States

For welcome, sign in, stepped sign-up, terms/disclaimer viewer, verification/resend, forgot/reset password, suspended/session recovery states., show loading without implying empty data; explain meaningful empty/locked states; preserve safe entries on retryable errors; confirm success only after server acknowledgment and refresh dependent views.

## 25. Accessibility and Mobile Behavior

Test screen-reader labels, logical focus order, enlarged text, contrast, touch targets, visible keyboard actions and safe-area layout. Verify that changing system settings or network connectivity does not trap the user mid-flow.

## 26. Integration Requirements

Demonstrate Role → email/password and sourced minimum role data or approved onboarding → consent → Tier 0 → approved verification flow. Test duplicate registration, generic login/reset responses, offline refresh, logout and deep-link expiry. Record actual mobile/API/database round-trip evidence where the phase writes data and test the downstream authorized projection.

## 27. Testing Requirements

Trace TS-TC-001..012. Run happy path, invalid input, forbidden/account isolation and retry/concurrency checks relevant to this phase. Use synthetic fixtures; identify mock, real database and physical device evidence separately.

## 28. Build Verification

Run relevant backend unit/API tests, syntax, mobile lint/typecheck and build verification with the approved target. Compare fresh and existing database paths if migrations change. Report actual commands, outputs and blockers.

## 29. Physical Mobile Testing Checklist

Register each role with synthetic data, review consent versions, sign in, reopen, expire a session, retry offline, log out; exercise approved recovery links.

## 30. Acceptance Criteria

Server and device agree on session state and consent version; approved recovery paths complete safely. Repeat the negative path and document the expected refusal or recovery. Record acceptance by requirement and screen.

## 31. Definition of Done

All approved journeys work end to end with the specified UI states, durable data where applicable, authorization, automated checks, device evidence and explicit owner acceptance. Record residual conditional scope and its gate.

## 32. Dependencies and Pending Decisions

G-03, G-05, OD-04, OD-08, DEC-016, DEC-026, BC-15. G-04 / DEC-052 was approved as Option C on 2026-11-30; live delivery remains gated. Re-read the Decision Register when the phase is assigned. Do not widen scope or enable a dependent branch while its required decision remains pending.

## 33. Git and Documentation

Follow the scoped branch, stage only intended phase files after review and preserve prior work. Update the roadmap/evidence after acceptance. Obtain applicable Git authorization; follow the shared migration governance.

## 34. Final Implementation Report

Report scope and requirement IDs, screens/routes/schema, affected files, migrations and ledger evidence, exact commands, test/build/device outcomes, known limitations, next approval and Git state.

## 35. Owner Approval Gate

Owner reviews this phase on a physical mobile device against the checklist and acceptance criteria. Resolve blocking issues within the phase, record explicit owner acceptance and wait for the next assignment.

## Mobile requirement index

- `ROL-002`
- `AUTH-001`
- `AUTH-002`
- `AUTH-003`
- `AUTH-004`
- `AUTH-005`
- `AUTH-006`
- `AUTH-007`
- `AUTH-008`
- `AUTH-009`
- `AUTH-010`
- `AUTH-011`
- `AUTH-012`
- `AUTH-012-D`
- `AUTH-013`
- `AUTH-014`
- `AUTH-016`
- `AUTH-017`
- `AUTH-018`
- `AUTH-019`
- `AUTH-020`
