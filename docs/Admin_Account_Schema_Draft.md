# DB-E003 Admin account schema draft

This reference is outside the migration runner's directory. Canonical DB-E003 and Argon2id password hashing are approved for scoped implementation. Email collation, deployment password policy and the provisioning workflow require review before this draft can become a versioned migration. The draft follows Database Design §4.2 and §18.5.

```sql
CREATE TABLE admin_accounts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(120) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  totp_reenrollment_required BOOLEAN NOT NULL DEFAULT FALSE,
  provisioned_at DATETIME(3) NOT NULL,
  provisioned_by_admin_id BIGINT UNSIGNED NULL,
  last_login_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT uq_admin_accounts_public_id UNIQUE (public_id),
  CONSTRAINT uq_admin_accounts_email UNIQUE (email),
  CONSTRAINT fk_admin_accounts_provisioned_by
    FOREIGN KEY (provisioned_by_admin_id) REFERENCES admin_accounts (id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4;
```

The draft leaves the email collation implicit pending an explicit decision. Controlled provisioning must enforce the two fixed identities and the first-account exception for a null provisioning actor. Provisioning and emergency recovery each require distinct human approval from Alvi and Faiza. The draft contains no account data.

## MFA and recovery persistence

- The [Admin persistence SQL draft](Admin_Persistence_SQL_Draft.md) holds the TOTP and recovery table definitions used by the Admin-only repository code. TOTP uses AES-256-GCM and factor-bound atomic replay protection.
- Recovery regeneration invalidates the prior set and stores exactly ten distinct hashes on one connection. A successful claim forces re-enrollment, invalidates the factor, revokes current sessions through the injected port and records audit in the same transaction.
- Both write paths need the approved audit integration. Session and audit schema changes require joint review.
