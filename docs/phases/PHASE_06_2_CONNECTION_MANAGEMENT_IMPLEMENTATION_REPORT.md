# Phase 06.2 — Connection Management Implementation Report

**Vault Ventures Mobile App · Participant module · 2026-12-16**  
**Scope:** Connection listing/detail/closure, lifecycle history, and extended Professional Application withdrawal. Phase 06.3 has not started.

## 1. Executive summary

Implemented the nine owner-approved Phase 06.2 decisions. Authorized participants can list, search, filter, inspect and close their own Connections. Connection closure is a revision-guarded transaction with immutable actor/state/timestamp/reason evidence; repeated and concurrent closes do not add duplicate events. Professional applicants can now withdraw from Applied, Under Review and Shortlisted, while original application data and event history remain intact.

The new forward-only migration backfills establishment history for Phase 06.1 Connections from their actual accepted Interest actor and stored connected timestamp. It normalizes legacy timestamps to UTC using the MariaDB session timezone and fails closed if accepted evidence or conversion is unavailable. The fresh migration and Phase 06.1-to-06.2 upgrade path were exercised in isolated synthetic MariaDB schemas only.

**Readiness verdict: ready for owner review and conditional Phase 06.2 acceptance; not production-ready.** Creation/acceptance still require genuine Admin publication eligibility and remain fail-closed in production. Authenticated termination actions (Connection close and applicant withdrawal) do not depend on a Business remaining published. Physical-device/runtime, broader regression and performance evidence remain pending.

## 2. Recorded scoped owner decisions

The Phase 06.2 assignment records D1–D9 in `docs/DECISIONS 2_REV6.md` and the Phase 06 contract amendment:

1. Either exact authorized party may close an active Connection; Founder must be the owning Business Founder role, counterparty the exact linked Investor/Professional role.
2. UI closure requires explicit confirmation.
3. Closure preserves all records, applications, documents and evidence.
4. Closed Connection denies future protected access through that relationship. Active status alone never grants Stage 2; explicit Founder approval remains required.
5. No reopening/reconnection, Interest re-expression, cooldown or automatic reconnection.
6. Optional reason is normalized, capped at 300 Unicode code points and visible only in authorized relationship detail.
7. Applicant may withdraw from Applied, Under Review or Shortlisted, but not after a terminal status.
8. Connection status is only Active or Closed.
9. Lifecycle history records actual actor, action, previous/current state and server timestamp.

DEC-017, DEC-016, DEC-031 and G-08/DEC-043 remain at their previous status. This work did not authorize disclosure stages, NDA, Deal, hiring or employment behavior.

## 3. Implemented functionality

- Connection lists support Active, Closed and All; Founder Business and counterparty-role filters; bounded search by Business/counterparty display name; stable descending-ID cursor pages of 1–20.
- Founder lists and detail are scoped to the selected Business and its current owning Founder role. Investor and Professional lists are scoped to their exact active account-role. Cross-party, cross-Business, outsider and cross-role requests return existence-hiding errors.
- Detail includes current status/revision, Business, authorized counterparty/role, UTC connected/closed times, originating accepted Interest reference, event history with actor identity, closure actor and optional reason. It exposes no Stage 2–4 fields.
- Either authorized party may close an active Connection. The server validates the active role and expected revision, locks the Connection, updates status/actor/UTC timestamp/reason, inserts the immutable event, and commits both together. A closed retry returns the current detail without changing evidence.
- Connection termination does not require current Business publication eligibility. It remains available in the synthetic production-mode check after the test Business becomes draft. New interest and recipient acceptance retain the Phase 06.1 publication gate.
- Application withdrawal is idempotent from Applied, Under Review and Shortlisted. Declined remains terminal; no reapplication or reopening is available. Application/Interest/Connection state changes are not coupled.

## 4. Remaining pending decisions

No Phase 06.2 scope decision remains open. DEC-017 still governs future re-expression/disclosure policy; DEC-016 phone/tier interpretation; DEC-031 Admin moderation/publication policy; G-08/DEC-043 Connection-to-Deal sequence. NDA content/expiry/revocation, exact Stage 2–4 field maps, protected-file authorization and additional disclosure requirements remain later-phase gates. None were resolved or implemented here.

