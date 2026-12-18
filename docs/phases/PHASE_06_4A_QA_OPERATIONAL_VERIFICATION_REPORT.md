# Phase 06.4A — QA Operational Verification Report

**Result:** The dedicated non-root QA identity and corrected isolated integration harness passed one consolidated operational run. Only synthetic schemas created by that run were cleaned up. Phase 06.4B was not started and remains subject to owner acceptance.

## 1. Authorized provisioning and identity

Before provisioning, read-only checks confirmed MariaDB `10.4.32`, endpoint `127.0.0.1:3307`, an authorized local administrative connection, no account with the proposed username on any host, zero matching synthetic schemas, 69 pre-existing matching historical grant rows, and one `vault_ventures_mobile` `mysql.db` grant row. The normal application environment file was not changed.

Created the local-only account `vault_relationship_test`@`127.0.0.1` with a cryptographically generated unique password. The password is held only in the ignored, test-specific `services/api/.env.relationship-qa`; it is not reproduced here or stored in Git. The account is reserved for authorized local QA. The Participant API and synthetic fixture DML both used this identity; the separate local administrative connection handled schema creation, migrations, failure-injection triggers and cleanup.

The only account-management statements issued were equivalent to:

```sql
CREATE USER 'vault_relationship_test'@'127.0.0.1' IDENTIFIED BY '[generated secret omitted]';
GRANT SELECT, INSERT, UPDATE, DELETE ON `vault\_relationship\_qa\_%`.*
  TO 'vault_relationship_test'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON `vault\_relationship\_upgrade\_%`.*
  TO 'vault_relationship_test'@'127.0.0.1';
```

No `ALL PRIVILEGES`, global/data-admin, `GRANT OPTION`, DDL, trigger, system-table or application-schema permission was assigned. No `FLUSH PRIVILEGES` or direct system-table write was run.

## 2. MariaDB privilege verification

