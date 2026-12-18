# Phase 06.4A-Fix — QA Harness Safety Report

**Status:** Corrective source changes and mock checks complete; real MariaDB integration remains blocked pending owner authorization and a provisioned non-root test identity. Phase 06.4B was not started.

## Summary and confirmed cause

The source path in `services/api/test/relationships.integration.test.js` selected a local root setup connection when `PARTICIPANT_RELATIONSHIP_QA_LOCAL_ROOT=true`, created a random `vault_relationship_qa_<12 hex>` schema, then executed `GRANT ALL PRIVILEGES ON <schema>.* TO <DB_USER>@localhost`. It repeated the grant for `vault_relationship_upgrade_<12 hex>`. The test changed the administrative connection to each schema for migration and fixture operations; the Participant API pool separately used `DB_USER` and the temporary `DB_NAME`, so the grant was intended to let that runtime identity reach the synthetic schema. The exact account permissions before those runs were not captured, so whether those grants were strictly necessary for that particular account is unverified.

MariaDB schema deletion does not remove separately stored schema-level privilege entries. The harness dropped temporary schemas but had no privilege cleanup, leaving matching rows in `mysql.db`. This explains the reported accumulation; it is not evidence of corruption or compromise.

The earlier Phase 06.4A report records 69 matching grant rows: 13 attributed to that task, 4 upgrade rows attributed to successful runs, and 52 unattributed rows because there was no pre-run baseline. It reported zero matching schemas and no grant for `vault_ventures_mobile`. These are historical observations, not a current inventory or authorization to remove anything.

## Alternatives considered

- **Repeat per-schema GRANT and rely on database cleanup:** rejected; schema drops left persistent privilege rows.
- **Run the Participant API as root:** rejected; it violates the application/runtime privilege boundary and hides whether the normal DB identity is safely scoped.
- **Use the explicit administrative connection for schema DDL/migrations/triggers/cleanup, with a separate non-root fixture/API identity:** selected. Its QA access must already be narrowly scoped and inspectable. The harness creates no users or grants and aborts before schema creation if prerequisites are absent.
- **Create an ephemeral user and revoke/drop it after each run:** deferred; user/grant mutations are prohibited here and require a separately approved identity lifecycle and failure-recovery procedure.

## Corrective strategy and code

`services/api/test/helpers/relationship-qa-safety.js` now provides pure guards for explicit test activation, an explicit database-write opt-in, `NODE_ENV=test`, the exact local `127.0.0.1:3307` endpoint, the expected protected baseline schema, a non-root Participant DB identity, exact random schema names, and per-run ownership. It rejects an existing name before creation and records ownership only after the create call succeeds.

Before any schema write, the harness opens a non-root runtime probe and inspects its own `SHOW GRANTS` output in memory. It requires pre-existing, escaped-prefix scopes for QA and upgrade schemas with only `SELECT`, `INSERT`, `UPDATE`, and `DELETE`; it rejects root/global runtime rights, unrelated schema scopes, uninspectable grant forms and missing permissions. No grant SQL is issued. The explicitly selected local administrative connection handles schema setup, migrations, temporary failure-injection triggers and cleanup. A separate non-root `DB_USER` connection handles synthetic fixture DML, and the Participant API pool also remains configured from `DB_USER`; neither is changed to root. If a suitable identity is not already provisioned, the harness aborts before `CREATE DATABASE`.

The harness snapshots matching schemas, matching `mysql.db` rows and the `vault_ventures_mobile` grant rows before setup. It checks that snapshot after cleanup. Inventory rows remain in memory and diagnostics report counts only. Any unexpected grant change causes a truthful verification failure; the harness never removes a grant. Exact-prefix inventory uses `LEFT` rather than SQL `LIKE`, because underscores in `LIKE` are wildcards.

Cleanup now drops only syntactically valid schemas held in the current run's ownership set, without wildcard deletion or `IF EXISTS`. It collects all cleanup/verification errors and reports them as an `AggregateError`, preserving the original test assertion/setup failure. Baseline resources are never adopted or removed. A hard process termination can bypass handlers. If a connection is lost after MariaDB may have completed `CREATE DATABASE` but before success is confirmed, the schema is deliberately not adopted or deleted without proof of ownership; operator inspection may then be needed.

## Inventory and evidence labels

| Evidence | Result | Classification |
|---|---|---|
| Application-authenticated connection and `SELECT 1` | Successful | Independently read-only verified |
| Matching QA/upgrade schemas | 0 visible using exact-prefix filters in the current read-only inventory | Independently read-only verified; the query user can see the filtered `information_schema` result |
| Matching `mysql.db` grants | Query denied for the application DB identity | Unverified current count; no privilege elevation attempted |
| `vault_ventures_mobile` privilege boundary | Same metadata denial | Unverified now; prior report said no grant was issued for it |
| Historical grant counts | 69 total / 13 QA + 4 upgrade attributed / 52 unattributed | Previously reported evidence only; no baseline existed |
| Grant/schema side effects from this corrective task | No DB-writing command was run | Source/process evidence; current grant preservation could not be independently compared |

The read-only schema inventory used the actual harness prefixes `vault_relationship_qa_` and `vault_relationship_upgrade_`. No passwords, full grant rows or account identifiers were printed. Read-only checks were performed using the existing application DB identity; metadata denial was not bypassed.