## 5–7. Role workflows

### Founder

Select an owned Business, review that Business's active/closed/all Connections, search Business/participant names, filter Investor/Professional, inspect accepted-Interest provenance/history, and explicitly close a current active relationship. The Founder role must still own the Business. No other Business's records are merged into the selected context.

### Investor

View/search/filter only Connections attached to the current Investor account-role. Inspect actual lifecycle history and close an active relationship after explicit confirmation.

### Skilled Professional

View/search/filter only Connections attached to the current Professional account-role. Inspect/close only the exact role-scoped Connection. On Application detail, Withdraw is available in Applied, Under Review and Shortlisted; the record remains visible as Withdrawn with its original data/history.

## 8. Lifecycle transition matrices

### Connection

| Current state | Action | Next state | Actor | Result |
|---|---|---|---|---|
| No Connection | Accepted Interest | Active | Pending Interest recipient | Unique Connection and `connection_established` event in one transaction |
| Active | Close | Closed | Either exact party | Revision 1→2 and one `connection_closed` event |
| Closed | Retry close | Closed | Either authorized party | Idempotent current detail; no event/reason overwrite |
| Closed | Reopen/reconnect | — | Nobody | Unavailable; no route or transition |

Pending Interest is not a Connection. Declined/Withdrawn remain Interest states.

### Professional Application withdrawal

| Current state | Action | Next state | Actor |
|---|---|---|---|
| Applied | Withdraw | Withdrawn | Original Professional applicant |
| Under Review | Withdraw | Withdrawn | Original Professional applicant |
| Shortlisted | Withdraw | Withdrawn | Original Professional applicant |
| Declined | Withdraw | — | Rejected; terminal |
| Withdrawn | Retry withdrawal | Withdrawn | Idempotent 200; no duplicate event |
| Any terminal state | Reopen/resubmit | — | Unavailable |

Founder review/shortlist/decline transitions remain as previously approved. Concurrent review/decline and withdrawal serialize through the guarded row/revision transaction; the winner is preserved and an incompatible terminal action receives 409.

## 10. Mobile screens and navigation

- Extended the existing Relationships hub with Active/Closed/All filters, server-side search, Founder role filter and Load More cursor paging while retaining selected Business context.
- Connection detail now displays current state, accepted Interest reference, UTC timestamps, actual actor history, closure actor/reason, and a reason field capped at 300 characters. Active Connection closure requires a destructive confirmation dialog and shows accurate closed-state messaging.
- Application detail exposes applicant withdrawal in all three approved states and displays status actor identity.
- Interest history now shows its persisted actor identity. Existing centralized theme and navigation are reused; no palette or dashboard redesign was made.
- UI uses real API responses, retry/error/empty/loading states and suppresses stale requests through route/focus request tickets.

## 11. API endpoints and contracts

Contracts are recorded in `docs/API_Contract.md`.

- `GET /api/v1/connections?businessId&status&role&search&cursor&limit` — party-scoped read-only list. Founder requires an owned Business; others cannot pass `businessId`.
- `GET /api/v1/connections/{connectionId}` — party-scoped detail with actual history and provenance.
- `POST /api/v1/connections/{connectionId}/close` — `{ expectedRevision, reason? }`; 200 on committed close or idempotent closed replay, 400 invalid payload/reason, 404 nonparty, 409 stale/ineligible transition.
- `POST /api/v1/applications/{applicationId}/withdraw` — `{}`; 200 from Applied/Under Review/Shortlisted, idempotent 200 after withdrawal, 409 terminal/ineligible.

All endpoints retain private/no-store response headers. GET routes are read-only. The 06.2 migration ledger gates the relationship router.

## 12. Database migration and schema

Added `20261216153000_participant_connection_lifecycle.sql`; Phase 06.1 migration/checksum and existing rows are not edited or deleted. It adds `active|closed`, revision, closure timestamp/actor/reason, restrictive FK, state/reason checks, party/status paging indexes, and `participant_connection_events` with revision uniqueness and append-only UPDATE/DELETE guards.

