# Phase 06.4A — NDA Foundation & Bilateral Acceptance

**Implementation report — 2026-12-17**

## 1. Executive summary

Implemented the Phase 06.4A Participant NDA technical foundation: Founder-controlled Connection-scoped requests, exact version/content digest binding, separate immutable acceptance by each exact account-role party, aggregate bilateral state, terminal pending decline, Founder re-request after decline, bounded party-only history, and minimal Founder/viewer mobile screens.

The existing `legal_document_versions` entity is reused. It has no authoritative NDA approval provenance, and no approved production NDA text/version was supplied. No production or ordinary-development agreement is active. Only marked synthetic non-legal content can exercise the flow inside the isolated Phase 06 MariaDB QA harness. Production remains fail closed. Bilateral acceptance leaves Stage 3, Stage 4 and protected documents locked.

**Readiness:** the technical foundation is ready for owner review under synthetic verification. Production readiness is blocked by the approved NDA text/version and approval provenance, genuine Admin publication integration, and the unresolved Tier 1 timing policy. Phase 06.4B has not started.

## 2. Exact approved scope and recorded decisions

The owner-scoped rules recorded in `DECISIONS 2_REV6.md` and the Phase 06 contract are limited to Phase 06.4A:

- Only the owning Founder account-role may initiate for its exact Business-specific active Connection.
- Initiation requires current eligible Business publication, a current explicit Stage 2 grant for the exact audience projection, and an eligible immutable agreement version.
- Founder and exact Investor/Professional viewer separately accept the same request, agreement version and canonical content digest. Review, request creation, Interest, Stage 2 grant and scrolling do not accept.
- Either exact party may terminally decline a pending request; any earlier one-sided acceptance remains preserved.
- After decline, only the Founder may create a separate request. It has a new identity and no inherited acceptances.
- Closure blocks new request, re-request and further acceptance; closure does not itself legally cancel an accepted NDA. A pending request can still be declined after closure.
- No arbitrary expiry, legal termination, acceptance withdrawal after bilateral acceptance, automatic version migration or accepted-version replacement is introduced.
- NDA technical acceptance does not activate Stage 3/4.

The exact existing requirement references verified are FEAT-017; DIS-005..008; BE-DIS-003, BE-DIS-007 and BE-DIS-008; BE-VER-007; ROL-004/005; DB-E007/038; and API-E-049. BE-VER-007 / DEC-016 does not settle whether Tier 1 is required before NDA initiation or each acceptance. No new production prerequisite was inferred: that non-test activation branch remains gated. Synthetic test participants exercise the otherwise unresolved action path. No additional Founder Tier 1 requirement was added.

DEC-016, DEC-017, DEC-031, G-08 / DEC-043 and all other unrelated Decision Register statuses remain unchanged. No Admin legal-agreement manager was introduced.

## 3. Reused infrastructure and current boundaries

- Reused `legal_document_versions` (`DB-E007`) rather than adding a second legal catalogue. Existing fields provide type, version label, content, digest, effective and retired timestamps. The current entity does not establish authoritative NDA approval provenance; `BC-15` remains open.
- Reused `actorFor`, active-role/Connection authorization, `hasActiveBusinessRelationship`, current Business publication eligibility, Stage 2 authorization and `business-stage2-v1` integrity checks.
- Reused the existing Connection Detail, centralized theme, authenticated fetch, disclosure status/history, Expo Router navigation and focus/stale-response guards.
- No identity-verification flow, Stage 3/4 projection or grant, protected-file delivery, Deal, employment, or Faiza-owned module was changed.

## 4. Schema and agreement integrity

Forward-only migration `20261216183000_participant_nda_foundation` adds:

- `participant_nda_requests`: exact Connection, Business, Founder/viewer role, legal version, digest and immutable content snapshot; Stage 2 grant-event/projection/publication provenance; request state/revision; and a unique generated pending-request key per Connection.
- `participant_nda_acceptances`: one immutable acceptance per request/account-role, bound to the exact version/digest and server timestamp.
- `participant_nda_events`: append-only request, individual acceptance, bilateral completion and decline evidence with actor, revision, agreement and relationship provenance.
- A composite Stage 2 grant-event provenance key used by NDA request FKs.

