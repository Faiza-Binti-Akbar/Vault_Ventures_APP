CREATE TABLE protected_files (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  uploader_account_id BIGINT UNSIGNED NOT NULL,
  purpose ENUM('business_logo','business_cover','business_pdf') NOT NULL,
  storage_key CHAR(64) NOT NULL UNIQUE,
  display_filename VARCHAR(160) NOT NULL,
  mime_type VARCHAR(32) NOT NULL,
  byte_size INT UNSIGNED NOT NULL,
  sha256 CHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (uploader_account_id) REFERENCES accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE business_documents (
  business_id BIGINT UNSIGNED NOT NULL,
  slot ENUM('logo','cover','pitch-deck','business-plan') NOT NULL,
  protected_file_id BIGINT UNSIGNED NOT NULL UNIQUE,
  disclosure_stage ENUM('public','stage_2','stage_3','stage_4') NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (business_id, slot),
  FOREIGN KEY (business_id) REFERENCES businesses(id),
  FOREIGN KEY (protected_file_id) REFERENCES protected_files(id),
  CHECK ((slot IN ('logo','cover') AND disclosure_stage IS NULL)
    OR (slot IN ('pitch-deck','business-plan') AND disclosure_stage IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE business_file_operations (
  business_id BIGINT UNSIGNED NOT NULL,
  operation_key VARBINARY(128) NOT NULL,
  fingerprint CHAR(64) NOT NULL,
  action ENUM('upload','detach') NOT NULL,
  file_public_id CHAR(36) NULL,
  resulting_revision INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (business_id, operation_key),
  FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
