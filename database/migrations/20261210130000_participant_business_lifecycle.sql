ALTER TABLE businesses DROP CONSTRAINT ck_business_draft,
  ADD COLUMN content_revision INT UNSIGNED NOT NULL DEFAULT 1,
  ADD COLUMN lifecycle_revision INT UNSIGNED NOT NULL DEFAULT 0,
  ADD CONSTRAINT ck_business_lifecycle CHECK (status IN ('draft','pending_review','rejected','approved','published','unpublished'));

CREATE TABLE business_submissions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  business_id BIGINT UNSIGNED NOT NULL,
  content_revision INT UNSIGNED NOT NULL,
  projection_version VARCHAR(40) NOT NULL,
  snapshot_json JSON NOT NULL,
  snapshot_sha256 CHAR(64) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending_review',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_submission_business_id (business_id,id),
  KEY ix_submission_history (business_id,id),
  FOREIGN KEY (business_id) REFERENCES businesses(id),
  CHECK (status IN ('pending_review','withdrawn','approved','rejected'))
) ENGINE=InnoDB;

CREATE TABLE business_status_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  business_id BIGINT UNSIGNED NOT NULL,
  submission_id BIGINT UNSIGNED NULL,
  actor_account_role_id BIGINT UNSIGNED NOT NULL,
  operation_key VARBINARY(128) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  previous_status VARCHAR(20) NOT NULL,
  new_status VARCHAR(20) NOT NULL,
  event_type VARCHAR(40) NOT NULL,
  content_revision INT UNSIGNED NOT NULL,
  lifecycle_revision INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_lifecycle_operation (business_id,operation_key),
  KEY ix_lifecycle_history (business_id,id),
  FOREIGN KEY (business_id) REFERENCES businesses(id),
  FOREIGN KEY (business_id,submission_id) REFERENCES business_submissions(business_id,id),
  FOREIGN KEY (actor_account_role_id) REFERENCES account_roles(id)
) ENGINE=InnoDB;