Restrictive FKs and indexes enforce exact Connection/party and provenance identity, prevent duplicate per-party acceptance and bound history reads. Triggers prevent acceptance/event update or delete, request deletion or identity/provenance mutation, invalid request transitions, and update/delete of a referenced legal version. No historical NDA request or acceptance is backfilled.

The server hashes the exact UTF-8 agreement content using SHA-256 and verifies the stored catalogue digest before use. The request stores an immutable content snapshot and digest. The client can only echo the displayed version/digest for confirmation; client text or approval claims are never trusted.

The only test agreement begins with `SYNTHETIC NON-LEGAL TEST FIXTURE`, is non-empty and has a real server-verified digest. Eligibility additionally requires `NODE_ENV=test`, the NDA fixture switch, the existing relationship QA test switch and a `vault_relationship_qa_<12 hex>` schema name. No fixture is seeded into or read from `vault_ventures_mobile`.

## 5. Request lifecycle and idempotency

| Current state | Action | Result | Evidence |
|---|---|---|---|
| None | Owning Founder initiates with current prerequisites | New `pending`, revision 1 | One request-created event; no acceptance |
| Pending | Founder or viewer accepts first | Remains `pending` | One immutable exact-party acceptance and event |
| Pending with one acceptance | Other exact party accepts | `mutually_accepted` | Second acceptance, accepted event and bilateral completion event |
| Pending | Either exact party declines | Terminal `declined` | Decline event; earlier acceptance preserved |
| Declined | Owning Founder re-requests while current prerequisites hold | New request, `pending` | New identity/event; zero inherited acceptances |
| Mutually accepted | Initiation/replacement or decline | Conflict | Historical request and acceptances remain unchanged |
| Any pending | Connection closed, Stage 2 revoked, or source publication/projection changes | Further acceptance denied | Existing history retained; no automatic resumption/migration |

Same-party acceptance retries return the original acceptance outcome and timestamp without another row/event. Duplicate pending initiation is idempotent; the unique pending key and duplicate-key recovery return the existing request. Decline retries do not append duplicate events. Aggregate state is derived from exact acceptance rows within the transaction. Request revision and expected agreement version/digest reject stale actions.

## 6. Authorization, transaction and concurrency

Each write resolves the authenticated account and active role on the server. It locks the Connection before active-role revalidation, then the current Stage 2 authorization, and finally the NDA request; acceptance, request-state changes and their event writes commit together. This follows the lock order used by Connection closure and Stage 2 grant/revoke. The initial request-ID-to-Connection lookup is non-locking and is revalidated after Connection lock acquisition.

Synthetic tests verified concurrent duplicate initiation, concurrent first acceptances with stale-revision rejection, an accept-versus-decline race with one revision winner, same-party acceptance retry, and rollback when event persistence fails. No deadlock was observed in these selected scenarios. Initiation-versus-Connection-closure and acceptance-versus-closure/revocation race permutations were not independently stress-tested; no claim is made that every concurrency schedule is proven.

## 7. APIs

The scoped API contract amendment is in `docs/API_Contract.md`.

- `GET /api/v1/connections/{connectionId}/nda`
- `GET /api/v1/connections/{connectionId}/nda/requests?limit=1..50&cursor=...`
- `POST /api/v1/connections/{connectionId}/nda/requests` — Founder only; empty body.
- `GET /api/v1/nda/requests/{requestId}`
- `GET /api/v1/nda/requests/{requestId}/history?limit=1..50&cursor=...`
- `POST /api/v1/nda/requests/{requestId}/accept` — `{expectedRevision, expectedVersion, expectedAgreementDigest}`.
- `POST /api/v1/nda/requests/{requestId}/decline` — `{expectedRevision}`.

All routes authenticate, set `Cache-Control: private, no-store`, enforce exact party/account-role scope, avoid read-side writes and return bounded history. Outsiders receive an existence-hiding 404; invalid inputs/cursors receive 400; stale state/provenance receives 409; unavailable agreement/schema or production integration receives a truthful 503. GET never creates acceptance. No endpoint accepts a client-selected actor, request status, stage, legal content or legal approval state.

