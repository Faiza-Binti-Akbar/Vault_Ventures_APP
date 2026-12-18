CREATE TABLE participant_disclosure_stage3_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  authorization_id BIGINT UNSIGNED NOT NULL,
  connection_id BIGINT UNSIGNED NOT NULL,
  business_id BIGINT UNSIGNED NOT NULL,
  actor_account_role_id BIGINT UNSIGNED NOT NULL,
  event_type VARCHAR(24) NOT NULL,
  revision INT UNSIGNED NOT NULL,
  nda_request_id BIGINT UNSIGNED NOT NULL,
  legal_document_version_id BIGINT UNSIGNED NOT NULL,
  agreement_sha256 CHAR(64) NOT NULL,
  disclosure_revision INT UNSIGNED NOT NULL,
  source_submission_id BIGINT UNSIGNED NOT NULL,
  projection_version VARCHAR(48) NOT NULL,
  projection_sha256 CHAR(64) NOT NULL,
  lifecycle_revision INT UNSIGNED NOT NULL,
  publication_event_public_id CHAR(36) NOT NULL,
  viewer_verification_tier TINYINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  UNIQUE KEY uq_disclosure_stage3_revision (authorization_id,revision),
  KEY ix_disclosure_stage3_connection (connection_id,event_type,revision),
  CONSTRAINT fk_stage3_auth FOREIGN KEY (authorization_id) REFERENCES participant_disclosure_authorizations(id) ON DELETE RESTRICT,
  CONSTRAINT fk_stage3_connection FOREIGN KEY (connection_id) REFERENCES participant_connections(id) ON DELETE RESTRICT,
  CONSTRAINT fk_stage3_business FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT,
  CONSTRAINT fk_stage3_actor FOREIGN KEY (actor_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_stage3_nda FOREIGN KEY (nda_request_id) REFERENCES participant_nda_requests(id) ON DELETE RESTRICT,
  CONSTRAINT fk_stage3_agreement FOREIGN KEY (legal_document_version_id) REFERENCES legal_document_versions(id) ON DELETE RESTRICT,
  CONSTRAINT fk_stage3_projection FOREIGN KEY (business_id,source_submission_id,projection_version)
    REFERENCES business_submission_disclosure_projections(business_id,submission_id,projection_version) ON DELETE RESTRICT,
  CONSTRAINT fk_stage3_publication FOREIGN KEY (business_id,publication_event_public_id)
    REFERENCES business_status_events(business_id,public_id) ON DELETE RESTRICT,
  CHECK (event_type IN ('stage3_activated','stage3_revoked')),
  CHECK (revision >= 1 AND disclosure_revision >= 1 AND lifecycle_revision >= 1
    AND (event_type='stage3_revoked' OR viewer_verification_tier >= 1)),
  CHECK (projection_version='business-stage2-v1')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DELIMITER $$
CREATE TRIGGER immutable_disclosure_stage3_event_update BEFORE UPDATE ON participant_disclosure_stage3_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Stage 3 events are append-only'$$

CREATE TRIGGER immutable_disclosure_stage3_event_delete BEFORE DELETE ON participant_disclosure_stage3_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Stage 3 events are append-only'$$

CREATE TRIGGER validate_disclosure_stage3_event BEFORE INSERT ON participant_disclosure_stage3_events FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM participant_disclosure_authorizations a
      JOIN participant_connections c ON c.id=a.connection_id AND c.business_id=a.business_id
        AND c.founder_account_role_id=a.founder_account_role_id AND c.counterparty_account_role_id=a.viewer_account_role_id
        AND c.counterparty_role_code=a.viewer_role_code
      JOIN participant_nda_requests n ON n.id=NEW.nda_request_id AND n.connection_id=a.connection_id AND n.business_id=a.business_id
        AND n.disclosure_authorization_id=a.id AND n.current_state='mutually_accepted'
        AND n.legal_document_version_id=NEW.legal_document_version_id AND n.agreement_sha256=NEW.agreement_sha256
        AND n.disclosure_revision=NEW.disclosure_revision AND n.source_submission_id=NEW.source_submission_id
        AND n.projection_version=NEW.projection_version AND n.projection_sha256=NEW.projection_sha256
        AND n.lifecycle_revision=NEW.lifecycle_revision AND n.publication_event_public_id=NEW.publication_event_public_id
      JOIN participant_nda_acceptances fa ON fa.nda_request_id=n.id AND fa.accepting_account_role_id=n.founder_account_role_id
        AND fa.legal_document_version_id=n.legal_document_version_id AND fa.agreement_sha256=n.agreement_sha256
      JOIN participant_nda_acceptances va ON va.nda_request_id=n.id AND va.accepting_account_role_id=n.viewer_account_role_id
        AND va.legal_document_version_id=n.legal_document_version_id AND va.agreement_sha256=n.agreement_sha256
      JOIN account_roles vr ON vr.id=a.viewer_account_role_id JOIN accounts viewer ON viewer.id=vr.account_id
      WHERE a.id=NEW.authorization_id AND NEW.actor_account_role_id IN (a.founder_account_role_id,a.viewer_account_role_id)
        AND NEW.revision=(SELECT COALESCE(MAX(e.revision),0)+1 FROM participant_disclosure_stage3_events e WHERE e.authorization_id=a.id)
        AND NEW.viewer_verification_tier=viewer.verification_tier
        AND (NEW.event_type='stage3_revoked' OR viewer.verification_tier>=1)
        AND ((NEW.event_type='stage3_activated' AND c.status='active' AND a.current_state='granted')
          OR (NEW.event_type='stage3_revoked' AND a.current_state IN ('revoked','connection_closed')))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Stage 3 event does not match current bilateral authorization';
  END IF;
END$$
DELIMITER ;
