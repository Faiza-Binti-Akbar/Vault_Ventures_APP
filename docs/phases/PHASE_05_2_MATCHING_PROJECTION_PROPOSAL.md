# Phase 05.2 Matching Projection and Disclosure Proposal

**State: conditionally approved for Participant implementation (owner approval 2026-12-14).** Production disclosure remains disabled until genuine Admin publication, moderation and revocation integration is connected and authorized. The synthetic fixture gate is test-only and requires a random isolated QA database.

## Purpose and boundary

Provide a version-bound immutable set of Business matching inputs so consented Investors and Skilled Professionals can receive recommendations without scoring mutable drafts. A minimal matching-input snapshot is captured transactionally with the Founder submission and bound to the submission ID and content revision. It is not eligible for reads until the exact submission is genuinely approved and the Founder separately publishes that same revision. This source remains separate from `business-teaser-v1`, does not change publication/review state and grants no access. Production `/api/v1/matches` stays locked; only a guarded isolated synthetic test process may emit results.

## Proposed field access matrix

| Source field | Proposed scoring purpose | External explanation |
|---|---|---|
| Industry and stage codes | Investor and Professional compatibility | Broad aligned/mismatch category only |
| Location | Exact normalized compatibility | Never expose stored location through match factors |
| Risk level | Investor fit | Category only; omit source value |
| Expected involvement | Investor fit | Category only; omit private term |
| Required catalogue skill codes and unresolved requirement count | Professional skill compatibility | Skill list and unresolved count remain internal unless separately approved |
| Required experience and availability commitment | Professional compatibility | Category only |
| Compensation preference | Professional fit | Model category only if specifically approved; no amounts |
| Individual contribution range | Investor feasibility | Not in v1; total funding target is excluded |
| Projection version, source revision and digest | Integrity and reproducibility | Version may be public; source IDs, digest and revision remain internal |

Investor and Professional profile fields remain controlled by their account owners. No contact, identity, verification, readiness, document, exact financial, private draft or AI-derived field is included.

## Consent and eligibility

Founder explicitly opts in separately to Investor and Professional recommendations for each Business after reviewing the exact matching fields. Consent is available only when the latest Business submission is approved, the Founder has explicitly published the same content revision, the owner account and role are active, and a valid immutable matching-input snapshot exists. The Investor or Professional separately opts in to the role-specific profile fields. Consent is versioned, timestamped and revocable; role enrollment does not imply consent. The current notice says derived compatibility, completeness, rankings and broad explanations may reveal aspects of the fields even when raw values are hidden.

Withdrawal, unpublish, lifecycle revision change, suspension, Admin revocation or source revision change immediately removes the projection from eligibility. Because consent binds to both submission/content and lifecycle revision, republishing requires fresh Founder consent even if the content revision is unchanged. Counterparty withdrawal removes that participant from future scoring and invalidates pages; every request is private/no-store, and signed cursors bind actor, role, profile digest, consent epoch, projection high-water and eligible candidate-set digest. Recheck authorization, active roles, profile consent and all candidate eligibility immediately before response emission.

## Revision and integrity binding

Bind the immutable source snapshot to the submission identity, content revision, matching-input schema version, normalized inputs and SHA-256 digest. Eligibility also rechecks the linked current submission approval, explicit Business published status, current lifecycle revision, Founder purpose consent and counterparty consent. Revision mismatch, missing/invalid digest, revoked consent, unavailable listing or inactive account fails closed. The snapshot is written by Participant submission code; no Admin transaction, state transition or source code is changed. This phase authorizes the Participant migration only on isolated schemas for upgrade verification; the existing development database is not reset or migrated.

## Query and inference protections

Apply authorization and consent in the SQL candidate predicate before scoring, ranking or pagination. Do not accept factor filters, raw factor values, candidate totals, arbitrary score thresholds or score-change history. Pages are limited to 20; candidate scoring is bounded to 500 eligible published records and returns a generic unavailable error above that bound rather than silently truncating. Signed opaque cursors are actor/role/profile/consent/projection/candidate-set bound. An in-memory per-account rate limit bounds matching reads and consent writes; detail accepts only an ID that is currently in the authorized result set and no query parameters. There are no arbitrary per-factor probes. Responses use `private, no-store`; current candidate authorization and consent are rechecked before emission. Scores grant no detail, contact, verification or lifecycle access. The production route is hard fail-closed until external moderation contracts are implemented.

## Explanation projection

Expose only the authorized Stage 1 teaser, overall compatibility/completeness/grade for rankable candidates, broad factor labels/states and full/partial/unknown evidence bands, formula version and own-profile improvement suggestions. Insufficient-evidence candidates remain unranked and show no score or completeness percentage. Omit raw profile values, private Business terms, exact unresolved skill counts, factor weights/contributions, provenance identifiers and matching-input JSON. The consent notice explicitly warns that scores, ranking and broad factor states can still reveal aspects of preferences. Explanations are deterministic rules; no external AI is used. Founder-only private source details remain under existing owner authorization.

## Separate approval and coordination required

Production dependencies still requiring coordination/authorization are genuine Admin review/publication, listing moderation/suspension, revocation delivery, and the associated lifecycle event/revision contract. Founder counterparty discovery requires its Phase 05.3 eligibility and consent contract. No Admin-owned columns or code were added. Audit-log integration and any general audit-retention/purge policy remain disabled and unresolved; consent evidence is stored only in its purpose-specific append-only table. Until those external gates are integrated, production result emission remains locked.
