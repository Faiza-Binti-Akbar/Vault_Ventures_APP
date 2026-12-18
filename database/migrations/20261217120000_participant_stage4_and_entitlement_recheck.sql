ALTER TABLE participant_disclosure_authorizations
  ADD COLUMN stage3_ever_activated BOOLEAN NOT NULL DEFAULT FALSE,
  ADD KEY ix_disclosure_stage3_ever_activated (viewer_account_role_id,stage3_ever_activated,current_state);

UPDATE participant_disclosure_authorizations a
SET stage3_ever_activated=TRUE
WHERE EXISTS (SELECT 1 FROM participant_disclosure_stage3_events e
  WHERE e.authorization_id=a.id AND e.event_type='stage3_activated');

CREATE TABLE participant_disclosure_advanced_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  authorization_id BIGINT UNSIGNED NOT NULL,
  connection_id BIGINT UNSIGNED NOT NULL,
  business_id BIGINT UNSIGNED NOT NULL,
  actor_account_role_id BIGINT UNSIGNED NULL,
  actor_kind VARCHAR(16) NOT NULL,
  stage_number TINYINT UNSIGNED NOT NULL,
  event_type VARCHAR(40) NOT NULL,
  reason_code VARCHAR(40) NULL,
  parent_event_public_id CHAR(36) NULL,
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
  KEY ix_advanced_auth_stage (authorization_id,stage_number,id),
  KEY ix_advanced_connection_history (connection_id,id),
  CONSTRAINT fk_advanced_auth FOREIGN KEY (authorization_id) REFERENCES participant_disclosure_authorizations(id) ON DELETE RESTRICT,
  CONSTRAINT fk_advanced_connection FOREIGN KEY (connection_id) REFERENCES participant_connections(id) ON DELETE RESTRICT,
  CONSTRAINT fk_advanced_business FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT,
  CONSTRAINT fk_advanced_actor FOREIGN KEY (actor_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_advanced_nda FOREIGN KEY (nda_request_id) REFERENCES participant_nda_requests(id) ON DELETE RESTRICT,
  CONSTRAINT fk_advanced_agreement FOREIGN KEY (legal_document_version_id) REFERENCES legal_document_versions(id) ON DELETE RESTRICT,
  CONSTRAINT fk_advanced_projection FOREIGN KEY (business_id,source_submission_id,projection_version)
    REFERENCES business_submission_disclosure_projections(business_id,submission_id,projection_version) ON DELETE RESTRICT,
  CONSTRAINT fk_advanced_publication FOREIGN KEY (business_id,publication_event_public_id)
    REFERENCES business_status_events(business_id,public_id) ON DELETE RESTRICT,
  CHECK ((actor_kind='participant' AND actor_account_role_id IS NOT NULL)
      OR (actor_kind='system' AND actor_account_role_id IS NULL)),
  CHECK ((stage_number=3 AND event_type IN ('stage3_reevaluated','stage3_verification_revoked'))
      OR (stage_number=4 AND event_type IN ('stage4_authorized','stage4_revoked'))),
  CHECK (stage_number IN (3,4) AND disclosure_revision>=1 AND lifecycle_revision>=1
      AND projection_version='business-stage2-v1'),
  CHECK ((event_type='stage3_verification_revoked' AND actor_kind='system' AND viewer_verification_tier=0
      AND reason_code='viewer_verification_tier_lost')
      OR (event_type<>'stage3_verification_revoked' AND actor_kind='participant' AND actor_account_role_id IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DELIMITER $$
CREATE TRIGGER immutable_participant_advanced_event_update BEFORE UPDATE ON participant_disclosure_advanced_events FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Advanced disclosure authorization events are append-only';
END$$

CREATE TRIGGER immutable_participant_advanced_event_delete BEFORE DELETE ON participant_disclosure_advanced_events FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Advanced disclosure authorization events are append-only';
END$$

CREATE TRIGGER validate_participant_advanced_event BEFORE INSERT ON participant_disclosure_advanced_events FOR EACH ROW
BEGIN
  IF NEW.event_type='stage3_verification_revoked' THEN
    IF NOT EXISTS (SELECT 1 FROM participant_disclosure_authorizations a
      JOIN participant_connections c ON c.id=a.connection_id AND c.business_id=a.business_id
        AND c.founder_account_role_id=a.founder_account_role_id AND c.counterparty_account_role_id=a.viewer_account_role_id
        AND c.counterparty_role_code=a.viewer_role_code
      JOIN participant_nda_requests n ON n.id=NEW.nda_request_id AND n.connection_id=a.connection_id
        AND n.disclosure_authorization_id=a.id AND n.current_state='mutually_accepted'
        AND n.legal_document_version_id=NEW.legal_document_version_id AND n.agreement_sha256=NEW.agreement_sha256
      WHERE a.id=NEW.authorization_id AND a.current_state='granted' AND a.stage3_ever_activated=TRUE
      AND c.status='active' AND NEW.stage_number=3
      AND NEW.parent_event_public_id=(SELECT e.public_id FROM participant_disclosure_stage3_events e
        WHERE e.authorization_id=a.id AND e.event_type='stage3_activated' ORDER BY e.revision DESC LIMIT 1)) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Verification loss event does not match an active Stage 3 relationship';
    END IF;
  ELSEIF NOT EXISTS (SELECT 1 FROM participant_disclosure_authorizations a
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
      WHERE a.id=NEW.authorization_id AND c.status='active' AND a.current_state='granted'
        AND NEW.actor_kind='participant'
        AND ((NEW.event_type='stage3_reevaluated' AND NEW.actor_account_role_id=a.viewer_account_role_id
            AND NEW.stage_number=3 AND NEW.viewer_verification_tier>=1)
          OR (NEW.event_type IN ('stage4_authorized','stage4_revoked') AND NEW.actor_account_role_id=a.founder_account_role_id
            AND NEW.stage_number=4 AND NEW.viewer_verification_tier>=1))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Advanced disclosure event does not match its exact parties and agreement provenance';
  END IF;
END$$

CREATE TRIGGER participant_stage3_verification_loss AFTER UPDATE ON accounts FOR EACH ROW
BEGIN
  IF OLD.verification_tier>=1 AND NEW.verification_tier<1 THEN
    INSERT INTO participant_disclosure_advanced_events(public_id,authorization_id,connection_id,business_id,
      actor_account_role_id,actor_kind,stage_number,event_type,reason_code,parent_event_public_id,nda_request_id,
      legal_document_version_id,agreement_sha256,disclosure_revision,source_submission_id,projection_version,
      projection_sha256,lifecycle_revision,publication_event_public_id,viewer_verification_tier,created_at)
    SELECT UUID(),a.id,a.connection_id,a.business_id,NULL,'system',3,'stage3_verification_revoked',
      'viewer_verification_tier_lost',activation.public_id,n.id,n.legal_document_version_id,n.agreement_sha256,n.disclosure_revision,
      n.source_submission_id,n.projection_version,n.projection_sha256,n.lifecycle_revision,n.publication_event_public_id,
      NEW.verification_tier,UTC_TIMESTAMP(3)
    FROM participant_disclosure_authorizations a
    JOIN participant_connections c ON c.id=a.connection_id AND c.status='active'
    JOIN account_roles viewer_role ON viewer_role.id=a.viewer_account_role_id AND viewer_role.account_id=NEW.id
      AND viewer_role.removed_at IS NULL
    JOIN participant_nda_requests n ON n.connection_id=a.connection_id AND n.current_state='mutually_accepted'
      AND n.id=(SELECT MAX(n2.id) FROM participant_nda_requests n2 WHERE n2.connection_id=a.connection_id)
    JOIN participant_disclosure_stage3_events activation ON activation.authorization_id=a.id
      AND activation.event_type='stage3_activated'
      AND activation.revision=(SELECT MAX(e.revision) FROM participant_disclosure_stage3_events e WHERE e.authorization_id=a.id)
    WHERE a.current_state='granted' AND a.stage3_ever_activated=TRUE;
  END IF;
END$$
DELIMITER ;
