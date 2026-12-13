# Phase 04.6 — Business Publishing, Lifecycle Management & Readiness UI

**Status: OWNER APPROVED with binding amendments, 2026-12-10.** Participant scope is owned by Alvi. Faiza owns the complete Web Admin and Deal Manager modules.

## Binding scoped owner amendments

These rules supersede conflicting proposal text below and authorize independent Participant implementation:

- Submission/publication require verified email plus the five required Business fields. Tier 1 and Readiness are not gates.
- Mandatory genuine Admin review precedes a separate explicit Founder publication action. Preserve withdrawal, rejection, correction, resubmission and unpublish.
- Genuine submissions may remain pending while Admin integration is unavailable. Explain this limitation. Approval/publication stay disabled until Faiza's authorized integration exists. Admin availability is not a submission precondition.
- Existing `revision` remains the resource concurrency token. Separate `content_revision` and `lifecycle_revision` bind semantic content and transitions respectively. Snapshots bind content revision. Navigation/checkpoints change neither; semantic content including media associations follows editing restrictions and approval invalidation. Resource revision checks remain enforced.
- Snapshot contents, hash, source content revision and identity are immutable. Only authorized submission status transitions may change submission state; decisions/events are append-only.
- Preview the exact intended public text before submission. Exclude private funding, skills, Readiness answers, Logo, Cover and protected documents. OD-05, OD-10 and G-09/DEC-006 remain pending beyond this scope.
- Complete Readiness browser verification with actual checkpoint/API/save/guard evidence; preserve assertions and timeouts.
- Use modular validation, service, repository, projection and routing responsibilities and preserve security/concurrency protections.

## 1. Recommendation and decision summary

Adopt **mandatory Admin review before public publication**. Keep a Business private until a submitted immutable snapshot is approved, then require a separate explicit Founder publication action. Admin approval is bound to the exact snapshot and does not publish automatically. Allow a Founder to withdraw a pending submission; allow an owner to unpublish a currently published listing. Reject an Admin review with a required reason; permit correction and a new submission. Do not allow editing while a submission is pending. Editing an approved draft invalidates approval and returns it to draft. Unpublish returns to an approved, owner-private state, so a later publication action can reuse the same approved snapshot only if the current revision still matches.

This is the safest practical recommendation because it provides a real Founder workflow, ensures every public listing has an authorized human decision, and preserves a separate publication control. It does not infer verification, investor terms, readiness thresholds, or file disclosure policy.

| Open decision | Recommended option | Rationale | Alternatives and consequence |
|---|---|---|---|
| DEC-031: pre-publication review | Admin approval required before publication; separate Founder publish action | Prevents public visibility before an authorized review and avoids equating submission with publication | Founder self-publish after validation is faster but lacks moderation authority; implicit publication on approval conflates review with public release |
| DEC-031: rejection | Admin rejects with mandatory human-readable reason; Founder may edit and resubmit as a new immutable submission | Gives actionable feedback and preserves a complete review trail | Reject without reason gives no correction path; editing the old submission destroys review integrity |
| DEC-031: pending edits/withdrawal | Lock Business content while pending; allow Founder withdrawal, returning to draft | Prevents review of a moving target; withdrawal avoids forcing an unwanted review | Allow edits while pending requires snapshot/re-review rules and risks approval confusion; prohibit withdrawal leaves a stuck request |
| DEC-031: approved edits/unpublish | Content edit invalidates approval and returns to draft; owner may unpublish; republish requires a still-current approved revision | Ensures public data always matches the reviewed version | Preserve publication across material edits risks unreviewed content; Admin-only unpublish removes owner control |
| Publication eligibility | Require named identity/context fields only (below); no score, readiness, funding ask, skills, media, email verification or Tier 1 gate | These requirements are not approved as publication conditions; no threshold is inferred | Adding any gate needs an explicit decision and corresponding evidence source |
| Public projection while OD-05 pending | Expose only text fields in a fixed teaser projection; never expose any media or document metadata/content | Current file storage and sharing protections are pending; safest useful preview remains possible | Publishing uploaded media or Public-tagged documents assumes unresolved OD-05 policy |
| G-09 / DEC-006 | Keep investment type and return terms absent; show no inferred default and no “both” selection | DEC-006 is pending and legacy behavior is not authority | Adding Business- or Deal-level terms requires a separate decision and contract |
| Admin integration | Require genuine Admin-authenticated review action in Faiza-owned Admin client and shared backend; no Participant substitute | OD-03 approves separate Admin and says Admin never publicly self-registers; exact inventory OD-10 is pending | Until endpoint and client exist, submission may be stored as pending but approval/publication remain unavailable |