Existing accepted Connections receive an establishment event from their actual accepted Interest event. Establishment actor is copied from the accepting Interest event; timestamp is the stored Connection creation timestamp normalized to UTC using the MariaDB session timezone. Strict SQL mode prevents zero-date coercion if timezone conversion or required evidence fails. This migration should only be applied where the current system timezone can be verified against the timezone used for historical `CURRENT_TIMESTAMP` data.

New Connection and lifecycle timestamps use `UTC_TIMESTAMP(3)`. API responses format the event-backed Connection timestamps with explicit `Z`. The application and Interest tables are not altered by the new migration.

## 13. Lifecycle history design

Only `connection_established` (revision 1) and `connection_closed` (revision 2) exist. Establishment event actor is the actual accepting role. Closure event actor/reason/time are written in the same transaction as the state update. Events are immutable and participant-scoped. Existing history is not repaired by GET; missing accepted Interest evidence causes migration failure for review.

Interest and Application details also return their existing persisted event actors. Application and Interest historical timestamps remain from the Phase 06.1 event source and are not rewritten by Phase 06.2.

## 14. Transaction and concurrency design

- Closure validates the caller, locks the Connection first to serialize bilateral attempts, then locks/revalidates the current account active-role and role row. This consistent lock order avoids opposing-party lock cycles. Expected revision and Active status are checked before update. Event insert failure rolls back the Connection update.
- Concurrent close produces one closed transition/event; the waiter receives the committed closed record idempotently.
- Application withdrawal locks/revalidates the active role and Application row, then uses a guarded status+revision update and event insert in one transaction. Concurrent terminal operations allow only one terminal event.
- Unique accepted-Interest Connection key and event revision constraints preserve Phase 06.1 mutual-acceptance invariants.

## 15. Authorization and privacy controls

The API derives active role/account from the authenticated session. Connection queries scope by exact role identity and Business; a Founder must remain the current owner. Caller-controlled IDs/search never broaden scope. Closure reason is excluded from Connection list/search/dashboard projections and returned only in party-authorized detail/event projections. No private budgets, contact details, matching inputs, storage identifiers or Stage 2+ Business data are selected.

Production creation/acceptance remains fail-closed for genuine Admin publication/eligibility integration. Close/withdraw are termination actions with exact-party/account/active-role checks and intentionally do not require a still-published Business. No fake Admin approval or undocumented Admin column was added.

## 16. Future disclosure eligibility contract

Exported `hasActiveBusinessRelationship(db, businessDbId, founderRoleId, viewerRoleId)` checks the exact Business/Founder/viewer role tuple, `status='active'` and active/nonremoved party roles/accounts. Closed returns false. This is necessary only—not sufficient—for future protected access. Phase 06.3 must separately require current eligible publication, exact role-specific projection, explicit Founder approval before Stage 2, applicable consent/tier/NDA and per-read authorization. This phase creates no disclosure row, stage event, NDA or document permission.

## 17. Query efficiency and pagination

List filters are applied after the participant/Business predicate; search input is NFKC-trimmed and capped at 80 code points. Results order by Connection ID descending with bounded 1–20 cursor pages. Party/status and Founder/Business/status composite indexes support list predicates. Counterparty and closure identities are joined in the page query; no per-result identity query is issued. Detail history is a bounded small event query. Performance latency was not benchmarked.

## 18. Changed file inventory

- `database/migrations/20261216153000_participant_connection_lifecycle.sql`
- `services/api/src/modules/relationships/applications.js`
- `services/api/src/modules/relationships/repository.js`
- `services/api/src/modules/relationships/routes.js`
- `services/api/test/relationships.integration.test.js`
- `apps/mobile/src/services/relationshipApi.ts`
- `apps/mobile/src/app/relationships/index.tsx`
- `apps/mobile/src/app/relationships/connections/[connectionId].tsx`
- `apps/mobile/src/app/relationships/applications/[applicationId].tsx`
- `apps/mobile/src/app/relationships/interests/[interestId].tsx`
- `docs/DECISIONS 2_REV6.md`
- `docs/phases/PHASE_06_CONNECTION_DISCLOSURE.md`
- `docs/API_Contract.md`
- `docs/Database_Design.md`
- `docs/MOBILE_DEVELOPMENT_ROADMAP.md`
- `docs/phases/PHASE_06_2_CONNECTION_MANAGEMENT_IMPLEMENTATION_REPORT.md`

