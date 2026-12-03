-- M04 participant profile subset for Phase 3 Step 3.1.
-- Execution requires separate owner authorization. Reference-backed industry and
-- skill tables remain excluded until the approved reference-list values exist.

CREATE TABLE founder_profiles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_role_id BIGINT UNSIGNED NOT NULL,
  bio TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_founder_profiles_account_role (account_role_id),
  CONSTRAINT fk_founder_profiles_account_role FOREIGN KEY (account_role_id)
    REFERENCES account_roles (id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE founder_experiences (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  founder_profile_id BIGINT UNSIGNED NOT NULL,
  role_title VARCHAR(120) NOT NULL,
  duration_months SMALLINT UNSIGNED NULL,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_founder_experiences_profile_sort (founder_profile_id, sort_order),
  CONSTRAINT fk_founder_experiences_profile FOREIGN KEY (founder_profile_id)
    REFERENCES founder_profiles (id) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE investor_profiles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_role_id BIGINT UNSIGNED NOT NULL,
  investor_type VARCHAR(20) NULL,
  bio TEXT NULL,
  available_amount DECIMAL(15,2) NULL,
  min_amount DECIMAL(15,2) NULL,
  max_amount DECIMAL(15,2) NULL,
  location_preference VARCHAR(160) NULL,
  involvement_level VARCHAR(40) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_investor_profiles_account_role (account_role_id),
  CONSTRAINT fk_investor_profiles_account_role FOREIGN KEY (account_role_id)
    REFERENCES account_roles (id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE professional_profiles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_role_id BIGINT UNSIGNED NOT NULL,
  bio TEXT NULL,
  availability_hours_per_week TINYINT UNSIGNED NULL,
  available_from DATE NULL,
  compensation_type VARCHAR(20) NULL,
  compensation_min DECIMAL(15,2) NULL,
  compensation_max DECIMAL(15,2) NULL,
  equity_pct DECIMAL(5,2) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_professional_profiles_account_role (account_role_id),
  CONSTRAINT fk_professional_profiles_account_role FOREIGN KEY (account_role_id)
    REFERENCES account_roles (id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE professional_experiences (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  professional_profile_id BIGINT UNSIGNED NOT NULL,
  role_title VARCHAR(120) NOT NULL,
  organisation VARCHAR(160) NULL,
  duration_months SMALLINT UNSIGNED NULL,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_professional_experiences_profile_sort (professional_profile_id, sort_order),
  CONSTRAINT fk_professional_experiences_profile FOREIGN KEY (professional_profile_id)
    REFERENCES professional_profiles (id) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