## 8. Mobile interfaces

- Founder Connection Detail now shows the exact Business/counterparty, Connection state, effective Stage, Stage 2 authorization, agreement availability, current request and per-party acceptance status. Founder-only initiation/re-request appears only when the server permits it. Paginated prior request summaries link to exact evidence.
- Investor/Professional Connection Detail shows the same server-authorized status and history without an initiation control.
- New NDA review screen shows the complete returned agreement, version/digest, exact party identity/role, separate acceptance state and actual event history. Acceptance requires an unselected explicit checkbox plus a confirmation dialog; decline is a separate confirmed action. Scrolling does not accept.
- Loading, errors and retry controls are present. Busy state blocks duplicate taps. Request/version changes clear the confirmation. Connection focus reloads clear previous sensitive content; stale responses are discarded. Agreement data is kept in component memory only.
- The UI always explains that technical bilateral acceptance does not unlock Stage 3/4 and is not a legal-enforceability determination. No global palette change was made.

## 9. Stage 3/4 and identity boundary

Stage 3/4 remain unavailable in the discovery and Connection Detail resolver even after synthetic bilateral acceptance. No protected Business projection or document API was added or enabled. Existing Stage 1/2 behavior is retained and is exercised by the consolidated regression harness.

The implementation does not duplicate verification services or create Tier 1 records. Because the accepted legal text is absent and non-test agreement eligibility is disabled, the unresolved BE-VER-007 / DEC-016 initiation/acceptance tier timing remains gated outside synthetic QA. ROL-005's viewer Tier 1 condition for eventual Stage 3 access remains applicable to later work.

## 10. Focused verification evidence

One consolidated MariaDB/API integration test passed on MariaDB `10.4.32-MariaDB`, isolated schema `vault_relationship_qa_1632f919c520`:

```powershell
$env:RUN_RELATIONSHIP_DB_TEST='true'
$env:PARTICIPANT_RELATIONSHIP_QA_LOCAL_ROOT='true'
node --test --test-force-exit --test-reporter=spec test/relationships.integration.test.js
```

Result: **1 test passed, 0 failed, 0 skipped**. The final test schema was `vault_relationship_qa_74c902f0172b` on MariaDB `10.4.32-MariaDB`. The test includes fresh migrations and a representative 06.3-to-06.4A upgrade preserving the prior Connection and creating zero NDA requests/acceptances. Named NDA assertions include missing/empty text, digest mismatch, request-without-acceptance, exact party access, separate acceptance, aggregate bilateral state, retry timestamp preservation, Founder and viewer decline, new request identity/no inherited acceptance, cross-role denial, Stage 2 revocation, stale request rejection, closure denial, bounded history, concurrent initiation/acceptance/decline, event-write rollback, referenced agreement immutability and Stage 3/4 denial. Existing Phase 06.1–06.3 assertions in that same test also ran; they are not counted as separate test cases.

Other checks:

- `npm.cmd run typecheck` in `apps/mobile`: passed.
- Focused ESLint on Connection Detail, NDA review and `relationshipApi.ts`: passed.
- `node --check` on changed API, migration runner, disclosure repository and integration test modules: passed.
- `git diff --check`: passed. Git emitted only existing LF-to-CRLF working-copy warnings.

Not run: device/native build, browser or assistive-technology testing, performance/load testing, full regression suite, Expo export or production integration. Mobile rendering/accessibility beyond source-level checks remains unverified. No migration, seeder or SQL was applied to the development schema `vault_ventures_mobile`.

**QA harness side effect:** using the existing local-root test harness caused its built-in schema-scoped `GRANT` statements for the 13 disposable QA schemas created during this turn and four upgrade schemas created by successful runs. The schemas were removed by the harness. A final read-only inventory found zero matching QA/upgrade schemas and 69 matching QA/upgrade grant rows overall, including 13 QA rows created by this turn's test runs and four upgrade rows created by successful runs. No baseline grant count was taken before testing, so 52 other matching grant rows cannot be attributed. The harness did not issue grants for `vault_ventures_mobile`. I did not revoke or edit any grant/system-table rows because the project preservation rule forbids grant changes. The unused schema-scoped entries remain for owner review.

