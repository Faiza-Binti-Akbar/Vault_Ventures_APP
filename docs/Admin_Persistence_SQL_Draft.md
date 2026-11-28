# Admin persistence SQL draft

**Review only.** These SQL fragments describe candidates for owner and joint review. This Markdown file is outside the migration runner's directory. It grants no authority to apply DDL, provision accounts, read live data or enable Admin routes. The separate DB-E003 identity draft is in [Admin Account Schema Draft](Admin_Account_Schema_Draft.md).

## Admin identity, TOTP factors and recovery codes

DB-E003 is the canonical identity entity. Its re-enrollment flag lives in the separate [identity draft](Admin_Account_Schema_Draft.md). A factor has an opaque identifier that changes on replacement. Store AES-256-GCM ciphertext, nonce, tag and key version. Authenticate the public Admin ID, factor ID and version as associated data. The injected key provider resolves old versions for decryption and a current version for encryption. Key custody and rotation operations still require approval. Never store the managed key or cleartext in SQL or logs.

```sql
CREATE TABLE admin_totp_factors (
  admin_account_id BIGINT UNSIGNED NOT NULL,
  factor_id BINARY(16) NOT NULL,
  secret_ciphertext VARBINARY(512) NOT NULL,
  nonce BINARY(12) NOT NULL,
  authentication_tag BINARY(16) NOT NULL,
  key_version VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  last_accepted_step BIGINT UNSIGNED NULL,
  enrolled_at DATETIME(3) NOT NULL,
  PRIMARY KEY (admin_account_id),
  CONSTRAINT uq_admin_totp_factor UNIQUE (factor_id),
  CONSTRAINT fk_admin_totp_admin FOREIGN KEY (admin_account_id)
    REFERENCES admin_accounts (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE admin_recovery_codes (
  admin_account_id BIGINT UNSIGNED NOT NULL,
  generation_id BINARY(16) NOT NULL,
  slot TINYINT UNSIGNED NOT NULL,
  code_hash VARCHAR(255) COLLATE utf8mb4_bin NOT NULL,
  issued_at DATETIME(3) NOT NULL,
  consumed_at DATETIME(3) NULL,
  revoked_at DATETIME(3) NULL,
  PRIMARY KEY (admin_account_id, generation_id, slot),
  KEY ix_admin_recovery_active (admin_account_id, revoked_at, consumed_at),
  CONSTRAINT ck_admin_recovery_slot CHECK (slot BETWEEN 1 AND 10),
  CONSTRAINT fk_admin_recovery_admin FOREIGN KEY (admin_account_id)
    REFERENCES admin_accounts (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4;
```

After TOTP verification, conditionally advance the recorded step only if the verified factor ID still matches and the prior step is absent or lower. Exactly one affected row is required. Factor replacement and clearing the re-enrollment flag run together. Any staged password-to-MFA or enrollment proof must have a short TTL, hashed opaque identifier, purpose binding and single-use claim. Select its runtime storage and contract during the same review.

For recovery regeneration, lock the Admin account row, revoke the existing set, insert exactly ten distinct slot records and write audit before committing. Consume a single unused and unrevoked row by its account, generation and slot under the same lock. Mark re-enrollment required, invalidate the old factor, revoke existing Admin sessions and append audit in the same transaction. Recovery counts and writes use the current authorized set. Retention and key rotation are separate decisions.

## Shared opaque sessions

Extend canonical DB-E005 after M03. Keep Participant refresh rotation semantics and its existing unique hash index. The candidate uses the existing expiry as the Admin absolute deadline and adds an Admin last-seen timestamp so the idle deadline can be calculated and capped at absolute expiry.

```sql
ALTER TABLE auth_sessions
  MODIFY COLUMN account_id BIGINT UNSIGNED NULL,
  MODIFY COLUMN family_id CHAR(36) NULL,
  MODIFY COLUMN refresh_token_hash CHAR(64) NULL,
  ADD COLUMN admin_account_id BIGINT UNSIGNED NULL,
  ADD COLUMN admin_credential_hash BINARY(32) NULL,
  ADD COLUMN admin_last_seen_at DATETIME(3) NULL,
  ADD CONSTRAINT fk_auth_sessions_admin
    FOREIGN KEY (admin_account_id) REFERENCES admin_accounts (id) ON DELETE RESTRICT,
  ADD UNIQUE KEY uq_auth_sessions_admin_credential (admin_credential_hash),
  ADD KEY ix_auth_sessions_admin_active (admin_account_id, revoked_at, expires_at),
  ADD CONSTRAINT ck_auth_sessions_principal CHECK (
    (account_id IS NOT NULL AND family_id IS NOT NULL AND refresh_token_hash IS NOT NULL
      AND admin_account_id IS NULL AND admin_credential_hash IS NULL AND admin_last_seen_at IS NULL)
    OR
    (account_id IS NULL AND family_id IS NULL AND refresh_token_hash IS NULL
      AND admin_account_id IS NOT NULL AND admin_credential_hash IS NOT NULL
      AND admin_last_seen_at IS NOT NULL AND consumed_at IS NULL AND replaced_by_id IS NULL)
  );
```

Review the full M03 constraints and every Participant lookup before adopting the fragment. Participant refresh replacement must only reference Participant rows. Verify the installed engine's ALTER, CHECK and index behavior against an isolated copy. Admin lookups must constrain the Admin principal and only store a hash of the opaque cookie value. Touch updates require an active account, unrevoked session and a timestamp before both deadlines. Logout, recovery and administrative revocation use the same transaction and never reactivate a revoked session.

## Tier 1 verification and audit

DB-E018 and DB-E020 are the canonical state and history entities. DB-E017 and DB-E019 remain dependencies for real protected evidence and require an approved access/storage design. This fragment covers the Tier 1 queue and transition metadata.

