CREATE TABLE reference_list_entries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  list_code VARCHAR(30) NOT NULL,
  value_code VARCHAR(60) NOT NULL,
  label VARCHAR(120) NOT NULL,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  is_active TINYINT NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_reference_list_value (list_code, value_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE investor_profiles
  ADD COLUMN stage_preference_entry_id BIGINT UNSIGNED NULL,
  ADD COLUMN risk_level_entry_id BIGINT UNSIGNED NULL,
  ADD CONSTRAINT fk_investor_profile_stage FOREIGN KEY (stage_preference_entry_id) REFERENCES reference_list_entries(id),
  ADD CONSTRAINT fk_investor_profile_risk FOREIGN KEY (risk_level_entry_id) REFERENCES reference_list_entries(id);

CREATE TABLE investor_preference_industries (
  investor_profile_id BIGINT UNSIGNED NOT NULL,
  industry_entry_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (investor_profile_id, industry_entry_id),
  FOREIGN KEY (investor_profile_id) REFERENCES investor_profiles(id),
  FOREIGN KEY (industry_entry_id) REFERENCES reference_list_entries(id)
) ENGINE=InnoDB;

CREATE TABLE professional_skills (
  professional_profile_id BIGINT UNSIGNED NOT NULL,
  skill_entry_id BIGINT UNSIGNED NOT NULL,
  proficiency VARCHAR(20) NOT NULL,
  PRIMARY KEY (professional_profile_id, skill_entry_id),
  FOREIGN KEY (professional_profile_id) REFERENCES professional_profiles(id),
  FOREIGN KEY (skill_entry_id) REFERENCES reference_list_entries(id)
) ENGINE=InnoDB;