## 2. Requirement reconciliation and current interfaces

Relevant sources: MPS BIZ-001…012 (especially BIZ-003-B and BIZ-008-B), FEAT-009/010/030; Backend BE-BIZ-001…012; DB-E021…026; API-E-019…027 and API-E-102; TS-TC-026…028; AC-024/025 and disclosure controls. BIZ-008-B is R2; it does not authorize an R1 investment-terms or financial-reporting feature. AC-024 requires server-side refusal for a not-ready publication, but does not define the readiness fields or make Readiness score a gate.

`DEC-031` and `G-09 / DEC-006` remain PENDING in Decision Register REV6. `OD-05` and `OD-10` also remain PENDING. OD-03 approves a separate Web Admin and minimum R1 Admin capability in principle, including Tier 1 identity review, but not Business moderation specifically. Admin specification ADC-12 explicitly leaves Business approval open under DEC-031/OD-10. API-E-102 is a conditional listing moderation action (flag/suspend/restore), not a submission-review endpoint. Current Participant schema constrains Business status to `draft`; no lifecycle event or immutable submission table exists. Current Participant API has private draft create/read/edit and protected-file routes, but no submit, review, publish, unpublish or history endpoint. No Business review endpoint is established by the inspected contracts. Do not claim an Admin route exists based on the API catalogue.

The current Business wizard has seven steps and persists owner-only drafts. Its Review step is not a publication authorization. Readiness r1 is a separate Founder-reported planning assessment; it cannot determine eligibility or imply verification, funding likelihood or approval.

## 3. Publication eligibility

Eligibility is evaluated against the persisted Business row in the submission transaction. The proposed required fields are deliberately limited to existing sourced identity/context fields:

| Field | Requirement |
|---|---|
| `businessName` | Non-empty after trim; existing maximum 160 characters |
| `description` | Non-empty after trim; existing maximum 5,000 characters |
| `industry` | Active shared catalogue entry |
| `businessStage` | Active shared catalogue entry |
| `location` | Non-empty after trim; existing maximum 160 characters |

No other Business field is required by this proposal. In particular, Business Model, Market/Competition, Team Capability, Funding Requirement, traction, skill requirements, funding target/purpose, Logo, Cover, documents, email verification, identity tier, profile completion and Readiness are not eligibility gates. Readiness may be displayed privately with current/stale/incomplete state, but never supplies a publication threshold. Business stage uses the selected catalogue value only; every active stage follows the same eligibility rule unless a later approved decision says otherwise. A missing/inactive catalogue value blocks submission with a field error.

Private and unavailable documents have no effect on eligibility and are omitted from preview. Stage tags are metadata only; they do not authorize public access. An upload marked `public` does not become publicly retrievable under this contract.

Validation response returns `eligible`, `blockers[]` (`code`, `field`, safe message, correction destination), the currently quoted Business revision, and whether Admin review is configured/available. It reports Business data blockers separately from integration unavailability. Eligibility is advisory until resubmission rechecks all rules under lock.

## 4. Lifecycle and transition rules

Persisted states: `draft`, `pending_review`, `rejected`, `approved`, `published`, `unpublished`, `archived`. `unpublished` is an owner-private, previously approved state. `archived` is reserved and has no transition in this phase unless separately approved; no UI action may expose it now. `flagged`/`suspended` are not participant lifecycle states; any future Admin moderation policy must be separately approved and integrated.

