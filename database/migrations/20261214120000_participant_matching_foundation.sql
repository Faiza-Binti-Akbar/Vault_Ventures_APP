CREATE TABLE business_submission_matching_inputs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  business_id BIGINT UNSIGNED NOT NULL,
  submission_id BIGINT UNSIGNED NOT NULL,
  content_revision INT UNSIGNED NOT NULL,
  projection_version VARCHAR(48) NOT NULL,
  snapshot_json JSON NOT NULL,
  snapshot_sha256 CHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_matching_input_submission (business_id, submission_id),
  CONSTRAINT fk_matching_input_submission FOREIGN KEY (business_id, submission_id)
    REFERENCES business_submissions (business_id, id),
  CHECK (projection_version = 'participant-match-input-v1')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE business_matching_projections (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  business_id BIGINT UNSIGNED NOT NULL,
  submission_id BIGINT UNSIGNED NOT NULL,
  content_revision INT UNSIGNED NOT NULL,
  lifecycle_revision INT UNSIGNED NOT NULL,
  published_event_public_id CHAR(36) NOT NULL,
  projection_version VARCHAR(48) NOT NULL,
  snapshot_json JSON NOT NULL,
  snapshot_sha256 CHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_matching_projection_publication (business_id, submission_id, lifecycle_revision),
  KEY ix_matching_projection_feed (projection_version, id, business_id),
  CONSTRAINT fk_matching_projection_input FOREIGN KEY (business_id, submission_id)
    REFERENCES business_submission_matching_inputs (business_id, submission_id),
  CHECK (projection_version = 'participant-match-input-v1')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE participant_matching_consent_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  account_id BIGINT UNSIGNED NOT NULL,
  account_role_id BIGINT UNSIGNED NOT NULL,
  role_code VARCHAR(20) NOT NULL,
  purpose_code VARCHAR(40) NOT NULL,
  business_id BIGINT UNSIGNED NULL,
  submission_id BIGINT UNSIGNED NULL,
  content_revision INT UNSIGNED NULL,
  lifecycle_revision INT UNSIGNED NULL,
  disclosure_version VARCHAR(48) NOT NULL,
  event_type VARCHAR(12) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_matching_consent_profile (account_id, role_code, purpose_code, id),
  KEY ix_matching_consent_business (business_id, purpose_code, submission_id, lifecycle_revision, id),
  CONSTRAINT fk_matching_consent_account FOREIGN KEY (account_id) REFERENCES accounts (id),
  CONSTRAINT fk_matching_consent_role FOREIGN KEY (account_role_id) REFERENCES account_roles (id),
  CONSTRAINT fk_matching_consent_business FOREIGN KEY (business_id) REFERENCES businesses (id),
  CONSTRAINT fk_matching_consent_submission FOREIGN KEY (business_id, submission_id)
    REFERENCES business_submissions (business_id, id),
  CHECK (role_code IN ('founder','investor','professional')),
  CHECK (purpose_code IN ('business_investor','business_professional','profile_investor','profile_professional')),
  CHECK (event_type IN ('grant','revoke')),
  CHECK (disclosure_version = 'matching-disclosure-v1'),
  CHECK (
    (purpose_code IN ('business_investor','business_professional') AND role_code = 'founder'
      AND business_id IS NOT NULL AND submission_id IS NOT NULL AND content_revision IS NOT NULL AND lifecycle_revision IS NOT NULL)
    OR
    (purpose_code = 'profile_investor' AND role_code = 'investor'
      AND business_id IS NULL AND submission_id IS NULL AND content_revision IS NULL AND lifecycle_revision IS NULL)
    OR
    (purpose_code = 'profile_professional' AND role_code = 'professional'
      AND business_id IS NULL AND submission_id IS NULL AND content_revision IS NULL AND lifecycle_revision IS NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER immutable_business_matching_input_update
BEFORE UPDATE ON business_submission_matching_inputs FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Matching inputs are immutable';
CREATE TRIGGER immutable_business_matching_input_delete
BEFORE DELETE ON business_submission_matching_inputs FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Matching inputs are immutable';
CREATE TRIGGER immutable_business_matching_projection_update
BEFORE UPDATE ON business_matching_projections FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Matching projections are immutable';
CREATE TRIGGER immutable_business_matching_projection_delete
BEFORE DELETE ON business_matching_projections FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Matching projections are immutable';
CREATE TRIGGER immutable_matching_consent_update
BEFORE UPDATE ON participant_matching_consent_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Matching consent events are append-only';
CREATE TRIGGER immutable_matching_consent_delete
BEFORE DELETE ON participant_matching_consent_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Matching consent events are append-only';
