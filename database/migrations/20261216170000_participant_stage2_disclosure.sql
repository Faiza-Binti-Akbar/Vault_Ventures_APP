ALTER TABLE participant_connections
  ADD UNIQUE KEY uq_connection_disclosure_identity
    (id, business_id, founder_account_role_id, counterparty_account_role_id, counterparty_role_code);
ALTER TABLE business_status_events
  ADD UNIQUE KEY uq_business_status_event_provenance (business_id, public_id);

CREATE TABLE business_submission_disclosure_projections (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  business_id BIGINT UNSIGNED NOT NULL,
  submission_id BIGINT UNSIGNED NOT NULL,
  content_revision INT UNSIGNED NOT NULL,
  projection_version VARCHAR(48) NOT NULL,
  common_json JSON NOT NULL,
  common_sha256 CHAR(64) NOT NULL,
  investor_json JSON NOT NULL,
  investor_sha256 CHAR(64) NOT NULL,
  professional_json JSON NOT NULL,
  professional_sha256 CHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  UNIQUE KEY uq_disclosure_projection_submission (business_id, submission_id),
  UNIQUE KEY uq_disclosure_projection_source (business_id, submission_id, projection_version),
  UNIQUE KEY uq_disclosure_projection_identity (business_id, submission_id, content_revision, projection_version),
  KEY ix_disclosure_projection_current (business_id, content_revision, submission_id),
  CONSTRAINT fk_disclosure_projection_submission FOREIGN KEY (business_id, submission_id)
    REFERENCES business_submissions (business_id, id) ON DELETE RESTRICT,
  CHECK (projection_version = 'business-stage2-v1')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE participant_disclosure_authorizations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  business_id BIGINT UNSIGNED NOT NULL,
  connection_id BIGINT UNSIGNED NOT NULL,
  founder_account_role_id BIGINT UNSIGNED NOT NULL,
  viewer_account_role_id BIGINT UNSIGNED NOT NULL,
  viewer_role_code VARCHAR(20) NOT NULL,
  current_state VARCHAR(24) NOT NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  granted_submission_id BIGINT UNSIGNED NULL,
  granted_projection_version VARCHAR(48) NULL,
  granted_projection_sha256 CHAR(64) NULL,
  granted_lifecycle_revision INT UNSIGNED NULL,
  granted_publication_event_public_id CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  UNIQUE KEY uq_disclosure_connection (connection_id),
  UNIQUE KEY uq_disclosure_business_viewer_role (business_id, viewer_account_role_id),
  KEY ix_disclosure_founder_inbox (founder_account_role_id, business_id, current_state, id),
  KEY ix_disclosure_current_grant (business_id, viewer_account_role_id, current_state, revision),
  CONSTRAINT fk_disclosure_connection_identity FOREIGN KEY
    (connection_id, business_id, founder_account_role_id, viewer_account_role_id, viewer_role_code)
    REFERENCES participant_connections
    (id, business_id, founder_account_role_id, counterparty_account_role_id, counterparty_role_code) ON DELETE RESTRICT,
  CONSTRAINT fk_disclosure_viewer_role FOREIGN KEY (viewer_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_disclosure_granted_projection FOREIGN KEY
    (business_id, granted_submission_id, granted_projection_version)
    REFERENCES business_submission_disclosure_projections (business_id, submission_id, projection_version) ON DELETE RESTRICT,
  CONSTRAINT fk_disclosure_granted_publication FOREIGN KEY (business_id, granted_publication_event_public_id)
    REFERENCES business_status_events (business_id, public_id) ON DELETE RESTRICT,
  CHECK (viewer_role_code IN ('investor','professional')),
  CHECK (current_state IN ('pending','granted','declined','revoked','connection_closed')),
  CHECK (revision >= 1),
  CHECK (current_state <> 'granted' OR (granted_submission_id IS NOT NULL
      AND granted_projection_version = 'business-stage2-v1' AND granted_projection_sha256 IS NOT NULL
      AND granted_lifecycle_revision IS NOT NULL AND granted_publication_event_public_id IS NOT NULL)),
  CHECK ((granted_submission_id IS NULL AND granted_projection_version IS NULL AND granted_projection_sha256 IS NULL
          AND granted_lifecycle_revision IS NULL AND granted_publication_event_public_id IS NULL)
      OR (granted_submission_id IS NOT NULL AND granted_projection_version = 'business-stage2-v1'
          AND granted_projection_sha256 IS NOT NULL AND granted_lifecycle_revision IS NOT NULL
          AND granted_publication_event_public_id IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE participant_disclosure_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  authorization_id BIGINT UNSIGNED NOT NULL,
  connection_id BIGINT UNSIGNED NOT NULL,
  business_id BIGINT UNSIGNED NOT NULL,
  actor_account_role_id BIGINT UNSIGNED NOT NULL,
  event_type VARCHAR(32) NOT NULL,
  from_state VARCHAR(24) NULL,
  to_state VARCHAR(24) NOT NULL,
  revision INT UNSIGNED NOT NULL,
  source_submission_id BIGINT UNSIGNED NULL,
  projection_version VARCHAR(48) NULL,
  projection_sha256 CHAR(64) NULL,
  source_lifecycle_revision INT UNSIGNED NULL,
  source_publication_event_public_id CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  UNIQUE KEY uq_disclosure_event_revision (authorization_id, revision),
  KEY ix_disclosure_event_history (authorization_id, id),
  KEY ix_disclosure_event_founder (business_id, actor_account_role_id, id),
  CONSTRAINT fk_disclosure_event_authorization FOREIGN KEY (authorization_id) REFERENCES participant_disclosure_authorizations(id) ON DELETE RESTRICT,
  CONSTRAINT fk_disclosure_event_connection FOREIGN KEY (connection_id) REFERENCES participant_connections(id) ON DELETE RESTRICT,
  CONSTRAINT fk_disclosure_event_business FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT,
  CONSTRAINT fk_disclosure_event_actor FOREIGN KEY (actor_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_disclosure_event_projection FOREIGN KEY (business_id, source_submission_id, projection_version)
    REFERENCES business_submission_disclosure_projections (business_id, submission_id, projection_version) ON DELETE RESTRICT,
  CONSTRAINT fk_disclosure_event_publication FOREIGN KEY (business_id, source_publication_event_public_id)
    REFERENCES business_status_events (business_id, public_id) ON DELETE RESTRICT,
  CHECK (event_type IN ('requested','granted','re_granted','declined','revoked','connection_closed')),
  CHECK (from_state IS NULL OR from_state IN ('pending','granted','declined','revoked')),
  CHECK (to_state IN ('pending','granted','declined','revoked','connection_closed')),
  CHECK (revision >= 1),
  CHECK ((event_type = 'requested' AND from_state IS NULL AND to_state = 'pending' AND source_submission_id IS NULL AND projection_version IS NULL AND projection_sha256 IS NULL AND source_lifecycle_revision IS NULL AND source_publication_event_public_id IS NULL)
      OR (event_type IN ('granted','re_granted') AND to_state = 'granted' AND source_submission_id IS NOT NULL AND projection_version = 'business-stage2-v1' AND projection_sha256 IS NOT NULL AND source_lifecycle_revision IS NOT NULL AND source_publication_event_public_id IS NOT NULL)
      OR (event_type = 'declined' AND from_state = 'pending' AND to_state = 'declined' AND source_submission_id IS NULL AND projection_version IS NULL AND projection_sha256 IS NULL AND source_lifecycle_revision IS NULL AND source_publication_event_public_id IS NULL)
      OR (event_type = 'revoked' AND from_state = 'granted' AND to_state = 'revoked' AND source_submission_id IS NOT NULL AND projection_version = 'business-stage2-v1' AND projection_sha256 IS NOT NULL AND source_lifecycle_revision IS NOT NULL AND source_publication_event_public_id IS NOT NULL)
      OR (event_type = 'connection_closed' AND to_state = 'connection_closed'
          AND ((source_submission_id IS NULL AND projection_version IS NULL AND projection_sha256 IS NULL AND source_lifecycle_revision IS NULL AND source_publication_event_public_id IS NULL)
            OR (source_submission_id IS NOT NULL AND projection_version = 'business-stage2-v1' AND projection_sha256 IS NOT NULL AND source_lifecycle_revision IS NOT NULL AND source_publication_event_public_id IS NOT NULL))))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER immutable_disclosure_projection_update
BEFORE UPDATE ON business_submission_disclosure_projections FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Approved disclosure projections are immutable';
CREATE TRIGGER immutable_disclosure_projection_delete
BEFORE DELETE ON business_submission_disclosure_projections FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Approved disclosure projections are immutable';
CREATE TRIGGER immutable_disclosure_event_update
BEFORE UPDATE ON participant_disclosure_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Disclosure authorization events are append-only';
CREATE TRIGGER immutable_disclosure_event_delete
BEFORE DELETE ON participant_disclosure_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Disclosure authorization events are append-only';
