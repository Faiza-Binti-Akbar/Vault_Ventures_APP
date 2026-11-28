# DB-E003 Admin account schema draft

This reference is outside the migration runner's directory. The physical schema, email collation and provisioning workflow require approval before this draft can become a versioned migration. The draft follows Database Design §4.2 and §18.5.

```sql
CREATE TABLE admin_accounts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(120) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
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

The draft leaves the email collation implicit pending an explicit decision. Controlled provisioning must enforce the two fixed identities and the first-account exception for a null provisioning actor. The draft contains no account data.

## MFA and recovery persistence

- TOTP storage needs an approved ciphertext representation, encryption algorithm, key custody/provider, factor placement and replay-state constraints. Replay consumption must be atomic and tied to the factor used for verification so replacement cannot accept a code verified against the old factor.
- Recovery storage needs an approved entity and constraints for ten hashes per active set. Regeneration must invalidate the previous set in the same transaction. Consumption must atomically claim an active code and record required TOTP re-enrollment. A losing concurrent claim must not log successful consumption.
- Both write paths need the approved audit integration. Session and audit schema changes require joint review.
