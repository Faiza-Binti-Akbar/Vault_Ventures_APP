ALTER TABLE accounts ADD COLUMN location VARCHAR(160) NULL;

ALTER TABLE founder_profiles
  ADD COLUMN current_occupation VARCHAR(120) NULL,
  ADD COLUMN signup_industry_id BIGINT UNSIGNED NULL,
  ADD COLUMN relevant_experience TEXT NULL,
  ADD CONSTRAINT fk_founder_signup_industry FOREIGN KEY (signup_industry_id)
    REFERENCES reference_list_entries(id);

ALTER TABLE professional_profiles
  ADD COLUMN professional_title VARCHAR(120) NULL,
  ADD COLUMN experience_level VARCHAR(20) NULL;

CREATE TABLE professional_primary_skills (
  professional_profile_id BIGINT UNSIGNED NOT NULL,
  skill_entry_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (professional_profile_id, skill_entry_id),
  FOREIGN KEY (professional_profile_id) REFERENCES professional_profiles(id),
  FOREIGN KEY (skill_entry_id) REFERENCES reference_list_entries(id)
) ENGINE=InnoDB;
