ALTER TABLE business_evidence_versions
  ADD UNIQUE KEY uq_business_evidence_version_file (document_id,version,file_id);

CREATE TABLE participant_protected_document_access_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  business_id BIGINT UNSIGNED NOT NULL,
  document_id BIGINT UNSIGNED NOT NULL,
  file_id BIGINT UNSIGNED NOT NULL,
  document_version INT UNSIGNED NOT NULL,
  connection_id BIGINT UNSIGNED NOT NULL,
  authorization_id BIGINT UNSIGNED NOT NULL,
  actor_account_role_id BIGINT UNSIGNED NOT NULL,
  stage_number TINYINT UNSIGNED NOT NULL,
  access_action ENUM('metadata_authorized','content_authorized') NOT NULL,
  delivery_outcome ENUM('not_confirmed') NOT NULL DEFAULT 'not_confirmed',
  source_submission_id BIGINT UNSIGNED NOT NULL,
  projection_version VARCHAR(48) NOT NULL,
  projection_sha256 CHAR(64) NOT NULL,
  lifecycle_revision INT UNSIGNED NOT NULL,
  publication_event_public_id CHAR(36) NOT NULL,
  nda_request_id BIGINT UNSIGNED NOT NULL,
  legal_document_version_id BIGINT UNSIGNED NOT NULL,
  agreement_sha256 CHAR(64) NOT NULL,
  disclosure_revision INT UNSIGNED NOT NULL,
  viewer_verification_tier TINYINT UNSIGNED NOT NULL,
  entitlement_event_public_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  CONSTRAINT fk_document_access_business FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT,
  CONSTRAINT fk_document_access_version FOREIGN KEY (document_id,document_version,file_id)
    REFERENCES business_evidence_versions(document_id,version,file_id) ON DELETE RESTRICT,
  CONSTRAINT fk_document_access_file FOREIGN KEY (file_id) REFERENCES protected_files(id) ON DELETE RESTRICT,
  CONSTRAINT fk_document_access_connection FOREIGN KEY (connection_id) REFERENCES participant_connections(id) ON DELETE RESTRICT,
  CONSTRAINT fk_document_access_authorization FOREIGN KEY (authorization_id) REFERENCES participant_disclosure_authorizations(id) ON DELETE RESTRICT,
  CONSTRAINT fk_document_access_actor FOREIGN KEY (actor_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_document_access_nda FOREIGN KEY (nda_request_id) REFERENCES participant_nda_requests(id) ON DELETE RESTRICT,
  CONSTRAINT fk_document_access_agreement FOREIGN KEY (legal_document_version_id) REFERENCES legal_document_versions(id) ON DELETE RESTRICT,
  CONSTRAINT fk_document_access_publication FOREIGN KEY (business_id,publication_event_public_id)
    REFERENCES business_status_events(business_id,public_id) ON DELETE RESTRICT,
  CHECK ((stage_number=3 AND viewer_verification_tier>=1) OR (stage_number=4 AND viewer_verification_tier>=1)),
  CHECK (disclosure_revision>=1 AND lifecycle_revision>=1 AND projection_version='business-stage2-v1'),
  INDEX ix_protected_document_owner_history (business_id,id),
  INDEX ix_protected_document_connection_history (connection_id,id),
  INDEX ix_protected_document_file_history (file_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DELIMITER $$
CREATE TRIGGER immutable_participant_business_evidence_version_update BEFORE UPDATE ON business_evidence_versions FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Business evidence versions are immutable';
END$$

CREATE TRIGGER immutable_participant_business_evidence_version_delete BEFORE DELETE ON business_evidence_versions FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Business evidence versions are retained';
END$$

CREATE TRIGGER validate_participant_business_evidence_stage BEFORE INSERT ON business_evidence_versions FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM business_evidence_documents d WHERE d.id=NEW.document_id
    AND ((d.kind='pitch-deck' AND NEW.disclosure_stage='stage_3')
      OR (d.kind='business-plan' AND NEW.disclosure_stage='stage_4'))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Business document category does not match its approved disclosure stage';
  END IF;
END$$

CREATE TRIGGER immutable_participant_document_access_update BEFORE UPDATE ON participant_protected_document_access_events FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Protected document access evidence is append-only';
END$$

CREATE TRIGGER immutable_participant_document_access_delete BEFORE DELETE ON participant_protected_document_access_events FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Protected document access evidence is append-only';
END$$

CREATE TRIGGER validate_participant_document_access BEFORE INSERT ON participant_protected_document_access_events FOR EACH ROW
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM business_evidence_documents d
    JOIN business_evidence_versions v ON v.document_id=d.id AND v.version=NEW.document_version AND v.file_id=NEW.file_id
    JOIN protected_files f ON f.id=NEW.file_id AND f.purpose='business_pdf'
    JOIN participant_connections c ON c.id=NEW.connection_id AND c.business_id=NEW.business_id
      AND c.counterparty_account_role_id=NEW.actor_account_role_id AND c.status='active'
    JOIN account_roles ar ON ar.id=NEW.actor_account_role_id AND ar.role_code=c.counterparty_role_code AND ar.removed_at IS NULL
    JOIN accounts viewer ON viewer.id=ar.account_id AND viewer.status='active'
    JOIN participant_disclosure_authorizations a ON a.id=NEW.authorization_id AND a.connection_id=c.id
      AND a.business_id=c.business_id AND a.founder_account_role_id=c.founder_account_role_id
      AND a.viewer_account_role_id=c.counterparty_account_role_id AND a.viewer_role_code=c.counterparty_role_code
      AND a.current_state='granted' AND a.revision=NEW.disclosure_revision
    JOIN participant_nda_requests n ON n.id=NEW.nda_request_id AND n.connection_id=c.id AND n.disclosure_authorization_id=a.id
      AND n.current_state='mutually_accepted' AND n.legal_document_version_id=NEW.legal_document_version_id
      AND n.agreement_sha256=NEW.agreement_sha256 AND n.disclosure_revision=NEW.disclosure_revision
      AND n.source_submission_id=NEW.source_submission_id AND n.projection_version=NEW.projection_version
      AND n.projection_sha256=NEW.projection_sha256 AND n.lifecycle_revision=NEW.lifecycle_revision
      AND n.publication_event_public_id=NEW.publication_event_public_id
    JOIN participant_nda_acceptances fa ON fa.nda_request_id=n.id AND fa.accepting_account_role_id=n.founder_account_role_id
      AND fa.legal_document_version_id=n.legal_document_version_id AND fa.agreement_sha256=n.agreement_sha256
    JOIN participant_nda_acceptances va ON va.nda_request_id=n.id AND va.accepting_account_role_id=n.viewer_account_role_id
      AND va.legal_document_version_id=n.legal_document_version_id AND va.agreement_sha256=n.agreement_sha256
    JOIN business_status_events p ON p.business_id=NEW.business_id AND p.public_id=NEW.publication_event_public_id
      AND p.submission_id=NEW.source_submission_id AND p.lifecycle_revision=NEW.lifecycle_revision
      AND p.event_type='publish' AND p.new_status='published'
    WHERE d.id=NEW.document_id AND d.business_id=NEW.business_id AND d.active=TRUE
      AND d.current_version=NEW.document_version AND d.current_file_id=NEW.file_id
      AND ((d.kind='pitch-deck' AND NEW.stage_number=3 AND v.disclosure_stage='stage_3')
        OR (d.kind='business-plan' AND NEW.stage_number=4 AND v.disclosure_stage='stage_4'))
      AND NEW.projection_sha256=n.projection_sha256 AND NEW.lifecycle_revision=n.lifecycle_revision
      AND NEW.publication_event_public_id=n.publication_event_public_id
      AND viewer.verification_tier=NEW.viewer_verification_tier AND viewer.verification_tier>=1
      AND (
        (NEW.stage_number=3 AND EXISTS(SELECT 1 FROM participant_disclosure_stage3_events se
          WHERE se.public_id=NEW.entitlement_event_public_id AND se.authorization_id=NEW.authorization_id
            AND se.connection_id=NEW.connection_id AND se.business_id=NEW.business_id AND se.event_type='stage3_activated'
            AND se.nda_request_id=NEW.nda_request_id AND se.legal_document_version_id=NEW.legal_document_version_id
            AND se.agreement_sha256=NEW.agreement_sha256 AND se.disclosure_revision=NEW.disclosure_revision
            AND se.source_submission_id=NEW.source_submission_id AND se.projection_version=NEW.projection_version
            AND se.projection_sha256=NEW.projection_sha256 AND se.lifecycle_revision=NEW.lifecycle_revision
            AND se.publication_event_public_id=NEW.publication_event_public_id AND se.viewer_verification_tier>=1))
        OR (NEW.stage_number=3 AND EXISTS(SELECT 1 FROM participant_disclosure_advanced_events ae
          WHERE ae.public_id=NEW.entitlement_event_public_id AND ae.authorization_id=NEW.authorization_id
            AND ae.connection_id=NEW.connection_id AND ae.business_id=NEW.business_id AND ae.event_type='stage3_reevaluated' AND ae.stage_number=3
            AND ae.nda_request_id=NEW.nda_request_id AND ae.legal_document_version_id=NEW.legal_document_version_id
            AND ae.agreement_sha256=NEW.agreement_sha256 AND ae.disclosure_revision=NEW.disclosure_revision
            AND ae.source_submission_id=NEW.source_submission_id AND ae.projection_version=NEW.projection_version
            AND ae.projection_sha256=NEW.projection_sha256 AND ae.lifecycle_revision=NEW.lifecycle_revision
            AND ae.publication_event_public_id=NEW.publication_event_public_id AND ae.viewer_verification_tier>=1))
        OR (NEW.stage_number=4 AND EXISTS(SELECT 1 FROM participant_disclosure_advanced_events ae
          WHERE ae.public_id=NEW.entitlement_event_public_id AND ae.authorization_id=NEW.authorization_id
            AND ae.connection_id=NEW.connection_id AND ae.business_id=NEW.business_id AND ae.event_type='stage4_authorized' AND ae.stage_number=4
            AND ae.nda_request_id=NEW.nda_request_id AND ae.legal_document_version_id=NEW.legal_document_version_id
            AND ae.agreement_sha256=NEW.agreement_sha256 AND ae.disclosure_revision=NEW.disclosure_revision
            AND ae.source_submission_id=NEW.source_submission_id AND ae.projection_version=NEW.projection_version
            AND ae.projection_sha256=NEW.projection_sha256 AND ae.lifecycle_revision=NEW.lifecycle_revision
            AND ae.publication_event_public_id=NEW.publication_event_public_id AND ae.viewer_verification_tier>=1))
      )
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Protected document event does not match its current authorized version and provenance';
  END IF;
END$$
DELIMITER ;
