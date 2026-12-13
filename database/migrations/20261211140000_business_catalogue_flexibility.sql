ALTER TABLE businesses ADD COLUMN industry_detail VARCHAR(160) NULL,
  ADD COLUMN stage_detail VARCHAR(500) NULL;
CREATE TABLE business_unlisted_skills (
  business_id BIGINT UNSIGNED NOT NULL,
  normalized_label CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  label VARCHAR(120) NOT NULL,
  PRIMARY KEY (business_id, normalized_label),
  FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
ALTER TABLE business_file_operations ADD COLUMN slot VARCHAR(20) NULL;
