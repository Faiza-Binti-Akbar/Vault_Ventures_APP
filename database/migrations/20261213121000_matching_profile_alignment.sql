ALTER TABLE professional_profiles
  ADD COLUMN professional_experience_level VARCHAR(20) NULL,
  ADD COLUMN availability_commitment VARCHAR(20) NULL,
  ADD CONSTRAINT ck_professional_experience_level
    CHECK (professional_experience_level IS NULL OR professional_experience_level IN ('entry','experienced','expert')),
  ADD CONSTRAINT ck_professional_availability_commitment
    CHECK (availability_commitment IS NULL OR availability_commitment IN ('part_time','full_time','flexible'));

ALTER TABLE investor_profiles
  ADD COLUMN involvement_preference VARCHAR(20) NULL,
  ADD CONSTRAINT ck_investor_involvement_preference
    CHECK (involvement_preference IS NULL OR involvement_preference IN ('passive','advisory','hands_on','flexible'));