| Operation | Actor and current state | Preconditions / destination | Revision, idempotency and visibility |
|---|---|---|---|
| Save draft | Owning Founder; `draft`, `rejected`, or `unpublished` | Existing field validation; stays draft/rejected/unpublished as appropriate until an explicit resubmission. For rejected or unpublished content edits, destination becomes `draft` and prior decision remains in history | Existing `If-Match`; increments Business revision only for semantic content changes; idempotency follows existing draft write behavior. Always owner-private |
| Submit | Owning Founder; `draft` or `rejected` | Eligibility passes; exact current revision is snapshotted; destination `pending_review` | Requires `If-Match` and `Idempotency-Key`; creates one immutable submission per accepted operation/revision. No content editing while pending. Remains private |
| Withdraw | Owning Founder; `pending_review` | Explicit confirmation; destination `draft`; review item becomes withdrawn and cannot later be decided | Requires lifecycle revision and idempotency key; append event; submission snapshot retained. Private |
| Approve | Authorized Admin only; `pending_review` | Admin review of exact immutable submission; no participant credential accepted; destination `approved`; reason optional unless Admin policy requires one | Admin-only endpoint, revision/ETag check, idempotency and atomic review/event/audit write. Private until Founder publishes |
| Reject | Authorized Admin only; `pending_review` | Reason required; exact submission reviewed; destination `rejected` | Same Admin controls as approval; immutable reason and submission reference. Private |
| Publish | Owning Founder; `approved` or `unpublished` | Approved submission revision equals current content revision; current eligibility still passes; explicit confirmation; destination `published` | Requires `If-Match` and idempotency key; public visibility begins only after commit. Duplicate same operation returns the original outcome; changed request conflicts |
| Unpublish | Owning Founder; `published` | Explicit confirmation; destination `unpublished` | Requires `If-Match` and idempotency key; public listing disappears atomically; assessment/history and Business content remain |
| Resubmit | Owning Founder; `rejected` | Correct content, eligibility passes; new immutable snapshot and submission; destination `pending_review` | New submission number and operation key; previous rejected snapshot/reason remain immutable |
| Edit approved content | Owning Founder; `approved`/`unpublished` | Normal Business validation; destination `draft` if content changes | Requires `If-Match`; semantic change invalidates approval pointer; append event and preserve prior approved snapshot |
| Edit published content | Owning Founder; `published` | Reject with `409 LIFECYCLE_LOCKED`; first unpublish through approved action | No write/revision change. Prevents unreviewed live changes |

Wrong actor/owner is `404` for cross-owner resources, `401/403` for existing auth/role failures. Wrong state is `409 INVALID_TRANSITION`; stale revision is `409 STALE_VERSION`; ineligible submission is `422 PUBLICATION_INELIGIBLE` with safe blockers; absent Admin integration does not fabricate a decision and never enables publish. Business update and event/submission write are atomic. Unexpected failure rolls back all related state.

## 5. Immutable review and visibility integrity

Each submission stores a canonical snapshot of the exact public-projection input, source Business revision, owner/business relationship, schema/projection version, deterministic SHA-256, submitted timestamp and public submission UUID. Snapshot contents are immutable. The snapshot does not include protected files, internal Readiness answers, private funding target/purpose, account details or storage keys.

Admin decision references one pending submission UUID and its snapshot hash. It records Admin actor, decision, required rejection reason where applicable, timestamp, request/idempotency identity and append-only event/audit record in one transaction. Decisions cannot be edited or moved to another submission. A later Business edit cannot inherit approval. Public reads join only the currently published Business and its approved current snapshot; if revision or hash mismatches, fail closed and return no listing.

## 6. Safe public projection and G-09 boundary

Proposed versioned projection `business-teaser-v1` includes only: Business public UUID, name, description, industry label/code, stage label/code, location, optional approved Business Model summary, optional Market/Competition summary, optional Traction/Validation summary, and approved/reviewed timestamp. The extra summaries are included only if the owner and reviewer snapshot shows them; they remain optional and are approved by submission. Do not expose `teamCapabilitySummary`, `professionalRequirementsNote`, required skills, `fundingTargetBdt`, `fundingPurpose`, file/document names, file ids, MIME/size/stage metadata, storage paths, profile/account details, readiness answers or assessment history. Logo and Cover are also omitted while OD-05 is pending. The mobile Preview labels included data “Proposed public listing” and separately identifies owner-only information without revealing its values.

