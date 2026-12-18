ALTER TABLE participant_connections
  ADD COLUMN status VARCHAR(16) NOT NULL DEFAULT 'active' AFTER accepted_interest_id,
  ADD COLUMN revision INT UNSIGNED NOT NULL DEFAULT 1 AFTER status,
  ADD COLUMN closed_at DATETIME(3) NULL AFTER created_at,
  ADD COLUMN closed_by_account_role_id BIGINT UNSIGNED NULL AFTER closed_at,
  ADD COLUMN closure_reason VARCHAR(300) NULL AFTER closed_by_account_role_id,
  ADD KEY ix_connection_founder_status_page (founder_account_role_id, business_id, status, id),
  ADD KEY ix_connection_counterparty_status_page (counterparty_account_role_id, status, id),
  ADD CONSTRAINT fk_connection_closed_by_role FOREIGN KEY (closed_by_account_role_id)
    REFERENCES account_roles(id) ON DELETE RESTRICT,
  ADD CONSTRAINT ck_connection_lifecycle_state CHECK (
    (status='active' AND revision=1 AND closed_at IS NULL AND closed_by_account_role_id IS NULL AND closure_reason IS NULL)
    OR
    (status='closed' AND revision=2 AND closed_at IS NOT NULL AND closed_by_account_role_id IS NOT NULL)
  ),
  ADD CONSTRAINT ck_connection_lifecycle_reason CHECK (closure_reason IS NULL OR CHAR_LENGTH(closure_reason) <= 300);

CREATE TABLE participant_connection_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  connection_id BIGINT UNSIGNED NOT NULL,
  actor_account_role_id BIGINT UNSIGNED NOT NULL,
  from_status VARCHAR(16) NULL,
  to_status VARCHAR(16) NOT NULL,
  event_type VARCHAR(32) NOT NULL,
  revision INT UNSIGNED NOT NULL,
  closure_reason VARCHAR(300) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_connection_event_revision (connection_id, revision),
  KEY ix_connection_event_page (connection_id, id),
  CONSTRAINT fk_connection_event_connection FOREIGN KEY (connection_id)
    REFERENCES participant_connections(id) ON DELETE RESTRICT,
  CONSTRAINT fk_connection_event_actor FOREIGN KEY (actor_account_role_id)
    REFERENCES account_roles(id) ON DELETE RESTRICT,
  CHECK (
    (event_type='connection_established' AND from_status IS NULL AND to_status='active' AND revision=1 AND closure_reason IS NULL)
    OR
    (event_type='connection_closed' AND from_status='active' AND to_status='closed' AND revision=2)
  ),
  CHECK (closure_reason IS NULL OR CHAR_LENGTH(closure_reason) <= 300)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Phase 06.1 DATETIME values were generated with MariaDB CURRENT_TIMESTAMP and
-- contain no zone marker. Normalize using the server's recorded system zone.
-- Every old Connection must have a real accepted Interest event. The LEFT JOIN
-- leaves the actor NULL on missing evidence so NOT NULL fails instead of inventing
-- a historical actor or silently skipping a row. A null timezone conversion also fails.
SET @participant_old_sql_mode = @@session.sql_mode;
SET SESSION sql_mode = CONCAT_WS(',', @participant_old_sql_mode, 'STRICT_ALL_TABLES', 'NO_ZERO_DATE');
INSERT INTO participant_connection_events
  (public_id, connection_id, actor_account_role_id, from_status, to_status, event_type, revision, created_at)
SELECT UUID(), c.id, accepted.actor_account_role_id, NULL, 'active', 'connection_established', 1,
  CONVERT_TZ(c.created_at, @@session.time_zone, '+00:00')
FROM participant_connections c
LEFT JOIN participant_interest_events accepted
  ON accepted.interest_id=c.accepted_interest_id AND accepted.to_status='accepted';
SET SESSION sql_mode = @participant_old_sql_mode;

CREATE TRIGGER immutable_participant_connection_event_update
BEFORE UPDATE ON participant_connection_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Connection events are append-only';
CREATE TRIGGER immutable_participant_connection_event_delete
BEFORE DELETE ON participant_connection_events FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Connection events are append-only';