## 11. Changed-file inventory

Phase 06.4A changes in this task:

- `apps/mobile/src/app/relationships/connections/[connectionId].tsx`
- `apps/mobile/src/app/relationships/nda/[requestId].tsx` (new)
- `apps/mobile/src/services/relationshipApi.ts`
- `database/migrations/20261216183000_participant_nda_foundation.sql` (new)
- `services/api/scripts/run-migrations.js`
- `services/api/src/app.js`
- `services/api/src/modules/disclosures/repository.js`
- `services/api/src/modules/nda/repository.js` (new)
- `services/api/src/modules/nda/routes.js` (new)
- `services/api/test/relationships.integration.test.js`
- `docs/API_Contract.md`
- `docs/Backend_Functional_Specification.md`
- `docs/DECISIONS 2_REV6.md`
- `docs/Database_Design.md`
- `docs/MOBILE_DEVELOPMENT_ROADMAP.md`
- `docs/Testing_Specification.md`
- `docs/Vault_Ventures_Mobile_Functional_Master_Specification_v2_1.md`
- `docs/phases/PHASE_06_CONNECTION_DISCLOSURE.md`
- This report.

Earlier Phase 06.1–06.3A modified and untracked files were preserved. No unrelated Phase 05/06 implementation, Faiza-owned module, legacy repository, user data or backup was removed or overwritten.

## 12. Evidence-based quality ratings

Ratings are provisional: backend/DB scores are based on focused source inspection and the single consolidated synthetic database/API test; mobile score is source-only. They are not production, device or legal opinions.

| Area | Rating / 10 | Evidence and limitation |
|---|---:|---|
| Feature completeness within approved 06.4A scope | 8.2 | Request, bilateral acceptance, decline/re-request, history and UI included; legal content/approval intentionally unavailable. |
| Functionality | 8.0 | Lifecycle and key conflict paths passed synthetic API assertions. |
| Mobile UI/UX | 7.2 | Theme-consistent, role-scoped screens and states; no device/rendering/accessibility exercise. |
| Backend architecture | 8.2 | Reuses relationship/disclosure services; bounded routes and explicit role authorization. |
| Database design | 8.5 | Exact composite provenance, uniqueness, restrictive FKs, immutable events and forward-only migration. |
| Security | 8.0 | Exact party scope, stale provenance checks, no-store GETs and fail-closed non-test content policy. |
| Privacy | 8.2 | Exact-role content isolation, existence-hiding errors and no sensitive local persistence. |
| Authorization correctness | 8.2 | Current role/Connection/publication/Stage 2 checks plus cross-role tests; production Admin integration absent. |
| Concurrency/data integrity | 7.4 | Representative race/retry/rollback checks; closure/revocation races not exhaustively tested. |
| Code quality | 7.7 | Reused established patterns and focused modules; runtime/operations remain unverified. |
| Testing | 7.1 | One consolidated integration test with named assertions and migration upgrade; no full suite/device tests. |
| Improvement over legacy NDA implementation | 8.7 | No hardcoded legal text, role collision, lost decline or overwritten acceptance; immutable version/digest and acceptance evidence. |
| Overall implementation | 7.9 | Strong synthetic technical foundation; production/legal/identity integration remains blocked. |

Actual performance, production readiness, legal approval and legal enforceability are **unverified**.

## 13. Final verdict and Phase 06.4B dependency

**Phase 06.4A: ready for owner review, conditionally accepted only as a technical foundation.** No production NDA is active. Before any non-test activation, the owner/legal authority must provide approved agreement text/version and an authoritative approval/effective-version process; genuine Business publication integration must be available; and the Tier 1 initiation/acceptance timing ambiguity under BE-VER-007 / DEC-016 must be resolved. No fabricated agreement or Admin approval was introduced.

**Phase 06.4B: not started.** It depends on this owner review and a separate explicit assignment. Stage 3/4 remain locked, protected documents remain inaccessible through NDA acceptance, and no Phase 06.4C work has started.

Branch remains `feature/alvi-profiles`; HEAD remains `44cf9fd75d190d504c1881d86d08225d7d342a38`. No staging, commit, push, merge, branch switch or persistent Git configuration change was performed.
