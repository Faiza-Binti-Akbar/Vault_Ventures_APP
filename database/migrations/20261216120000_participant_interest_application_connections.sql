CREATE TABLE participant_interests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  business_id BIGINT UNSIGNED NOT NULL,
  founder_account_role_id BIGINT UNSIGNED NOT NULL,
  counterparty_account_role_id BIGINT UNSIGNED NOT NULL,
  counterparty_role_code VARCHAR(20) NOT NULL,
  sender_account_role_id BIGINT UNSIGNED NOT NULL,
  sender_role_code VARCHAR(20) NOT NULL,
  recipient_account_role_id BIGINT UNSIGNED NOT NULL,
  recipient_role_code VARCHAR(20) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_interest_pair (business_id, founder_account_role_id, counterparty_account_role_id),
  KEY ix_interest_inbox (recipient_account_role_id, status, id),
  KEY ix_interest_outbox (sender_account_role_id, status, id),
  KEY ix_interest_business_page (business_id, status, id),
  CONSTRAINT fk_interest_business FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT,
  CONSTRAINT fk_interest_founder_role FOREIGN KEY (founder_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_interest_counterparty_role FOREIGN KEY (counterparty_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_interest_sender_role FOREIGN KEY (sender_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_interest_recipient_role FOREIGN KEY (recipient_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CHECK (counterparty_role_code IN ('investor','professional')),
  CHECK (sender_role_code IN ('founder','investor','professional')),
  CHECK (recipient_role_code IN ('founder','investor','professional')),
  CHECK (sender_account_role_id <> recipient_account_role_id),
  CHECK (status IN ('pending','accepted','declined','withdrawn'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE participant_interest_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  interest_id BIGINT UNSIGNED NOT NULL,
  actor_account_role_id BIGINT UNSIGNED NOT NULL,
  from_status VARCHAR(20) NULL,
  to_status VARCHAR(20) NOT NULL,
  revision INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_interest_event_revision (interest_id, revision),
  KEY ix_interest_event_page (interest_id, id),
  CONSTRAINT fk_interest_event_interest FOREIGN KEY (interest_id) REFERENCES participant_interests(id) ON DELETE RESTRICT,
  CONSTRAINT fk_interest_event_actor FOREIGN KEY (actor_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CHECK ((from_status IS NULL AND to_status='pending' AND revision=1)
      OR (from_status='pending' AND to_status IN ('accepted','declined','withdrawn') AND revision=2))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE participant_applications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  business_id BIGINT UNSIGNED NOT NULL,
  founder_account_role_id BIGINT UNSIGNED NOT NULL,
  applicant_account_role_id BIGINT UNSIGNED NOT NULL,
  interested_role TEXT NOT NULL,
  application_note TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'applied',
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  submitted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_application_active_target (business_id, applicant_account_role_id),
  KEY ix_application_founder_inbox (business_id, status, id),
  KEY ix_application_applicant_page (applicant_account_role_id, status, id),
  CONSTRAINT fk_application_business FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT,
  CONSTRAINT fk_application_founder_role FOREIGN KEY (founder_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_application_applicant_role FOREIGN KEY (applicant_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CHECK (status IN ('applied','under_review','shortlisted','declined','withdrawn')),
  CHECK (applicant_account_role_id <> founder_account_role_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE participant_application_skills (
  application_id BIGINT UNSIGNED NOT NULL,
  skill_entry_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (application_id, skill_entry_id),
  CONSTRAINT fk_application_skill_application FOREIGN KEY (application_id) REFERENCES participant_applications(id) ON DELETE RESTRICT,
  CONSTRAINT fk_application_skill_catalogue FOREIGN KEY (skill_entry_id) REFERENCES reference_list_entries(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE participant_application_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  application_id BIGINT UNSIGNED NOT NULL,
  actor_account_role_id BIGINT UNSIGNED NOT NULL,
  from_status VARCHAR(24) NULL,
  to_status VARCHAR(24) NOT NULL,
  revision INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_application_event_revision (application_id, revision),
  KEY ix_application_event_page (application_id, id),
  CONSTRAINT fk_application_event_application FOREIGN KEY (application_id) REFERENCES participant_applications(id) ON DELETE RESTRICT,
  CONSTRAINT fk_application_event_actor FOREIGN KEY (actor_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CHECK ((from_status IS NULL AND to_status='applied' AND revision=1)
      OR (from_status IN ('applied','under_review','shortlisted')
        AND to_status IN ('under_review','shortlisted','declined','withdrawn')
        AND from_status <> to_status AND revision >= 2))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE participant_connections (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  business_id BIGINT UNSIGNED NOT NULL,
  founder_account_role_id BIGINT UNSIGNED NOT NULL,
  counterparty_account_role_id BIGINT UNSIGNED NOT NULL,
  counterparty_role_code VARCHAR(20) NOT NULL,
  accepted_interest_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_connection_pair (business_id, founder_account_role_id, counterparty_account_role_id),
  UNIQUE KEY uq_connection_interest (accepted_interest_id),
  KEY ix_connection_founder_page (founder_account_role_id, id),
  KEY ix_connection_counterparty_page (counterparty_account_role_id, id),
  CONSTRAINT fk_connection_business FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT,
  CONSTRAINT fk_connection_founder_role FOREIGN KEY (founder_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_connection_counterparty_role FOREIGN KEY (counterparty_account_role_id) REFERENCES account_roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_connection_interest FOREIGN KEY (accepted_interest_id) REFERENCES participant_interests(id) ON DELETE RESTRICT,
  CHECK (counterparty_role_code IN ('investor','professional')),
  CHECK (founder_account_role_id <> counterparty_account_role_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER immutable_participant_interest_event_update
BEFORE UPDATE ON participant_interest_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Interest events are append-only';
CREATE TRIGGER immutable_participant_interest_event_delete
BEFORE DELETE ON participant_interest_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Interest events are append-only';
CREATE TRIGGER immutable_participant_application_event_update
BEFORE UPDATE ON participant_application_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Application events are append-only';
CREATE TRIGGER immutable_participant_application_event_delete
BEFORE DELETE ON participant_application_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Application events are append-only';
