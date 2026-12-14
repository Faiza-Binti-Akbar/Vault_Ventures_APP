# Database migrations

This directory contains reviewed candidate, versioned MySQL migrations. Creating a
migration file does not authorize executing it. The API runner requires the explicit
`ALLOW_MIGRATIONS=true` process gate and records filename version plus SHA-256 checksum
in `schema_migrations` so an applied file is never silently rerun or edited.

## Naming and ordering

- After the schema and migration tooling are explicitly approved, name files with an immutable UTC timestamp followed by a short lower-snake-case description, for example `20261119143000_create_example_table.sql`.
- Apply migrations in ascending filename order. Never rename or reorder a migration after it has been shared or applied.
- Keep each migration focused on one coherent database change. Do not mix seed data or unrelated domains into a schema migration.
- The local runner prints every applied or already-applied version. A changed checksum
  for an applied migration fails closed.
- MySQL DDL may commit implicitly. A partial DDL failure requires inspection and a new
  reviewed forward migration; the runner does not pretend it can roll DDL back.

## Rollback policy

The default runner skips execution of `20261128120100_participant_profile_demo_catalog.sql` while still checking its checksum if already recorded. Explicit demo execution requires both `ALLOW_MIGRATIONS=true` and a process-local `ALLOW_DEMO_PROFILE_CATALOG=true`, and targets only `127.0.0.1:3307/vault_ventures_mobile`. This matches the existing local demo legal-seed target. Keep the demo flag out of environment files. The catalog schema and Founder industry FK do not require demo rows.

- Production migrations are forward-only. Correct an applied migration with a new reviewed migration; never edit or delete migration history.
- A rollback must be designed and reviewed separately before a deployment when safe reversal is possible.
- Never run automatic database creation, dropping, destructive rollback, or migration execution from application startup.
- Backups, restoration, MySQL version, hosting, and migration tooling remain subject to explicit project decisions.

## Shared ownership

- Alvi coordinates the shared database foundation, cross-module integration, migration ordering, and release coordination.
- Faiza owns migrations for the complete Web Admin and Deal Manager modules, including their backend and database work.
- Alvi owns migrations for all other modules.
- Breaking shared schema or contract changes require joint review by Alvi and Faiza. Compatible forward-only Participant migrations on Alvi's local development database have standing authorization. Production, Admin and Deal Manager execution require their own authorization.

**Approved Participant execution, 2026-11-29.** Alvi and Faiza agreed to Mobile-first development. Alvi owns Participant implementation and may run compatible, non-breaking forward-only Participant migrations on his local development database without per-batch joint review. Faiza synchronizes published changes and adapts Admin against the same canonical schema and migration history. Breaking shared changes still require joint review. Applied migrations and checksums remain immutable. The owner specifically authorized the six Participant Profile migrations at checkpoint `2f0402f73a8ec053b9470052984e681eb2fe3603`, including explicit demo catalog opt-in, for `127.0.0.1:3307/vault_ventures_mobile` on MariaDB 10.4.32. This scoped approval leaves wider G-10 / DEC-055 and unrelated decisions pending.
- Migration authors must identify affected modules and coordinate dependent application changes. Ownership does not permit either developer to silently resolve a pending product or schema decision.

## Participant and Admin integration review

Bases: Participant M01–M04 at `ea6b6f5ff18a0882857e2c2f59dad369d239d924` and Faiza's Admin snapshot `955bf377660925f7925b9b2cf11e6b0ee85a75a6`. The snapshots contain identical M01–M04 and runner files. The Admin account and persistence SQL drafts are outside this directory and do not add runner entries.

Execution order. The Participant local Profile batch is approved above. The Admin sequence remains a candidate for joint review:

1. Verify M01 → M02 → M03 → M04 and their history/checksums. An existing database with those migrations already applied must retain that history.
2. Apply the Participant Profile sequence: `20261128120000_participant_profile_catalog_schema` → optional, separately authorized `20261128120100_participant_profile_demo_catalog` → `20261128120200_participant_profile_photos` → `20261128120300_participant_active_role` → `20261128120400_participant_profile_m04_corrections` → `20261129120000_founder_experience_industry`. The final migration adds a nullable Founder-experience industry relationship. New Founder experience writes require an active industry catalog entry.
3. Participant authentication follow-ons are additive and purpose-separated: `20261130120000_participant_email_otp` → `20261130130000_participant_password_recovery`. Verify both recorded checksums and the exact local target before running the opt-in migration command. Live delivery remains disabled.
4. Phase 05.1 adds only Participant discovery indexes: `20261213120000_business_discovery_indexes`. It does not add Admin moderation columns or enable publication. Validate its checksum and query plan on an isolated schema; no exploratory migration against the existing development database is authorized by this Phase 05.1 assignment.

Faiza's Step 18 handover at `7c2e930aa6b0380f4fc033738628776c84e49a61` confirms that the Admin adapters require the draft schemas in steps 3–5 below. Its nine tracked Participant SQL files match the shared pre-Step 3.9 sequence. The Founder industry migration depends on the catalog schema and M04, while its FK does not depend on the optional seed.
3. After approval and assignment of immutable filenames: DB-E003 Admin identity → DB-E053 audit plus grants → Admin factors and recovery → DB-E005 extension after M03 and DB-E003 → account suspension version and its transactional audit/revocation integration. Provisioning and emergency recovery have distinct human approvals.
4. DB-E017 protected file metadata → DB-E018 verification requests → DB-E019 evidence links and DB-E020 events. DB-E018/E020 depend on DB-E003 and M02; DB-E019 needs DB-E017 and DB-E018. Enable the combined verification workflow only when request, event, audit and authorized evidence paths are ready.
5. DB-E021 Business foundation, including a reviewed listing suspension field → listing version extension → DB-E026 moderation history, with DB-E003 and audit already available. This stage depends on separate Business and moderation decisions.

