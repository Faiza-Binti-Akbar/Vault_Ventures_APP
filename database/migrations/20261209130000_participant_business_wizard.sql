ALTER TABLE businesses
  ADD COLUMN business_model_summary TEXT NULL,
  ADD COLUMN market_competition_summary TEXT NULL,
  ADD COLUMN team_capability_summary TEXT NULL,
  ADD COLUMN traction_validation_summary TEXT NULL,
  ADD COLUMN wizard_resume_step VARCHAR(24) NULL,
  ADD CONSTRAINT ck_business_wizard_resume CHECK (
    wizard_resume_step IN ('basics', 'business_model', 'market_competition',
      'team_capability', 'traction_validation', 'review')
  );