No public file route is introduced. Current protected-file downloads remain owner/authorized-stage routes. A public text projection is not a Discovery API; Phase 05 owns Discovery. Investment Type, investment mode, return model and risk/disclosure terms are absent from the projection until G-09 / DEC-006 is approved. The existing declared funding target is a private planning field, not an investment offer.

## 7. Database and API contract

Forward-only Participant migration; do not alter applied migrations.

| Entity | Proposed fields/constraints |
|---|---|
| `businesses` extension | Expand status constraint/enum to approved lifecycle states; `current_submission_id` nullable; `approved_submission_id` nullable; lifecycle revision or rely on existing Business revision plus monotonically increasing lifecycle revision. Keep existing owner FK and Business revision |
| `business_submissions` | bigint PK; public UUID unique; Business FK; per-Business submission number unique; submitted Business revision; projection version; immutable projection JSON; snapshot SHA-256; submitted/withdrawn timestamps; status; unique Business/id composite for same-Business references |
| `business_status_events` | bigint PK; Business FK; previous/new status; actor type/id; event code; Business revision; optional submission FK constrained to same Business; reason; idempotency key; timestamp; unique `(actor, idempotency_key)` within operation scope; indexes `(business_id,id)` and `(business_id,created_at)` |
| `business_reviews` | Admin actor identity/FK as defined by the shared approved Admin schema; submission FK; decision; reason; snapshot hash; timestamp; idempotency identity; unique decision per submission; no Participant write path |

All FKs use RESTRICT unless the existing schema convention requires another reviewed action. Event/submission/review records are append-only to application roles; no Participant update/delete endpoint. Add checks for allowed states/event kinds, non-empty rejection reason, revision > 0 and valid hash length. Because MySQL CHECK enforcement is version-specific, service validation remains mandatory. Resolve the Admin actor FK against Faiza's canonical schema before migration; do not invent a competing Admin identity table.

Participant routes under `/api/v1/me/businesses/:businessId`:

| Method/path | Purpose and controls |
|---|---|
| `GET /publication-eligibility` | Owner-only current validation; private/no-store; returns blockers, quoted Business revision, policy version, `adminReviewAvailable` |
| `GET /preview` | Owner-only `business-teaser-v1` preview plus explicit excluded owner-only field names; never publishes |
| `POST /submissions` | Owning Founder; `If-Match`, `Idempotency-Key`; server revalidates inside Business lock; creates immutable snapshot and pending event; returns `202` only after commit |
| `GET /lifecycle` | Owner-only current status, current submission/review reason where authorized, eligibility summary, last event and permitted next actions |
| `GET /lifecycle/history?cursor=&limit=` | Owner-only newest-first cursor list; default 20, max 50; safe event fields, no internal ids |
| `POST /submissions/:submissionId/withdrawal` | Owner-only pending withdrawal; `If-Match`, idempotency key and explicit confirmation field |
| `POST /publication` | Owner-only explicit publish from approved matching revision; `If-Match`, idempotency key and confirmation |
| `DELETE /publication` | Owner-only unpublish; `If-Match`, idempotency key and confirmation |
| `POST /submissions` from rejected | Same submission endpoint creates a new version; it does not overwrite/retry old decision |

Admin integration handoff, owned by Faiza: `GET /api/v1/admin/business-submissions?cursor=&limit=`; `GET /api/v1/admin/business-submissions/:submissionId`; `POST /api/v1/admin/business-submissions/:submissionId/decision` with `{decision:"approve"|"reject", reason?, expectedRevision, idempotencyKey}`. Admin authentication must be separate and server-enforced. The response returns decision UUID, public Business UUID, submission UUID, decision, resulting status and timestamp. Reject reason is mandatory. Admin may inspect only the approved snapshot projection; no protected file or private Readiness access. These are integration requirements, not existing endpoint claims or authorization to modify Faiza-owned code.

