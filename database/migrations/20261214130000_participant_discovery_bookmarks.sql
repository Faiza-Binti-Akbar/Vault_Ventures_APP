CREATE TABLE participant_discoverability_consent_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  account_id BIGINT UNSIGNED NOT NULL,
  account_role_id BIGINT UNSIGNED NOT NULL,
  role_code VARCHAR(20) NOT NULL,
  purpose_code VARCHAR(32) NOT NULL,
  disclosure_version VARCHAR(48) NOT NULL,
  event_type VARCHAR(12) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_discoverability_latest (account_role_id, purpose_code, id),
  KEY ix_discoverability_account (account_id, role_code, purpose_code, id),
  CONSTRAINT fk_discoverability_consent_account FOREIGN KEY (account_id) REFERENCES accounts (id),
  CONSTRAINT fk_discoverability_consent_role FOREIGN KEY (account_role_id) REFERENCES account_roles (id),
  CHECK (role_code IN ('investor','professional')),
  CHECK (purpose_code IN ('general_discovery','match_candidate')),
  CHECK ((purpose_code='general_discovery' AND disclosure_version='participant-discovery-v1')
      OR (purpose_code='match_candidate' AND disclosure_version='participant-match-candidate-v1')),
  CHECK (event_type IN ('grant','revoke'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE participant_bookmarks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  owner_account_id BIGINT UNSIGNED NOT NULL,
  owner_account_role_id BIGINT UNSIGNED NOT NULL,
  owner_role_code VARCHAR(20) NOT NULL,
  target_type VARCHAR(24) NOT NULL,
  target_business_id BIGINT UNSIGNED NULL,
  target_account_role_id BIGINT UNSIGNED NULL,
  founder_business_id BIGINT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_bookmark_business (owner_account_role_id, target_business_id),
  UNIQUE KEY uq_bookmark_counterparty (owner_account_role_id, founder_business_id, target_account_role_id),
  KEY ix_bookmark_owner_page (owner_account_role_id, owner_role_code, founder_business_id, created_at, id),
  CONSTRAINT fk_bookmark_owner_account FOREIGN KEY (owner_account_id) REFERENCES accounts (id),
  CONSTRAINT fk_bookmark_owner_role FOREIGN KEY (owner_account_role_id) REFERENCES account_roles (id),
  CONSTRAINT fk_bookmark_target_business FOREIGN KEY (target_business_id) REFERENCES businesses (id),
  CONSTRAINT fk_bookmark_target_role FOREIGN KEY (target_account_role_id) REFERENCES account_roles (id),
  CONSTRAINT fk_bookmark_founder_business FOREIGN KEY (founder_business_id) REFERENCES businesses (id),
  CHECK (owner_role_code IN ('founder','investor','professional')),
  CHECK (target_type IN ('business','investor','professional')),
  CHECK (
    (owner_role_code IN ('investor','professional') AND target_type='business'
      AND target_business_id IS NOT NULL AND target_account_role_id IS NULL AND founder_business_id IS NULL)
    OR
    (owner_role_code='founder' AND target_type IN ('investor','professional')
      AND target_business_id IS NULL AND target_account_role_id IS NOT NULL AND founder_business_id IS NOT NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER immutable_discoverability_consent_update
BEFORE UPDATE ON participant_discoverability_consent_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Discoverability consent events are append-only';
CREATE TRIGGER immutable_discoverability_consent_delete
BEFORE DELETE ON participant_discoverability_consent_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Discoverability consent events are append-only';
