-- Phase 06.4A: immutable bilateral NDA evidence. No agreement content is seeded.
ALTER TABLE participant_disclosure_authorizations
  ADD UNIQUE KEY uq_disclosure_authorization_connection (id, connection_id);
ALTER TABLE participant_disclosure_events
  ADD UNIQUE KEY uq_disclosure_nda_provenance (id,authorization_id,connection_id,business_id,revision,source_submission_id,
    projection_version,projection_sha256,source_lifecycle_revision,source_publication_event_public_id);

CREATE TABLE participant_nda_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  connection_id BIGINT UNSIGNED NOT NULL,
  business_id BIGINT UNSIGNED NOT NULL,
  founder_account_role_id BIGINT UNSIGNED NOT NULL,
  viewer_account_role_id BIGINT UNSIGNED NOT NULL,
  viewer_role_code VARCHAR(20) NOT NULL,
  legal_document_version_id BIGINT UNSIGNED NOT NULL,
  agreement_version_label VARCHAR(30) NOT NULL,
  agreement_sha256 CHAR(64) NOT NULL,
  agreement_content_snapshot MEDIUMTEXT NOT NULL,
  disclosure_authorization_id BIGINT UNSIGNED NOT NULL,
  disclosure_event_id BIGINT UNSIGNED NOT NULL,
  disclosure_revision INT UNSIGNED NOT NULL,
  source_submission_id BIGINT UNSIGNED NOT NULL,
  projection_version VARCHAR(48) NOT NULL,
  projection_sha256 CHAR(64) NOT NULL,
  lifecycle_revision INT UNSIGNED NOT NULL,
  publication_event_public_id CHAR(36) NOT NULL,
  current_state VARCHAR(24) NOT NULL DEFAULT 'pending',
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  open_connection_id BIGINT UNSIGNED AS (IF(current_state='pending',connection_id,NULL)) PERSISTENT,
  created_at DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  UNIQUE KEY uq_nda_open_request_connection (open_connection_id),
  UNIQUE KEY uq_nda_request_connection_identity (id,connection_id),
  KEY ix_nda_founder_history (founder_account_role_id,id),
  KEY ix_nda_viewer_history (viewer_account_role_id,id),
  KEY ix_nda_connection_history (connection_id,id),
  CONSTRAINT fk_nda_request_connection_identity FOREIGN KEY
    (connection_id,business_id,founder_account_role_id,viewer_account_role_id,viewer_role_code)
    REFERENCES participant_connections(id,business_id,founder_account_role_id,counterparty_account_role_id,counterparty_role_code) ON DELETE RESTRICT,
  CONSTRAINT fk_nda_request_legal_version FOREIGN KEY (legal_document_version_id) REFERENCES legal_document_versions(id) ON DELETE RESTRICT,
  CONSTRAINT fk_nda_request_disclosure_identity FOREIGN KEY (disclosure_authorization_id,connection_id)
    REFERENCES participant_disclosure_authorizations(id,connection_id) ON DELETE RESTRICT,
  CONSTRAINT fk_nda_request_disclosure_provenance FOREIGN KEY (disclosure_event_id,disclosure_authorization_id,connection_id,business_id,
    disclosure_revision,source_submission_id,projection_version,projection_sha256,lifecycle_revision,publication_event_public_id)
    REFERENCES participant_disclosure_events(id,authorization_id,connection_id,business_id,revision,source_submission_id,projection_version,
      projection_sha256,source_lifecycle_revision,source_publication_event_public_id) ON DELETE RESTRICT,
  CONSTRAINT fk_nda_request_projection FOREIGN KEY (business_id,source_submission_id,projection_version)
    REFERENCES business_submission_disclosure_projections(business_id,submission_id,projection_version) ON DELETE RESTRICT,
  CONSTRAINT fk_nda_request_publication FOREIGN KEY (business_id,publication_event_public_id)
    REFERENCES business_status_events(business_id,public_id) ON DELETE RESTRICT,
  CHECK (viewer_role_code IN ('investor','professional')),
  CHECK (current_state IN ('pending','mutually_accepted','declined')),
  CHECK (revision >= 1 AND disclosure_revision >= 1 AND lifecycle_revision >= 1),
  CHECK (projection_version='business-stage2-v1')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE participant_nda_acceptances (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  nda_request_id BIGINT UNSIGNED NOT NULL,
  accepting_account_role_id BIGINT UNSIGNED NOT NULL,
  legal_document_version_id BIGINT UNSIGNED NOT NULL,
  agreement_sha256 CHAR(64) NOT NULL,
  request_revision INT UNSIGNED NOT NULL,
  accepted_at DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  UNIQUE KEY uq_nda_acceptance_party (nda_request_id,accepting_account_role_id),
  KEY ix_nda_acceptance_version (legal_document_version_id),
  CONSTRAINT fk_nda_acceptance_request FOREIGN KEY (nda_request_id) REFERENCES participant_nda_requests(id) ON DELETE RESTRICT,
  CONSTRAINT fk_nda_acceptance_actor FOREIGN KEY (accepting_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_nda_acceptance_version FOREIGN KEY (legal_document_version_id) REFERENCES legal_document_versions(id) ON DELETE RESTRICT,
  CHECK (request_revision >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE participant_nda_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  nda_request_id BIGINT UNSIGNED NOT NULL,
  actor_account_role_id BIGINT UNSIGNED NOT NULL,
  action VARCHAR(32) NOT NULL,
  from_state VARCHAR(24) NULL,
  to_state VARCHAR(24) NOT NULL,
  revision INT UNSIGNED NOT NULL,
  legal_document_version_id BIGINT UNSIGNED NOT NULL,
  agreement_sha256 CHAR(64) NOT NULL,
  disclosure_revision INT UNSIGNED NOT NULL,
  source_submission_id BIGINT UNSIGNED NOT NULL,
  projection_sha256 CHAR(64) NOT NULL,
  lifecycle_revision INT UNSIGNED NOT NULL,
  publication_event_public_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  UNIQUE KEY uq_nda_event_revision (nda_request_id,revision),
  KEY ix_nda_event_history (nda_request_id,id),
  CONSTRAINT fk_nda_event_request FOREIGN KEY (nda_request_id) REFERENCES participant_nda_requests(id) ON DELETE RESTRICT,
  CONSTRAINT fk_nda_event_actor FOREIGN KEY (actor_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_nda_event_version FOREIGN KEY (legal_document_version_id) REFERENCES legal_document_versions(id) ON DELETE RESTRICT,
  CHECK (action IN ('request_created','founder_accepted','viewer_accepted','bilateral_accepted','declined')),
  CHECK (from_state IS NULL OR from_state IN ('pending','mutually_accepted')),
  CHECK (to_state IN ('pending','mutually_accepted','declined')),
  CHECK (revision >= 1 AND disclosure_revision >= 1 AND lifecycle_revision >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DELIMITER $$
CREATE TRIGGER immutable_nda_acceptance_update BEFORE UPDATE ON participant_nda_acceptances FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='NDA acceptance evidence is immutable'$$
CREATE TRIGGER immutable_nda_acceptance_delete BEFORE DELETE ON participant_nda_acceptances FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='NDA acceptance evidence is immutable'$$
CREATE TRIGGER immutable_nda_event_update BEFORE UPDATE ON participant_nda_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='NDA lifecycle events are append-only'$$
CREATE TRIGGER immutable_nda_event_delete BEFORE DELETE ON participant_nda_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='NDA lifecycle events are append-only'$$
CREATE TRIGGER immutable_referenced_nda_version_update BEFORE UPDATE ON legal_document_versions FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM participant_nda_requests WHERE legal_document_version_id=OLD.id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Referenced NDA agreement versions are immutable';
  END IF;
END$$
CREATE TRIGGER immutable_referenced_nda_version_delete BEFORE DELETE ON legal_document_versions FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM participant_nda_requests WHERE legal_document_version_id=OLD.id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Referenced NDA agreement versions are immutable';
  END IF;
END$$
CREATE TRIGGER immutable_nda_request_delete BEFORE DELETE ON participant_nda_requests FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='NDA request history is immutable'$$
CREATE TRIGGER immutable_nda_request_identity BEFORE UPDATE ON participant_nda_requests FOR EACH ROW
BEGIN
  IF OLD.public_id<>NEW.public_id OR OLD.connection_id<>NEW.connection_id OR OLD.business_id<>NEW.business_id
    OR OLD.founder_account_role_id<>NEW.founder_account_role_id OR OLD.viewer_account_role_id<>NEW.viewer_account_role_id
    OR OLD.viewer_role_code<>NEW.viewer_role_code OR OLD.legal_document_version_id<>NEW.legal_document_version_id
    OR OLD.agreement_version_label<>NEW.agreement_version_label OR OLD.agreement_sha256<>NEW.agreement_sha256
    OR OLD.agreement_content_snapshot<>NEW.agreement_content_snapshot OR OLD.disclosure_authorization_id<>NEW.disclosure_authorization_id
    OR OLD.disclosure_event_id<>NEW.disclosure_event_id OR OLD.disclosure_revision<>NEW.disclosure_revision
    OR OLD.source_submission_id<>NEW.source_submission_id OR OLD.projection_version<>NEW.projection_version
    OR OLD.projection_sha256<>NEW.projection_sha256 OR OLD.lifecycle_revision<>NEW.lifecycle_revision
    OR OLD.publication_event_public_id<>NEW.publication_event_public_id OR NEW.revision<>OLD.revision+1
    OR NOT ((OLD.current_state='pending' AND NEW.current_state='pending'
        AND (SELECT COUNT(*) FROM participant_nda_acceptances a WHERE a.nda_request_id=OLD.id)=1)
      OR (OLD.current_state='pending' AND NEW.current_state='mutually_accepted'
        AND (SELECT COUNT(*) FROM participant_nda_acceptances a WHERE a.nda_request_id=OLD.id)=2
        AND EXISTS (SELECT 1 FROM participant_nda_acceptances a WHERE a.nda_request_id=OLD.id AND a.accepting_account_role_id=OLD.founder_account_role_id)
        AND EXISTS (SELECT 1 FROM participant_nda_acceptances a WHERE a.nda_request_id=OLD.id AND a.accepting_account_role_id=OLD.viewer_account_role_id))
      OR (OLD.current_state='pending' AND NEW.current_state='declined'
        AND (SELECT COUNT(*) FROM participant_nda_acceptances a WHERE a.nda_request_id=OLD.id)<=1)
      OR (OLD.current_state='mutually_accepted' AND NEW.current_state='mutually_accepted'
        AND (SELECT COUNT(*) FROM participant_nda_acceptances a WHERE a.nda_request_id=OLD.id)=2
        AND NOT EXISTS (SELECT 1 FROM participant_nda_events e WHERE e.nda_request_id=OLD.id AND e.action='bilateral_accepted'))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid or immutable NDA request transition';
  END IF;
END$$
CREATE TRIGGER validate_nda_acceptance_insert BEFORE INSERT ON participant_nda_acceptances FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM participant_nda_requests r WHERE r.id=NEW.nda_request_id
      AND NEW.accepting_account_role_id IN (r.founder_account_role_id,r.viewer_account_role_id)
      AND NEW.legal_document_version_id=r.legal_document_version_id AND NEW.agreement_sha256=r.agreement_sha256
      AND NEW.request_revision=r.revision AND r.current_state='pending') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='NDA acceptance does not match an eligible request party and version';
  END IF;
END$$
CREATE TRIGGER validate_nda_event_insert BEFORE INSERT ON participant_nda_events FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM participant_nda_requests r WHERE r.id=NEW.nda_request_id
      AND NEW.actor_account_role_id IN (r.founder_account_role_id,r.viewer_account_role_id)
      AND NEW.legal_document_version_id=r.legal_document_version_id AND NEW.agreement_sha256=r.agreement_sha256
      AND NEW.disclosure_revision=r.disclosure_revision AND NEW.source_submission_id=r.source_submission_id
      AND NEW.projection_sha256=r.projection_sha256 AND NEW.lifecycle_revision=r.lifecycle_revision
      AND NEW.publication_event_public_id=r.publication_event_public_id
      AND ((NEW.action='request_created' AND NEW.actor_account_role_id=r.founder_account_role_id AND NEW.from_state IS NULL AND NEW.to_state='pending' AND NEW.revision=1)
        OR (NEW.action='founder_accepted' AND NEW.actor_account_role_id=r.founder_account_role_id AND NEW.from_state='pending')
        OR (NEW.action='viewer_accepted' AND NEW.actor_account_role_id=r.viewer_account_role_id AND NEW.from_state='pending')
        OR (NEW.action='bilateral_accepted' AND NEW.to_state='mutually_accepted'
          AND (SELECT COUNT(*) FROM participant_nda_acceptances a WHERE a.nda_request_id=r.id)=2)
        OR (NEW.action='declined' AND NEW.from_state='pending' AND NEW.to_state='declined'))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='NDA event does not match request provenance';
  END IF;
END$$
DELIMITER ;