### Joint decisions still open

| Shared entity or boundary | Decision to record before execution |
| --- | --- |
| DB-E009 reference_list_entries | Adopt one registry, with unique `(list_code, value_code)`, stable code spelling, ordering, collation and active/retired semantics. Agree the five demo catalogs and ownership of shared values under BE-DEC-10. Admin consumers should reuse this registry. Agree how to keep demo seeds out of non-demo environments. |
| DB-E001 accounts and DB-E002 account_roles | Preserve Participant identity and unique account/role enrollment. Review nullable `active_role_id` (only current memberships of the same account, enforced on Participant requests) alongside separate Admin `admin_status_version`. Agree account-row locking before dependent rows, verification tier transitions, and status/version semantics. Keep DB-E003 Admin identity separate, and confirm explicit Admin email collation and provisioning. |
| DB-E005 auth_sessions | Decide G-03/G-05/OD-08/OD-11 and whether to extend M03 for opaque Admin sessions. If adopting the draft, require precisely one principal, validate nullable fields, unique hashes and CHECK/index support, keep Participant refresh replacement within the same owner/family, and keep Admin credential lookups, idle/absolute expiry, and revocation principal-scoped. The M03 self-FK alone does not enforce same owner/family. |
| Participant suspension, revocation and restoration | Approve one account-first locking and concurrency contract shared with Participant session creation/rotation. Update status/version, revoke only the target account's unrevoked Participant sessions, and append audit in one transaction. Restoration leaves revoked sessions revoked. Establish stable reason codes and verify login/refresh/suspend races before enabling Admin persistence. |
| DB-E018 verification_requests | Confirm Tier 1 statuses, row/version, reason exposure, UTC queue time and generated unique open key for pending/more-information per account/tier. Resolve resubmission after rejection (AD-DEC-02), reasons (AD-DEC-05), protected evidence (OD-05), and inventory (OD-10). |
| DB-E020 verification_request_events | Confirm append-only actor XOR and treatment of any system actor, event transitions/reasons, and atomic account → request → event/audit ordering. Approving Tier 1, updating account tier and recording event/audit are one transaction. |
| DB-E026 business_moderation_actions | Confirm DB-E021 listing/suspension columns, listing row version, reason/action allowlist and post-publication visibility impact on discovery, interests and Deals. DEC-031 and OD-10 remain open; do not infer pre-publication approval. |
| DB-E053 audit_log_entries | Decide the draft's NOT NULL `target_type` versus the catalogue's nullable field, actor/target/public-reference mapping, explicit redaction allowlist, INSERT/SELECT-only writer/reader grants, viewer projection and retention/authorized purge (BE-DEC-14, AD-DEC-07). |
| Execution and evidence | Verify exact filenames/checksums, target database, engine/collation and constraint support, grants, schema/history and backup/restore readiness. Use the standing Participant local authority above where applicable. Breaking shared changes require joint review and scoped execution authorization. Inspect physical schema and ledger after partial DDL before any retry. |

The M04 forward correction replaces the two experience cascades with RESTRICT and widens five nullable BDT columns to DECIMAL(18,2). The API retains the previous narrower input limit for compatibility. CK-10 is enforced at the Participant API with a locked read and transactional validation of partial ranges, as allowed by DB-AC-023. A database CHECK for other writers would require agreement and an existing-data preflight. The Participant session patch scopes logout and family replay updates to Participant rows; shared suspension delivery and the DB-E005 extension remain approval items.

## Local MySQL connectivity check on Windows PowerShell

The connectivity check reads local environment values, opens the reusable pool, runs only `SELECT 1`, and closes the pool. It never creates or changes a database.

From the project root:

```powershell
Set-Location 'G:\Vault_Ventures_APP\services\api'
Copy-Item '.env.example' '.env'
notepad '.env'
npm install
npm run db:check
```

Replace every `DB_*` placeholder in `.env` with credentials for an already-created local database and least-privilege application user. Do not commit `.env`. The database and user must be created manually by an authorised operator; this project does not create them automatically.

If PowerShell blocks `npm.ps1` under the local execution policy, use the Windows command shim without changing policy:

```powershell
npm.cmd install
npm.cmd run db:check
```

The expected success message is `MySQL connectivity check passed: SELECT 1 returned 1.` A failure exits with a non-zero status and does not imply that a database should be created automatically.

Phase 05.1 adds forward-only migrations `20261213120000_business_discovery_indexes.sql` and `20261213121000_matching_profile_alignment.sql`. The latter adds nullable, constrained Professional experience/commitment and Investor involvement preference fields; it does not transform existing profile data or investor types. Validate both in an isolated schema and in version order before any target-specific application.

Phase 05.2 adds forward-only `20261214120000_participant_matching_foundation.sql`: immutable private submission matching inputs, explicit-publication-event-bound immutable projections, and append-only Participant consent events. Projection materialization validates the latest approved submission and current Founder-authored publish event; it does not create or bypass publication. It does not alter `business-teaser-v1`, add Admin moderation fields, or grant production matching access. Projection-backed recommendations are exercised only in the strictly gated synthetic isolated integration mode; production stays fail-closed until the shared Admin publication, moderation and revocation contract is integrated and authorized. Validate the migration on a random local QA schema only; never apply it to the existing development schema for exploratory testing.

`20261214130000_participant_discovery_bookmarks.sql` adds the Phase 05.3 independent discovery-consent ledger and role-owned bookmark table. Apply only after the prior Phase 05.2 migration in an isolated schema for upgrade/fresh-schema checks. The consent ledger does not change existing Phase 05.2 grants. No development database reset or migration is authorized for phase testing.
