-- Step 3.7 owner-directed demo. Existing accounts start with no stored selection.
ALTER TABLE accounts
  ADD COLUMN active_role_id BIGINT UNSIGNED NULL,
  ADD CONSTRAINT fk_accounts_active_role FOREIGN KEY (active_role_id)
    REFERENCES account_roles(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
