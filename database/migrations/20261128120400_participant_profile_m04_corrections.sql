-- Forward correction for M04 (Database Design CV-06 and CV-08).
-- Keep M04 and its recorded checksum intact.
ALTER TABLE founder_experiences
  DROP FOREIGN KEY fk_founder_experiences_profile,
  ADD CONSTRAINT fk_founder_experience_profile_restrict FOREIGN KEY (founder_profile_id)
    REFERENCES founder_profiles (id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE professional_experiences
  DROP FOREIGN KEY fk_professional_experiences_profile,
  ADD CONSTRAINT fk_professional_experience_profile_restrict FOREIGN KEY (professional_profile_id)
    REFERENCES professional_profiles (id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE investor_profiles
  MODIFY COLUMN available_amount DECIMAL(18,2) NULL,
  MODIFY COLUMN min_amount DECIMAL(18,2) NULL,
  MODIFY COLUMN max_amount DECIMAL(18,2) NULL;

ALTER TABLE professional_profiles
  MODIFY COLUMN compensation_min DECIMAL(18,2) NULL,
  MODIFY COLUMN compensation_max DECIMAL(18,2) NULL;
