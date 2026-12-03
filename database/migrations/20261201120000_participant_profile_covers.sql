CREATE TABLE participant_profile_covers (
  account_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  storage_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  media_type VARCHAR(16) NOT NULL,
  CONSTRAINT fk_participant_cover_account FOREIGN KEY (account_id)
    REFERENCES accounts(id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB;
