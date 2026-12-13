ALTER TABLE businesses
  DROP CONSTRAINT ck_business_wizard_resume,
  ADD COLUMN funding_target_bdt DECIMAL(18,2) NULL,
  ADD COLUMN funding_purpose TEXT NULL,
  ADD COLUMN professional_requirements_note TEXT NULL,
  ADD CONSTRAINT ck_business_funding_target CHECK (funding_target_bdt >= 0),
  ADD CONSTRAINT ck_business_wizard_resume CHECK (
    wizard_resume_step IN ('basics', 'business_model', 'market_competition',
      'team_capability', 'funding_requirement', 'traction_validation', 'review')
  );

CREATE TABLE business_required_skills (
  business_id BIGINT UNSIGNED NOT NULL,
  skill_entry_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (business_id, skill_entry_id),
  KEY ix_business_required_skill (skill_entry_id, business_id),
  CONSTRAINT fk_required_skill_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_required_skill_entry FOREIGN KEY (skill_entry_id) REFERENCES reference_list_entries(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
