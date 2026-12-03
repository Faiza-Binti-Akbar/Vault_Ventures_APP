ALTER TABLE founder_experiences
  ADD COLUMN industry_entry_id BIGINT UNSIGNED NULL AFTER duration_months,
  ADD KEY idx_founder_experiences_industry (industry_entry_id),
  ADD CONSTRAINT fk_founder_experience_industry
    FOREIGN KEY (industry_entry_id) REFERENCES reference_list_entries(id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