The escaped-prefix syntax was first checked with a read-only `LIKE` probe: the intended `vault_relationship_qa_...` name matched, while a near-match with underscores replaced did not. Official MariaDB documentation describes `%` and `_` as database grant-pattern wildcards and the backslash escape behavior in `LIKE` ([GRANT](https://mariadb.com/docs/server/reference/sql-statements/account-management-sql-statements/grant), [LIKE](https://mariadb.com/docs/server/reference/sql-functions/string-functions/like)). The actual MariaDB 10.4.32 `GRANT` statements succeeded, and the identity's `SHOW GRANTS` output was accepted by the corrected harness parser without a code change.

Verified through the dedicated TCP identity:

- `CURRENT_USER()` resolved exactly to the `vault_relationship_test` account bound to `127.0.0.1`.
- `SHOW GRANTS` contained only global `USAGE` plus the two escaped QA/upgrade prefix scopes, each with `DELETE`, `INSERT`, `SELECT`, and `UPDATE`.
- The account had no other database scope or elevated privilege.
- A zero-row `SELECT` against `vault_ventures_mobile.schema_migrations` was denied; `SHOW DATABASES LIKE 'vault_ventures_mobile'` returned no row.
- A zero-row query against `mysql.db` was denied.

## 3. Baseline and post-run inventory

| Inventory | Before provisioning | Before integration run | After integration run |
|---|---:|---:|---:|
| Exact-prefix QA/upgrade schemas | 0 | 0 | 0 |
| Historical matching grant rows, excluding the new identity | 69 | 69 | 69, complete row snapshot unchanged from the pre-run baseline |
| Authorized dedicated prefix grant rows | 0 | 2 | 2, unchanged from the pre-run baseline and confirmed again by post-run `SHOW GRANTS` |
| `vault_ventures_mobile` privilege rows | 1 | 1 | 1, full row snapshot unchanged from the pre-run baseline |

The post-provision baseline separates the two explicitly authorized prefix grant rows from the 69 historical rows. The integration created no additional grant row. The old 52 unattributed rows were not removed or altered. The application grant row was inventoried as privilege metadata only; no private application records were read or written.

After the run, the dedicated identity reconnected successfully, `SELECT 1` passed, `CURRENT_USER()` still resolved to the exact local account, and `SHOW GRANTS` again passed the fail-closed parser with the same two CRUD scopes and global `USAGE` only.

**Provisioning verification retry note:** the first in-memory verifier stopped before starting the integration test because its sanitized `SHOW GRANTS` summary compared rows in an assumed order. The actual grant parser had accepted the MariaDB output. A read-only inspection identified the ordering-only verifier issue; the summary was normalized by scope and the identity, grants, application-schema denial and system-table denial were re-verified before the single integration run. No synthetic schema had been created during that aborted attempt.

## 4. Consolidated integration and NDA concurrency results

The corrected harness ran once on MariaDB `10.4.32-MariaDB`. Its fresh schema was `vault_relationship_qa_9d10c793f786`; the representative upgrade path also ran. Fresh and upgrade migrations, synthetic DML through the dedicated account, Participant API operations through the same non-root identity, existing Phase 06 relationship/disclosure/NDA assertions, and cleanup all passed: **1 test passed, 0 failed, 0 skipped**.

The three deferred transaction races executed against the isolated schema:

| Race | Actual outcome | Verified state |
|---|---|---|
| NDA initiation vs Connection closure | Initiation `409`; closure `200` | Closure won; zero NDA requests were created; one closure event; no Stage 3/4 access. |
| NDA acceptance vs Connection closure | Acceptance `409`; closure `200` | Closure won; the request remained pending with zero acceptances; later party acceptance was denied; no Stage 3/4 access. |
| NDA acceptance vs Stage 2 revocation | Acceptance `409`; revocation `200` | Revocation won; the request remained pending with zero acceptances; later party acceptance was denied; effective Stage remained 1 and Stage 3/4 stayed locked. |

These were the transaction orderings observed in this run; no acceptance committed before either competing closure or revocation. Existing lifecycle assertions in the same consolidated suite also verify immutable prior acceptance evidence remains present after decline and subsequent Connection closure. No legal cancellation or retrospective acceptance invalidation is inferred.

The post-run inventory matched the post-provision baseline: no remaining current-run schemas, no unexpected privilege differences, the 69 historical rows unchanged, the two authorized prefix rows unchanged, and the application privilege row unchanged. The harness did not issue any grant during the integration test.

## 5. Changed files and verification commands

- `services/api/test/relationships.integration.test.js` — added three transaction race scenarios and their event/state assertions; fixture DML remains on the dedicated non-root connection.
- `docs/phases/PHASE_06_4A_QA_OPERATIONAL_VERIFICATION_REPORT.md` — this report.
- `services/api/.env.relationship-qa` — ignored local test credential configuration; password omitted. It remains local and unstaged for subsequent explicitly authorized local QA.

Verification performed from `services/api`:

```powershell
node --check test/relationships.integration.test.js
node --check test/helpers/relationship-qa-safety.js
node --check test/relationship-qa-safety.test.js
node --test test/relationship-qa-safety.test.js
node --test --test-force-exit --test-reporter=spec test/relationships.integration.test.js
```

All syntax checks passed; safety unit tests passed **6/6**; the one consolidated MariaDB/API test passed. The integration command ran with `RUN_RELATIONSHIP_DB_TEST=true`, `PARTICIPANT_RELATIONSHIP_QA_ALLOW_DB_WRITES=true`, `NODE_ENV=test`, `PARTICIPANT_RELATIONSHIP_QA_LOCAL_ROOT=true` and credentials loaded from the ignored test-specific file. No unrelated regression, mobile build, or broader audit was run.

## 6. Limitations, preservation and readiness

- Only one consolidated integration execution was authorized and run. Each requested race was exercised with concurrent API transactions, but only the closure/revocation-wins outcome occurred in this execution; no claim is made that every transaction schedule has been stress-tested.
- The dedicated account and its two narrowly scoped grants remain for subsequent authorized local integration tests. Deprovisioning it or removing historical grant entries requires separate owner authorization.
- No live migration, schema write, or application data operation targeted `vault_ventures_mobile`. No legacy project, backup, Faiza-owned module, Git history, branch or index was changed.
- **QA operational safety rating: 9.0/10, operationally verified for this single run.** The remaining limitation is concurrency schedule coverage and force-termination cleanup, not observed privilege leakage.
- **Phase 06.4B readiness:** operational QA gate passed, but do not begin until the owner accepts this report and explicitly authorizes the next phase. Stage 3/4 remained locked throughout this run.

## Owner summary

The dedicated account is local-only and non-root, with only CRUD on the two escaped synthetic schema namespaces. The harness passed its fresh and upgrade paths plus existing workflow coverage and all three requested race checks. Run cleanup left zero synthetic schemas; grant and application privilege snapshots matched the post-provision baseline. Historical privileges were preserved. Await owner acceptance before Phase 06.4B.
