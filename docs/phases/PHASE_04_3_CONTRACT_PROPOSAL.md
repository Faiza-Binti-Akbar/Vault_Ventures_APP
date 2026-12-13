# Phase 04.3 funding and professional requirements

**Owner approved on 2026-12-09 (Asia/Dhaka), Phase 04.3 only.** Phase 04.1 and 04.2 are accepted for development continuation. Physical-device acceptance remains open. The proposed rows below describe the selections approved for this scope.

| Step / UI label | Request → response | Database mapping | Optional draft validation and clearing | Requirement / status |
|---|---|---|---|---|
| 5 / Declared funding target (BDT) | `fundingTargetBdt` → same field, canonical decimal string with two decimal places or null | `businesses.funding_target_bdt DECIMAL(18,2) NULL` | Accept decimal strings with 1–16 integer digits and 0–2 fractional digits after trimming; normalize leading zeros. Accept zero as a deliberate value distinct from null. Reject numbers, signs, exponents, separators, overflow and excess precision. Blank or null clears. Client can format saved amounts using the existing BDT helper. | BIZ-004, BE-BIZ-002, DB-E021; exact field proposed |
| 5 / Intended use of funds | `fundingPurpose` → same field | `businesses.funding_purpose TEXT NULL` | Trimmed free text, max 2,000 characters; blank or null clears. Independent of target. | BIZ-001/004, BE-BIZ-002; proposed |
| 4 / Required skills | `requiredSkillCodes` → `requiredSkills: [{code, label, active}]` | `business_required_skills(business_id, skill_entry_id)`, composite PK and FKs to Business and shared reference entry; reverse index on `(skill_entry_id, business_id)` | Optional array of up to 20 exact shared `skill` codes of up to 60 characters. Reject duplicates, unknown codes and inactive additions. Existing inactive selections remain readable and may be kept or removed. `[]` clears. Reject null. | BIZ-005, BE-BIZ-003, DB-E023, BE-REF; limit and scoped catalogue reuse proposed |
| 4 / Additional capability needed | `professionalRequirementsNote` → same field | `businesses.professional_requirements_note TEXT NULL` | Trimmed free text, max 2,000 characters; blank or null clears. Optional context for Business-specific experience or availability needs. No structured threshold or compensation term is inferred from the note. | BIZ-001, BE-BIZ-002; proposed |

## Persistence, scope and presentation

- Use one aggregate set per Business. A supplied code array replaces the entire set; adding or removing skills in the editor changes that array. An omitted PATCH field leaves its value unchanged. Omitted create fields initialize as null or an empty set. Stable skill ordering follows the existing catalogue sorting, with a code tie-breaker. Clients send only codes and the server supplies labels.
- Reuse the existing active `skill` catalogue and read route. Approval is for current local catalogue reuse in private Business drafts. Production list ownership, changes and rollout remain pending under BE-DEC-10. An inactive reference can remain linked to a Business that already selected it. The API resolves against the skill catalogue even when codes coincide with other lists.
- Keep the existing owner-scoped POST and PATCH. Business fields, skill link changes, checkpoint and revision commit atomically. Existing PATCH requires If-Match. Create extensions participate in a deterministic normalized fingerprint; keep the 04.1/04.2 fingerprint when omitted or equivalent to null/empty defaults. Same key and equivalent data return the same Business; changed data returns a conflict.
- Add `funding_requirement` to the existing checkpoint allowlist with an additive migration. Existing checkpoints and stored draft data remain valid. Step 4 retains the Team summary and adds professional needs. Step 5 saves Funding before advancing. Review and Details render saved requirements and link to Steps 4 and 5. The two requirement groups are counted only when populated; seven content groups can be started. The step indicator stays positional.
- Detail returns authoritative fields and selections. List and Dashboard preview may expose the per-Business target, skill count and checkpoint where useful. Keep text notes and individual skill details on the owner detail projection. Keep current Business/Draft totals and omit aggregate funding metrics.
- Store exact BDT as decimal text across the client/API boundary and as DECIMAL in MariaDB. The declared target is a planning input. This contract has no effect on capital raised, available funds or any financial transaction.
- Future matching can join by normalized skill entry and filter by exact declared target if a later match contract permits it. Alternatives considered: individual funded openings, structured years/hours requirements and compensation preference. Defer those until their semantics, authorizations and lifecycle are agreed. No investment type, allocation, hiring or matching is activated. G-09 / DEC-006, DEC-039 and broader DB-DEC-05 remain pending.

Evidence sources: Mobile FEAT-009/030 and BIZ-001–012, backend BE-BIZ-002/003/009/010 and BE-REF, DB-E021–023, current Participant reference catalogue, Phase 04.1 and Phase 04.2 approval records. The legacy persistence defects guide atomic save and retry tests.

## Verification plan

| Requirement | Evidence to collect after approval |
|---|---|
| Exact declared BDT target | Round-trip the maximum allowed value with fractional digits. Exercise zero, omitted, blank, null, negative, overflow and excess precision. |
| Shared skills | Select, reopen, replace and clear. Reject duplicates, unknown or wrong-catalogue codes and newly inactive values. Verify retained inactive entries remain visible to the owner. |
| Atomic save and owner scope | Compare content, links, checkpoint and revision before and after a forced write failure. Race two edits against one revision. Verify inactive-role, non-owner, invalid-session and cross-Business requests disclose no draft data. |
| Wizard and compatibility | Upgrade existing 04.1 and 04.2 fixtures. Reopen Steps 4 and 5 in a fresh authenticated session, review saved values, edit from Details and check Home refresh and totals. |

The pre-migration database inventory had 18 applied migrations and 13 active skill entries in the local catalogue.
