ALTER TABLE businesses ADD COLUMN micro_proposed_terms TEXT NULL,
  ADD COLUMN large_standard_proposed_terms TEXT NULL;
CREATE TABLE business_accepted_investment_modes (
  business_id BIGINT UNSIGNED NOT NULL,
  mode ENUM('micro','large_standard') NOT NULL,
  PRIMARY KEY(business_id,mode),
  FOREIGN KEY(business_id) REFERENCES businesses(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