```sql
CREATE TABLE verification_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  requested_tier TINYINT UNSIGNED NOT NULL DEFAULT 1,
  status VARCHAR(40) NOT NULL DEFAULT 'pending',
  applicant_notes TEXT NULL,
  submitted_at DATETIME(3) NOT NULL,
  decided_at DATETIME(3) NULL,
  decided_by_admin_id BIGINT UNSIGNED NULL,
  decision_reason TEXT NULL,
  row_version INT UNSIGNED NOT NULL DEFAULT 0,
  open_key VARCHAR(80) GENERATED ALWAYS AS (
    CASE WHEN status IN ('pending', 'more_information_requested')
         THEN CONCAT(account_id, ':', requested_tier) ELSE NULL END
  ) STORED,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_verification_request_public_id (public_id),
  UNIQUE KEY uq_verification_request_open_key (open_key),
  KEY ix_verification_queue (status, requested_tier, submitted_at, public_id),
  KEY ix_verification_decisions (requested_tier, status, decided_at),
  CONSTRAINT fk_verification_request_account
    FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE RESTRICT,
  CONSTRAINT fk_verification_request_admin
    FOREIGN KEY (decided_by_admin_id) REFERENCES admin_accounts (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE verification_request_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id BIGINT UNSIGNED NOT NULL,
  from_status VARCHAR(40) NULL,
  to_status VARCHAR(40) NOT NULL,
  actor_account_id BIGINT UNSIGNED NULL,
  actor_admin_id BIGINT UNSIGNED NULL,
  reason TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_verification_event_request (request_id, id),
  CONSTRAINT fk_verification_event_request FOREIGN KEY (request_id)
    REFERENCES verification_requests (id) ON DELETE RESTRICT,
  CONSTRAINT fk_verification_event_account FOREIGN KEY (actor_account_id)
    REFERENCES accounts (id) ON DELETE RESTRICT,
  CONSTRAINT fk_verification_event_admin FOREIGN KEY (actor_admin_id)
    REFERENCES admin_accounts (id) ON DELETE RESTRICT,
  CONSTRAINT ck_verification_event_actor CHECK (
    (actor_account_id IS NOT NULL AND actor_admin_id IS NULL)
    OR (actor_account_id IS NULL AND actor_admin_id IS NOT NULL)
  )
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE audit_log_entries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_type VARCHAR(20) NOT NULL,
  actor_ref BIGINT UNSIGNED NULL,
  actor_active_role VARCHAR(20) NULL,
  action_code VARCHAR(60) NOT NULL,
  target_type VARCHAR(40) NOT NULL,
  target_ref BIGINT UNSIGNED NULL,
  result VARCHAR(20) NOT NULL,
  reason TEXT NULL,
  change_summary JSON NULL,
  request_ref VARCHAR(64) NULL,
  occurred_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_audit_time (occurred_at, id),
  KEY ix_audit_action_time (action_code, occurred_at, id),
  KEY ix_audit_target_time (target_type, target_ref, occurred_at, id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4;
```

Before implementation, review generated-column and CHECK support, verification statuses and reason constraints, and public audit reference mapping. Retain the canonical audit entity without polymorphic foreign keys. Write an allowlisted payload and enforce INSERT/SELECT grants. A separately authorized redacted projection drives both the viewer and latest five entries. Retention, purge authority and access auditing remain pending.

Lock the account and request in an agreed global order, revalidate suspension and expected version, write the verification transition, optional tier change and required audit entries on one connection, then commit. The waiting count and oldest pending time use the same predicate as the queue. Approval and rejection counts use decided-at UTC ranges. Pending applicant resubmission integration and protected evidence remain gated.

## Shared suspension and Business moderation

The proposed account version is independent of verification request versioning. The existing status and suspension timestamp remain the account state. The Business publication lifecycle stays separate from listing visibility.

```sql
ALTER TABLE accounts
  ADD COLUMN admin_status_version INT UNSIGNED NOT NULL DEFAULT 0;

ALTER TABLE businesses
  ADD COLUMN listing_row_version INT UNSIGNED NOT NULL DEFAULT 0;

CREATE TABLE business_moderation_actions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  business_id BIGINT UNSIGNED NOT NULL,
  admin_account_id BIGINT UNSIGNED NOT NULL,
  action_code VARCHAR(30) NOT NULL,
  reason TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_business_moderation_history (business_id, id),
  CONSTRAINT fk_business_moderation_business FOREIGN KEY (business_id)
    REFERENCES businesses (id) ON DELETE RESTRICT,
  CONSTRAINT fk_business_moderation_admin FOREIGN KEY (admin_account_id)
    REFERENCES admin_accounts (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4;
```

Joint review must confirm the DB-E021 listing suspension field exists in the versioned Business foundation before applying an extension. Use canonical DB-E026 action history, Stage 1 projection only, and the approved post-publication action codes. Verify the expected version under lock, record the reason, update listing visibility where applicable and append audit atomically. Determine effects on listing discovery, interests and Deals together. For participant suspension, revoke active Participant sessions with the status update and audit. Restoration leaves those sessions revoked.

## Rate limits and runtime authorization

Database Design ?18.5 places rate-limit state outside MySQL. Recommend a shared atomic TTL store with account and trusted-client-IP windows, atomic admission and failure accounting, bounded progressive delay, expiry cleanup and fail-closed behavior when the store is unavailable. The production store, trusted proxy rules, delay schedule and concurrency protocol require approval.

Keep MySQL composition unmounted until the owner authorizes the environment, DB grants, schema application and production auth contracts. Require an exact review of the applied migration ledger, file checksums, constraints, authorized fixtures and rollback contingencies before enabling persistence. Provisioning and emergency recovery retain separate dual-approval requirements.
