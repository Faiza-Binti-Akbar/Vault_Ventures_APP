ALTER TABLE businesses
 ADD COLUMN risk_level VARCHAR(20) NULL,
 ADD COLUMN expected_involvement VARCHAR(20) NULL,
 ADD COLUMN required_experience_level VARCHAR(20) NULL,
 ADD COLUMN required_availability VARCHAR(20) NULL,
 ADD COLUMN compensation_preference VARCHAR(20) NULL,
 ADD CONSTRAINT ck_business_risk CHECK(risk_level IN ('low','moderate','high')),
 ADD CONSTRAINT ck_business_involvement CHECK(expected_involvement IN ('passive','advisory','hands_on')),
 ADD CONSTRAINT ck_business_experience CHECK(required_experience_level IN ('entry','experienced','expert')),
 ADD CONSTRAINT ck_business_availability CHECK(required_availability IN ('part_time','full_time','flexible')),
 ADD CONSTRAINT ck_business_compensation CHECK(compensation_preference IN ('salary','equity','hybrid'));