Pre-existing uncommitted Phase 06.0/06.1 work, `Mobile_Development_Plan.zip`, `apps/mobile/dev-previews/`, and prior Phase 05/06 audit/planning artifacts were preserved.

## 19. Exact verification commands and results

| Command/check | Result |
|---|---|
| From `services/api`: `$env:RUN_RELATIONSHIP_DB_TEST='true'; $env:PARTICIPANT_RELATIONSHIP_QA_LOCAL_ROOT='true'; node --test test/relationships.integration.test.js` | **Passed**, 1 test; MariaDB 10.4.32; fresh and upgrade schemas, API routes and lifecycle cases. Each random QA schema was cleaned up. |
| From `services/api`: `node --check src/modules/relationships/policy.js; node --check src/modules/relationships/repository.js; node --check src/modules/relationships/applications.js; node --check src/modules/relationships/routes.js; node --check test/relationships.integration.test.js; node --check src/app.js` | **Passed** (exit 0). |
| From `apps/mobile`: `npm.cmd run typecheck` | **Passed** (`tsc --noEmit`, exit 0). |
| From `apps/mobile`: `npm.cmd run lint -- --no-warn-ignored` | **Passed** (full configured ESLint command, exit 0). |
| From `services/api`: `node --check src/modules/relationships/routes.js; node --check src/modules/relationships/repository.js; node --check src/modules/relationships/applications.js` | **Passed** (exit 0). |
| Focused synthetic API coverage | **Passed:** owner/party and role isolation, Business isolation, active/closed listing, search, role filters, cursor paging, 404 outsiders, stale revision and 301-character reason denial, Founder/Investor/Professional closure, explicit closure metadata, duplicate/concurrent close, production-mode termination after Business becomes draft, active relationship predicate revoked after close, GET read-only, immutable event UPDATE/DELETE rejection, and event-write-failure rollback. |
| Professional Application lifecycle coverage | **Passed:** withdrawal from Applied, Under Review and Shortlisted; duplicate idempotency; terminal decline/withdrawal behavior; simultaneous Founder decline/applicant withdrawal; actor/history and original application note preserved; no coupled Interest/Connection changes. |
| Migration evidence | **Passed:** synthetic fresh schema applied all migrations; separate schema applied all migrations through Phase 06.1, seeded existing accepted Connection/Application/history, then applied Phase 06.2 migration and verified UTC establishment backfill, actual accepted actor, status/revision initialization and unchanged application/history. |
| Development database | **Untouched:** no DDL, migration, seed, update or fixture write against `vault_ventures_mobile`. |
| Device/runtime/build/full regression/performance | **Not run:** excluded by the prompt's resource limits. |

The final run executed with `RUN_RELATIONSHIP_DB_TEST=true` and `PARTICIPANT_RELATIONSHIP_QA_LOCAL_ROOT=true`: **1 passed, 0 failed, 0 skipped**, MariaDB 10.4.32, synthetic schema `vault_relationship_qa_14bb72940d2d`, cleaned up by the harness. An invocation without the explicit test-enable flag was skipped by design; it performed no database actions. The first concurrency run exposed a bilateral lock-order deadlock; closure locking was reordered and the consolidated test passed afterwards. The upgrade run also exposed a timezone conversion returning NULL when using `@@system_time_zone`; it now uses the verified MariaDB session timezone, and strict SQL mode makes failed conversion abort instead of inserting a zero date. Final mobile typecheck, configured lint and backend syntax checks all passed.

## 20–21. Isolated database and development DB preservation

