# Phase 04.2 draft wizard contract — owner-approved current flow

Status: **Original owner approval 2026-12-09; current seven-step ordering explicitly approved by the owner on 2026-12-13 (Asia/Dhaka).** The 2026-12-13 approval supersedes the original deferral of the fifth Funding slot and authorizes the current flow shown below. Phase 04.1 field/persistence rules remain. This ordering approval does not resolve wider investment, disclosure, production infrastructure, or later-phase decisions.

| Step | UI label | API field | Database mapping | Type / limit | Conditions and validation | Catalogue / allowed values | Draft and Review | Source / status |
|---|---|---|---|---|---|---|---|---|
| 1 Business Basics | Business name | businessName | businesses.business_name | string / 160 | Optional, trimmed | Free text | Blank clears; show saved value or display fallback | Phase 04.1 approved |
| 1 Basics | Description | description | businesses.description | string / 5000 | Optional, trimmed | Free text | Blank clears; show saved value | Phase 04.1 approved |
| 1 Basics | Industry | industry | businesses.industry_entry_id | code / 60 | Optional, active catalogue entry | industry | Null clears; show saved label | Phase 04.1 approved |
| 1 Basics | Business stage | businessStage | businesses.stage_entry_id | code / 60 | Optional, active catalogue entry | business_stage | Null clears; show saved label | Phase 04.1 approved |
| 1 Basics | Location | location | businesses.location | string / 160 | Optional, trimmed | Free text | Blank clears; show saved value | Phase 04.1 approved |
| 2 Business Model | Business model | businessModelSummary | businesses.business_model_summary | string / 2000 | Optional, trimmed | Free text | Blank or null clears; show saved value | BIZ-001 / BE-BIZ-002 group sourced, exact field proposed |
| 3 Market & Competition | Market and competition | marketCompetitionSummary | businesses.market_competition_summary | string / 2000 | Optional, trimmed | Free text | Blank or null clears; show saved value | BIZ-001 / BE-BIZ-002 group sourced, exact field proposed |
| 4 Team & Founder Capability | Business team and capability | teamCapabilitySummary | businesses.team_capability_summary | string / 2000 | Optional, trimmed, Business-specific | Free text | Blank or null clears; show saved value | BIZ-001 / BE-BIZ-002 group sourced, exact field proposed |
| 5 Funding & Requirements | Declared funding target, intended use, professional requirements and private nonbinding investment intent | fundingTargetBdt, fundingPurpose, requiredSkillCodes, professionalRequirementsNote, acceptedInvestmentTypes, microProposedTerms, largeStandardProposedTerms | Approved Phase 04.3 and scoped Phase 04.10A mappings | Optional; validate under the respective approved contracts | BDT decimal, shared skill catalogue, bounded notes, approved private modes/proposals | Save and resume at this step; no completion/readiness implication | Current step order approved 2026-12-13; field boundaries remain in Phase 04.3/04.10A approvals |
| 6 Traction & Customer Validation | Traction and customer validation | tractionValidationSummary | businesses.traction_validation_summary | string / 2000 | Optional, trimmed | Free text | Blank or null clears; show saved value | BIZ-001 / BE-BIZ-002 group sourced, exact field proposed |
| 7 Review | Saved information | — | — | Read-only | Founder ownership required | — | Show confirmed values, missing groups and deferred funding; Finish for Now | BIZ-001/002, MOB-102, AC-024 |

## Proposed persistence and API

- Add four nullable typed text columns and a nullable `wizard_resume_step` to the existing Business table using a forward-only migration. Keep the groups separate from the Basics description. Existing drafts with a null checkpoint reopen at Basics. No data backfill or new Business entity. Alternative: validated JSON section rows (DB-E022), with higher schema and lifecycle complexity. No disclosure stage is assigned by this owner-only proposal.
- Use existing owner-scoped POST and PATCH. Extend the protected allowlist for those four fields and `wizardResumeStep`, using exact values `basics`, `business_model`, `market_competition`, `team_capability`, `traction_validation`, `review`. Accept omitted values on PATCH without clearing them. Reject unknown fields and checkpoint values. Keep legacy POST fingerprint semantics for the original normalized payload when the new fields and checkpoint are absent or null.
- Write content and checkpoint atomically with the existing revision and If-Match guard. Return new fields and checkpoint additively on detail; include checkpoint and derived group state in list and summary preview. Checkpoint controls resume position only; it grants no authority. Keep the existing public UUID, draft lifecycle and owner totals.
- A step is populated when it has at least one meaningful saved value; populated does not imply complete, publication-eligible or ready. Show optional missing groups without a percentage. Record the next view on successful Continue and the current view on confirmed Save and Exit. Back preserves in-memory edits; save dirty values before Review. Funding & Requirements is an editable fifth step under the 2026-12-13 approval; its field semantics remain governed by the separately approved Phase 04.3 and Phase 04.10A contracts.
- Autosave on Continue or Save and Exit. This makes saves explicit at navigation boundaries without timer-based writes or local persistence. Alternative: add a foreground debounce after typing; that introduces additional writes and more race conditions. Keep one request in flight; adopt the response UUID and revision only after confirmation. Lost creation response requires manual retry with the same key and payload. A stale edit retains the unsaved input in memory, shows the latest server revision separately and requires explicit review before reapplying changes. Review renders server-confirmed data only.

## Traceability and acceptance

| Requirements | Proposed acceptance |
|---|---|
| BIZ-001/002, BE-BIZ-001/002/006, TS-TC-026 | Save private groups; reopen same UUID; reject cross-owner, non-Founder or protected-field access |
| MOB-050/102, AC-024 | Fresh sign-in restores server-confirmed values and checkpoint; no local data crosses users |
| FEAT-030, DSH | Existing owner totals unchanged; Continue opens persisted checkpoint; optional next action based on saved state |
| BIZ-003–006/009–012 | No readiness, funding workflow, publication, disclosure, delegated access or documents activated by this proposal |

Approval was granted as one package for the proposed fields, lengths, typed persistence, checkpoint and API extensions, plus navigation-boundary autosave. Wider field definitions and all other pending decisions remain open.

## Independent compatibility work

- `apps/mobile/src/app/businesses.tsx` simplifies the existing catalogue selector layout, groups saved Basics in Details, presents a locale-formatted last-saved date, and explains uncertain creation. Revision remains internal for If-Match.
- `apps/mobile/test/business-browser.cjs` verifies revision using the API, and uses separate Phase 04.2 export and evidence paths when requested.
- `docs/phases/PHASE_03_HOME_DASHBOARD.md`, `docs/phases/PHASE_04_BUSINESS_MANAGEMENT.md`, and this proposal record continuity and scope.
