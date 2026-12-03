ALTER TABLE founder_experiences
  ADD COLUMN organisation VARCHAR(160) NULL,
  ADD COLUMN started_on DATE NULL,
  ADD COLUMN ended_on DATE NULL,
  ADD COLUMN is_current BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN description TEXT NULL;

ALTER TABLE professional_experiences
  ADD COLUMN industry_entry_id BIGINT UNSIGNED NULL,
  ADD COLUMN started_on DATE NULL,
  ADD COLUMN ended_on DATE NULL,
  ADD COLUMN is_current BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN description TEXT NULL,
  ADD CONSTRAINT fk_professional_experience_industry FOREIGN KEY (industry_entry_id) REFERENCES reference_list_entries(id);

CREATE TABLE participant_projects (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  account_role_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(120) NOT NULL,
  contribution VARCHAR(160) NOT NULL,
  project_year SMALLINT UNSIGNED NULL,
  description TEXT NULL,
  external_url VARCHAR(2048) NULL,
  sort_order SMALLINT UNSIGNED NOT NULL,
  KEY ix_participant_projects_role_order (account_role_id, sort_order),
  FOREIGN KEY (account_role_id) REFERENCES account_roles(id)
) ENGINE=InnoDB;

CREATE TABLE participant_project_skills (
  project_id BIGINT UNSIGNED NOT NULL,
  skill_entry_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (project_id, skill_entry_id),
  FOREIGN KEY (project_id) REFERENCES participant_projects(id) ON DELETE CASCADE,
  FOREIGN KEY (skill_entry_id) REFERENCES reference_list_entries(id)
) ENGINE=InnoDB;
