CREATE INDEX ix_business_discovery_status_update
  ON businesses(status, updated_at, public_id);

CREATE INDEX ix_business_submission_discovery_latest
  ON business_submissions(business_id, id, status, content_revision, projection_version);