The compact read-only SQL was:

```sql
SELECT 1;
SELECT COUNT(*) FROM information_schema.SCHEMATA
WHERE LEFT(SCHEMA_NAME, CHAR_LENGTH('vault_relationship_qa_'))='vault_relationship_qa_'
   OR LEFT(SCHEMA_NAME, CHAR_LENGTH('vault_relationship_upgrade_'))='vault_relationship_upgrade_';
SELECT COUNT(*) FROM mysql.db
WHERE LEFT(Db, CHAR_LENGTH('vault_relationship_qa_'))='vault_relationship_qa_'
   OR LEFT(Db, CHAR_LENGTH('vault_relationship_upgrade_'))='vault_relationship_upgrade_'
   OR Db='vault_ventures_mobile';
```

The first two returned successfully; the `mysql.db` query was denied.

## Changed files

- `services/api/test/relationships.integration.test.js` — removed both automatic schema-scoped grants; added pre-write guards, read-only baselines, exact ownership registration, bounded cleanup and post-run inventory comparison.
- `services/api/test/helpers/relationship-qa-safety.js` — added pure safety, privilege-scope, ownership, cleanup and inventory comparison helpers.
- `services/api/test/relationship-qa-safety.test.js` — added mock/pure coverage for target rejection, unsafe runtime identity, missing/broad grants, pre-existing schema protection, current-run cleanup, cleanup failure, inventory deltas and static absence of privilege mutation SQL.
- `docs/phases/PHASE_06_4A_FIX_QA_HARNESS_SAFETY_REPORT.md` — this report.

All other pre-existing Phase 06 working-tree changes were preserved.

## Verification performed

From `services/api`:

```powershell
node --check test/relationships.integration.test.js
node --check test/helpers/relationship-qa-safety.js
node --check test/relationship-qa-safety.test.js
node --test test/relationship-qa-safety.test.js
```

All three syntax checks passed. Pure/mock tests passed **6/6**. An inline Node trailing-whitespace scan over the four listed changed files passed. From the repository root, `git -c safe.directory=G:/Vault_Ventures_APP diff --check` passed; Git emitted only existing LF-to-CRLF working-copy warnings for unrelated pre-existing modified files. No real MariaDB relationship integration test, migration, DDL, seed, grant operation, cleanup operation, or application-data write was run.

## Owner decisions and remaining verification

1. **Test identity and operation scope:** approve or provide a dedicated non-root QA DB identity whose existing grants are limited to the exact escaped QA/upgrade prefixes and CRUD rights, plus the separate local administrative setup identity. Confirm MariaDB 10.4 renders those escaped scopes in `SHOW GRANTS` in the form the fail-closed parser expects; this was pure-tested but not checked against MariaDB output. The application-schema access row is left untouched. The owner must choose the approved provisioning and eventual deprovisioning procedure; this task performed neither.
2. **Future database-writing run:** separately authorize a MariaDB integration execution after reviewing the corrected harness and confirming the identity, local endpoint, privileges and cleanup procedure. The extra write opt-in is a technical gate, not authorization by itself.
3. **Existing grant rows:** any cleanup requires a separate explicit, reviewed owner procedure. The old 69-row snapshot includes unattributed entries, current metadata is denied, and no row has been altered.
4. **Remaining run limitations:** repeat a focused isolated integration execution only after authorization; capture readable baseline/post-run schema and grant snapshots; verify the non-root API path, migration/fixture behavior, cleanup and failure paths. The mock suite cannot establish MariaDB operational behavior.
5. **Deferred NDA concurrency checks:** initiation versus Connection closure; acceptance versus Connection closure; acceptance versus Stage 2 revocation. No real DB race verification was performed here.
6. **Phase 06.4B:** not ready to start until owner review resolves the test identity/operation gate and Phase 06.4A acceptance conditions. No Stage 3/4 or NDA lifecycle behavior was changed.

## Provisional ratings for affected categories

Scores are source/mock estimates only. They do not establish operational safety; no authorized real run has verified the new harness.

| Category | Before | After | Evidence and limitation |
|---|---:|---:|---|
| QA harness safety | 2.0 | 8.0 | Automatic grants removed; pre-write gates and static/mock checks. Real execution pending. |
| Database isolation | 4.0 | 8.0 | Exact local target, protected baseline and random-name ownership checks. Database run pending. |
| Privilege management design | 1.0 | 8.0 | No automatic privilege mutation; read-only scope gate and inventory. Current grant metadata unavailable. |
| Failure-path handling | 3.0 | 7.5 | Cleanup errors aggregated and pre-existing resources excluded; MariaDB failure behavior unverified. |
| Resource cleanup design | 3.0 | 8.0 | Current-run-only exact drops and baseline comparison; force termination/ambiguous create response remain limitations. |
| Code quality | 5.0 | 7.5 | Small helper module and targeted tests; no real harness run. |
| Lightweight testing evidence | 1.0 | 8.0 | 6/6 pure/mock cases; no MariaDB integration evidence for this correction. |

**Owner handoff:** the accumulation cause is confirmed and future automatic grant creation is removed. The current matching grant count and application grant boundary remain unverified through the available DB identity. Existing rows remain untouched. Review the identity/authorization requirements and this report before a separately authorized MariaDB run. Stop here; Phase 06.4B has not begun.
