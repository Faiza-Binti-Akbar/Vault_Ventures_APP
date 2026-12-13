CREATE TABLE business_file_access_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  business_id BIGINT UNSIGNED NOT NULL,
  protected_file_id BIGINT UNSIGNED NOT NULL,
  actor_account_id BIGINT UNSIGNED NOT NULL,
  slot VARCHAR(20) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_business_access_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_business_access_file FOREIGN KEY (protected_file_id) REFERENCES protected_files(id),
  CONSTRAINT fk_business_access_actor FOREIGN KEY (actor_account_id) REFERENCES accounts(id),
  INDEX ix_business_access_history (business_id, id)
);