The harness created only random `vault_relationship_qa_*` / `vault_relationship_upgrade_*` schemas on local MariaDB 10.4.32. Fresh install and Phase 06.1 upgrade were both verified; schemas were removed by the harness cleanup. Live `vault_ventures_mobile` remained at its preexisting migration ledger; this work did not run migrations there. A synthetic migration does not establish production readiness.

## 22–23. Production and UI/runtime limitations

Genuine Admin approval/publication/moderation/suspension/revocation integration is still external. Production Interest creation and acceptance remain locked. Termination does not create new relationships and is authorized from the session plus exact relationship party, so it remains available when Business publication is unavailable. Production deployment still requires shared auth/operational review.

Mobile screens passed source/type/lint checks only. No physical device, Expo runtime, browser automation, accessibility audit, native build or screenshot verification was performed. Performance has no measured latency evidence.

## 24–25. Legacy improvement and deferred behavior

Compared with the supplied static legacy audit (not re-run), Phase 06.2 adds persistent active/closed states, role/Business-scoped closure, explicit confirmation/reason, immutable actor history, revision/transaction concurrency protection, truthful list status, preserved history, real Application withdrawal from approved in-review states, and closed-relationship protection for future access. It does not copy the legacy four-stage disclosure/NDA behavior. This is a source/contract comparison, not a new independent legacy audit.

Deferred: reconnection/re-expression/cooldown, disclosure stages 2–4, NDA, protected-document viewing, hiring/interview/offer/employment, Team membership, Deal creation/negotiation, dashboard redesign/counts, and any Phase 06.3 implementation.

## 26. Git state and preservation

Read-only checks used `git -c safe.directory=G:/Vault_Ventures_APP`; no persistent Git setting or Git data was modified. Branch remains `feature/alvi-profiles`; HEAD remains `44cf9fd75d190d504c1881d86d08225d7d342a38`. No staging, commit, push, merge, branch switch or history rewrite occurred. Existing untracked files listed above remain preserved. `git diff --check` is run as the final whitespace check; Git may report the repository's existing LF-to-CRLF normalization notices.

## 27. Phase 06.2 acceptance readiness

**Ready for owner review and conditional acceptance of the tested Phase 06.2 scope; not production-ready.** Synthetic database/API coverage passed for new lifecycle paths and Phase 06.1 behavior remained exercised. Await owner screen review and explicit acceptance. Stop at Phase 06.2; do not begin Phase 06.3 without new explicit assignment.

## Evidence-based quality ratings

| Area | Rating | Basis and limit |
|---|---:|---|
| Feature completeness | 9/10 | All approved Phase 06.2 policy paths implemented; production Admin and device/release integration remain. |
| Functionality | 8.5/10 | Focused real-MariaDB/API lifecycle and migration tests passed; no production Admin lifecycle. |
| Mobile UI/UX | 7.5/10 (structural) | Functional screens/state controls present; Expo/device rendering and accessibility are unverified. |
| Backend architecture | 8.5/10 | Role-scoped services, bounded reads, guarded transactions, no GET writes; full independent review pending. |
| Database design | 8.5/10 | Forward migration, UTC lifecycle events, restrictive constraints, immutable history; timezone must be confirmed per deployment. |
| Security | 8.5/10 | Synthetic outsider/cross-role/Business, production termination boundary, revision and history rollback cases pass; no penetration review. |
| Privacy | 8/10 | Search and reason remain participant-scoped/minimized; no separate privacy review. |
| Concurrency/data integrity | 9/10 | Bilateral close race, app race, duplicate retry and forced event rollback pass. |
| Performance | 7/10 provisional | Bounded indexed status/party pages and joined list projection; latency/pool/load not measured. |
| Code quality | 8/10 | Reuses Phase 06.1 entities; mobile typecheck, configured lint and focused backend syntax checks passed. |
| Testing | 9/10 focused | Fresh/upgrade MariaDB and API concurrency/security paths pass; no broad regression/device suite. |
| Improvement over legacy | 9/10 | Closes explicit lifecycle, privacy, role identity, history, and race gaps from supplied audit. |
| Overall | 8.3/10 provisional | Strong scoped behavior and synthetic evidence; production Admin, UI/runtime and operational acceptance remain. |
