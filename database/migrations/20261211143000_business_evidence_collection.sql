CREATE TABLE business_evidence_documents (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  business_id BIGINT UNSIGNED NOT NULL,
  kind ENUM('pitch-deck','business-plan') NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  current_file_id BIGINT UNSIGNED NULL,
  current_version INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY(business_id) REFERENCES businesses(id),
  FOREIGN KEY(current_file_id) REFERENCES protected_files(id),
  INDEX ix_business_evidence_active(business_id,active,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE business_evidence_versions (
  document_id BIGINT UNSIGNED NOT NULL,
  version INT UNSIGNED NOT NULL,
  file_id BIGINT UNSIGNED NOT NULL UNIQUE,
  disclosure_stage ENUM('public','stage_2','stage_3','stage_4') NOT NULL,
  resource_revision INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY(document_id,version),
  FOREIGN KEY(document_id) REFERENCES business_evidence_documents(id),
  FOREIGN KEY(file_id) REFERENCES protected_files(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
ALTER TABLE business_file_operations ADD COLUMN collection_document_id BIGINT UNSIGNED NULL,
  ADD FOREIGN KEY(collection_document_id) REFERENCES business_evidence_documents(id);
