CREATE TABLE scoring_weight_sets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  domain VARCHAR(40) NOT NULL,
  version VARCHAR(40) NOT NULL,
  input_schema_version INT UNSIGNED NOT NULL,
  definition_json JSON NOT NULL,
  definition_sha256 CHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_scoring_domain_version (domain, version)
) ENGINE=InnoDB;

CREATE TABLE scoring_weight_items (
  weight_set_id BIGINT UNSIGNED NOT NULL,
  factor_code VARCHAR(40) NOT NULL,
  weight_bps SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (weight_set_id, factor_code),
  FOREIGN KEY (weight_set_id) REFERENCES scoring_weight_sets(id)
) ENGINE=InnoDB;

CREATE TABLE readiness_input_versions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  business_id BIGINT UNSIGNED NOT NULL,
  revision INT UNSIGNED NOT NULL CHECK (revision > 0),
  schema_version INT UNSIGNED NOT NULL,
  answers_json JSON NOT NULL,
  resume_factor VARCHAR(40) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_readiness_version (business_id, revision),
  UNIQUE KEY uq_readiness_input_business (business_id, id),
  FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

CREATE TABLE readiness_inputs (
  business_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  current_version_id BIGINT UNSIGNED NULL,
  resume_factor VARCHAR(40) NULL,
  FOREIGN KEY (business_id) REFERENCES businesses(id),
  FOREIGN KEY (business_id, current_version_id) REFERENCES readiness_input_versions(business_id, id)
) ENGINE=InnoDB;

CREATE TABLE readiness_assessments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  business_id BIGINT UNSIGNED NOT NULL,
  input_version_id BIGINT UNSIGNED NOT NULL,
  weight_set_id BIGINT UNSIGNED NOT NULL,
  fingerprint CHAR(64) NOT NULL,
  funding_target_bdt DECIMAL(18,2) NULL,
  overall_score TINYINT UNSIGNED NULL CHECK (overall_score BETWEEN 0 AND 100),
  incomplete BOOLEAN NOT NULL,
  recommendations_json JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_readiness_fingerprint (business_id, fingerprint),
  KEY ix_readiness_history (business_id, id),
  KEY ix_readiness_exact (business_id, input_version_id, weight_set_id, funding_target_bdt, id),
  FOREIGN KEY (business_id, input_version_id) REFERENCES readiness_input_versions(business_id, id),
  FOREIGN KEY (weight_set_id) REFERENCES scoring_weight_sets(id)
) ENGINE=InnoDB;

CREATE TABLE readiness_factor_scores (
  assessment_id BIGINT UNSIGNED NOT NULL,
  factor_code VARCHAR(40) NOT NULL,
  numerator SMALLINT UNSIGNED NOT NULL CHECK (numerator <= 200),
  weight_bps SMALLINT UNSIGNED NOT NULL,
  incomplete BOOLEAN NOT NULL,
  weak BOOLEAN NOT NULL,
  missing_json JSON NOT NULL,
  PRIMARY KEY (assessment_id, factor_code),
  FOREIGN KEY (assessment_id) REFERENCES readiness_assessments(id)
) ENGINE=InnoDB;