Common safe errors: `400 VALIDATION_FAILED`, `401 SESSION_INVALID`, `403 FORBIDDEN`, cross-owner `404 NOT_FOUND`, `409 STALE_VERSION`, `409 INVALID_TRANSITION`, `409 IDEMPOTENCY_CONFLICT`, `409 REVIEW_UNAVAILABLE`, `422 PUBLICATION_INELIGIBLE`. No client may set status, reviewer, approval time, submission revision, projection hash, Readiness score or public visibility.

## 8. Mobile integration

- Wizard Step 07 remains an owner-only saved Review. Add server eligibility blockers, field-linked Edit actions, `Business Preview`, `Submit for Review` only when eligible and Admin handoff is available, plus `Save Draft`/`Finish for Now`. Never auto-submit at Step 07.
- Preview is a read-only screen using the same `business-teaser-v1` server projection; header clearly says it is not published. Media/document placeholders must not imply public access.
- Business Details adds current status, last saved/submitted time, eligibility, review reason, bounded lifecycle history and only the state-allowed action. Submission confirmation precedes the request; status updates only after API response and refresh.
- My Businesses renders actual server status, readiness, private funding target and skill count with accessible labels and retry/error states. Counts come from a server aggregate, not the current page.
- Founder Dashboard continues to use the owner-scoped server summary. Add submitted/published counts only after the aggregate endpoint returns explicitly defined counts. Never derive a count from the three-row preview. Investor and Professional views remain unchanged.
- Rejected/incomplete/stale Readiness result shows human-readable question labels, not internal IDs. Overall score is absent for incomplete results. Use compact current/stale/incomplete status, a single score summary with accessible value, readable dates, “Readiness rubric 1”, compact factor breakdown, accessible weak-factor labels, and approved recommendations. Every result says it is Founder-reported planning feedback, not verification, investment advice, funding assurance or Business approval.

## 9. Security, concurrency and idempotency

Reuse participant authentication, current account/session checks, active Founder role, owner-scoped UUID lookup, Business transaction lock and quoted revision conventions. Review routes must use Faiza's actual Admin auth guard and Admin identity; Founder self-approval is structurally impossible. Lock Business before checking eligibility or transitioning. Submission, state change, event and idempotency record commit atomically. Serialize competing submit/withdraw/publish/unpublish operations; one wins and others receive stale/invalid-transition conflict. Repeating the same idempotency key and canonical request returns the same result; reusing it with different input returns conflict. Immutable snapshots, reviews and events have no update/delete API.

Public listing is returned only by a future Discovery-owned route filtering `published` plus current approved submission/revision. Participant private endpoints remain `private, no-store`. Public projection has an explicit allowlist; unknown future columns are excluded. No score controls access, no stage tag grants access, no storage key is returned and no document retrieval route becomes public. Session revocation and account/role status are checked on every Participant mutation.

## 10. Verification and acceptance after approval

After approval, add service-level eligibility/transition tests, route authorization tests, real MariaDB fresh and forward-upgrade tests, rollback/integrity tests, concurrency/idempotency/reviewed-revision tests and existing Business/Readiness regression. Test unauthorized/self-approval, stale revision, duplicate submission, rejection/resubmission, unpublish, public projection allowlist, and protected files after publication. Exercise real Admin integration only when Faiza's authorized endpoint and test identity exist; otherwise record it as blocked and verify Participant submission remains pending with publication disabled. Capture real API-backed app screenshots at 360/390/430 widths; distinguish genuine decisions from isolated fixtures. Physical-device and production file-storage acceptance remain separate.

## Consolidated owner approval requested

Approve or amend the recommended lifecycle/policy choices in Section 1, exact eligibility fields and exemptions in Section 3, state transitions in Section 4, public projection in Section 6, schema/API and Admin handoff in Section 7, and mobile behavior in Section 8. In particular decide whether Admin approval is mandatory before publication, whether an owner may withdraw/unpublish, the exact allowed public text fields, and whether the specified required identity fields are sufficient. Pending OD-05 and G-09 remain excluded from media/document publication and investment terms unless explicitly resolved in this same decision. No lifecycle transition implementation begins until this consolidated contract is approved and the Admin integration prerequisites are confirmed.
