# Phase 06 — Legacy Connection and Disclosure Audit Evidence

**Project:** Vault Ventures Mobile App  
**Evidence source:** owner-supplied Antigravity audit summary  
**Evidence type:** externally supplied static-source inspection  
**Runtime verification:** not performed; the supplied audit rated runtime performance unverified  
**Overall provisional rating:** 5.5/10, as reported by Antigravity

Codex did not independently inspect the legacy repository. This record transcribes and organizes the findings supplied for Phase 06 planning. It is not a current-system implementation rating, runtime result, or approval to reproduce legacy behavior. The approved requirements and current Decision Register take precedence.

## Supplied findings

| ID | Capability | Externally supplied static-source finding | Planning implication |
|---|---|---|---|
| P6-01 | Counterparty express interest | Legacy Investors and Professionals could express interest in Businesses. Unilateral interest automatically unlocked Stage 2 without Founder approval. | Follow current disclosure policy and DEC-017; interest, bookmarks, and match scores must not grant confidential access by themselves. |
| P6-02 | Founder express interest | Founder-initiated interest failed with HTTP 422 where no prior disclosure relationship existed. | Support legitimate Founder-initiated outreach to eligible Investors and Professionals without a prior counterparty interest, using approved eligibility and authorization rules. |
| P6-03 | Reciprocal interest | Reciprocal workflows were partial and had inconsistent prerequisites. | Define clear bidirectional interest and response transitions; create a Connection only at the approved mutual boundary. |
| P6-04 | Decline and withdrawal | Interest records only supported active status; decline, withdrawal, cancellation, and re-expression policies were absent. | Model explicit lifecycle decisions before coding. DEC-017 is pending for decline/re-expression and Stage 1→2 interpretation. |
| P6-05 | Connection listing and status | Reads wrote to the database and used N+1 queries. Published/submitted Business eligibility was inconsistent. | GET must be read-only, consistently authorize current publication eligibility, paginate with bounds, and use bounded query counts. |
| P6-06 | Professional applications | “Applications” screens relabeled Connection records; metadata and timeline entries were partly fabricated; no separate application entity/lifecycle existed. | Keep application records distinct from interest, Connection, employment, and Deal; show only persisted, truthful states. Phase 07 owns hiring/team boundaries. |
| P6-07 | Mutual Connections | Legacy had transactional Connection creation after mutual interest. | Preserve the invariant using account-role-scoped identities, database constraints, transaction/concurrency protection, and idempotency. Do not create a Deal automatically. |
| P6-08 | Four-stage disclosure | Stage 1 leaked private readiness data; submitted/unapproved Businesses were accessible; uniqueness omitted counterparty role; stage parameters were unreliable; Stage 4 Founder confirmation was not wired; revocation rules were absent. | Preserve `business-teaser-v1`; bind disclosure to Business and viewer account-role, derive stage server-side, require approved/published Business eligibility, record immutable events, and define revocation before enabling stages. |
| P6-09 | Bilateral NDA | Agreement text was hardcoded; hash empty; immutable version evidence missing; timestamps overwritten; declines/history and individual acceptance timestamps were lost; typed signature discarded; multi-role identities collided; expiry/revocation policies missing. | Never fabricate legal text. Bind each party's immutable response to an approved exact document version and role identity; keep response history and timestamps. DEC-017 governs unresolved decline/withdrawal/expiry branches. |
| P6-10 | Protected documents | Backend had encrypted private PDF storage, Stage 3 pitch-deck and Stage 4 plan access, dynamic verification/NDA checks, fail-closed access audit, and Business isolation; document-management UI was nonfunctional. | Reuse Phase 04 storage, immutable file versions, replacement and owner access history. Add per-read dynamic Phase 06 authorization and fail-closed audit without duplicating file lifecycle infrastructure. |

## Evidence boundary

The 5.5/10 rating is a provisional rating from the supplied audit, based on static source inspection. Runtime performance was not verified. No legacy source, repository, database, or runtime was accessed for this record. Current Participant evidence is documented separately in `PHASE_06_GAP_ANALYSIS_AND_PROPOSED_SCOPE.md`.
