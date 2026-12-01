CREATE TABLE participant_password_reset_codes (
  account_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  email VARCHAR(254) NOT NULL,
  nonce CHAR(36) NOT NULL,
  code_mac BINARY(32) NOT NULL,
  expires_ms BIGINT UNSIGNED NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT fk_participant_password_reset_account FOREIGN KEY (account_id) REFERENCES accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE participant_password_recovery_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  account_id BIGINT UNSIGNED NOT NULL,
  event_kind ENUM('delivery', 'confirmation') NOT NULL,
  occurred_ms BIGINT UNSIGNED NOT NULL,
  INDEX ix_participant_password_recovery_window (account_id, event_kind, occurred_ms),
  CONSTRAINT fk_participant_password_recovery_event_account FOREIGN KEY (account_id) REFERENCES accounts(id)
) ENGINE=InnoDB;