SET @readiness_definition = '{"version":"readiness-r1","inputSchemaVersion":1,"factors":[{"code":"market_potential","label":"Market Potential","weightBps":1250,"questions":[{"id":"market_segment","prompt":"Have you identified a specific target customer segment?","options":[{"code":"no","label":"No","points":0},{"code":"yes","label":"Yes","points":100}]},{"id":"market_evidence","prompt":"What is your strongest evidence of demand?","options":[{"code":"none","label":"None","points":0},{"code":"observation","label":"Founder observation","points":25},{"code":"research","label":"Published research","points":50},{"code":"direct_feedback","label":"Target-customer interviews or survey","points":75},{"code":"behavior","label":"Observed customer behaviour","points":100}]}],"recommendation":"Define one target segment and seek direct evidence of demand."},{"code":"business_model_clarity","label":"Business Model Clarity","weightBps":1250,"questions":[{"id":"model_revenue","prompt":"How clear is the source of revenue?","options":[{"code":"none","label":"Not defined","points":0},{"code":"identified","label":"Payer and revenue method identified","points":50},{"code":"documented","label":"Payer, pricing basis and revenue method documented","points":100}]},{"id":"model_costs","prompt":"Have you identified the main operating cost categories?","options":[{"code":"no","label":"No","points":0},{"code":"yes","label":"Yes","points":100}]}],"recommendation":"Document the payer, pricing basis and main costs."},{"code":"competition","label":"Competition","weightBps":1250,"questions":[{"id":"competition_review","prompt":"How have you reviewed the alternatives customers can use today?","options":[{"code":"none","label":"No review","points":0},{"code":"identified","label":"Alternatives identified","points":50},{"code":"documented","label":"Comparison or documented search with no alternatives found","points":100}]},{"id":"competition_difference","prompt":"Has your proposed advantage been discussed with target customers?","options":[{"code":"none","label":"No advantage defined","points":0},{"code":"defined","label":"Founder defined it","points":50},{"code":"discussed","label":"Discussed with target customers","points":100}]}],"recommendation":"Compare customer alternatives and review your proposed advantage with customers."},{"code":"scalability","label":"Scalability","weightBps":1250,"questions":[{"id":"scale_delivery","prompt":"How developed is your repeatable delivery process?","options":[{"code":"none","label":"Not defined","points":0},{"code":"defined","label":"Defined and untested","points":50},{"code":"tested","label":"Tried in practice","points":100}]},{"id":"scale_capacity","prompt":"How have you planned for constraints as demand grows?","options":[{"code":"none","label":"Not reviewed","points":0},{"code":"identified","label":"Constraints identified","points":50},{"code":"planned","label":"Constraints and response plan recorded","points":100}]}],"recommendation":"Trial the delivery process and document how you will handle capacity constraints."},{"code":"founder_capability","label":"Founder Capability","weightBps":1250,"questions":[{"id":"founder_experience","prompt":"Can the current team demonstrate experience relevant to delivery?","options":[{"code":"none","label":"No relevant experience","points":0},{"code":"related","label":"Related experience","points":50},{"code":"direct","label":"Direct delivery experience","points":100}]},{"id":"founder_gaps","prompt":"How has the team reviewed its execution capabilities?","options":[{"code":"none","label":"Not reviewed","points":0},{"code":"gaps","label":"Gaps found without a plan","points":25},{"code":"reviewed","label":"Coverage documented or gaps have a plan","points":100}]}],"recommendation":"Map capability gaps to owners, experience and an action plan."},{"code":"funding_requirement_realism","label":"Funding Requirement Realism","weightBps":1250,"questions":[{"id":"funding_basis","prompt":"What supports your funding plan or operating budget?","options":[{"code":"none","label":"No estimate","points":0},{"code":"estimate","label":"Unitemized estimate","points":25},{"code":"itemized","label":"Itemized budget","points":75},{"code":"verified_costs","label":"Quotes or prior actual costs","points":100}]},{"id":"funding_use","prompt":"How clearly are uses and timing of spending defined?","options":[{"code":"none","label":"Not defined","points":0},{"code":"uses","label":"Uses identified","points":50},{"code":"scheduled","label":"Uses and timing documented","points":100}]}],"recommendation":"Itemize BDT costs and record when each use of funds is planned."},{"code":"risk","label":"Risk","weightBps":1250,"questions":[{"id":"risk_review","prompt":"How thoroughly have material risks been reviewed?","options":[{"code":"none","label":"Not reviewed","points":0},{"code":"identified","label":"Initial risks identified","points":50},{"code":"documented","label":"Material risks and assumptions documented","points":100}]},{"id":"risk_response","prompt":"How have you planned to respond if a risk materializes?","options":[{"code":"none","label":"No response","points":0},{"code":"planned","label":"Responsibilities and responses defined","points":75},{"code":"tested","label":"Responses or contingency assumptions tested","points":100}]}],"recommendation":"Record material risks, assign response owners and test a contingency assumption."},{"code":"customer_validation","label":"Customer Validation","weightBps":1250,"questions":[{"id":"validation_method","prompt":"What is the strongest customer validation completed?","options":[{"code":"none","label":"None","points":0},{"code":"concept","label":"Concept feedback","points":25},{"code":"prototype","label":"Prototype testing","points":50},{"code":"pilot","label":"Pilot usage","points":75},{"code":"paid","label":"Paid usage","points":100}]},{"id":"validation_findings","prompt":"What has been learned and documented from customer validation?","options":[{"code":"none","label":"No findings","points":0},{"code":"inconclusive","label":"Inconclusive","points":25},{"code":"documented","label":"Clear findings recorded","points":75},{"code":"followup","label":"Findings and follow-up test recorded","points":100}]}],"recommendation":"Record customer findings and run a follow-up test addressing the most important assumption."}]}';
INSERT INTO scoring_weight_sets (domain, version, input_schema_version, definition_json, definition_sha256)
VALUES ('readiness', 'readiness-r1', 1, @readiness_definition, SHA2(@readiness_definition, 256));
INSERT INTO scoring_weight_items (weight_set_id, factor_code, weight_bps)
SELECT id, factors.code, 1250 FROM scoring_weight_sets
CROSS JOIN (SELECT 'market_potential' AS code UNION ALL SELECT 'business_model_clarity' UNION ALL SELECT 'competition' UNION ALL SELECT 'scalability' UNION ALL SELECT 'founder_capability' UNION ALL SELECT 'funding_requirement_realism' UNION ALL SELECT 'risk' UNION ALL SELECT 'customer_validation') factors
WHERE domain = 'readiness' AND version = 'readiness-r1';
