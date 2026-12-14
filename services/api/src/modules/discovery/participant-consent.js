const { randomUUID } = require('node:crypto');

const DISCOVERY_PURPOSE = 'general_discovery';
const MATCH_CANDIDATE_PURPOSE = 'match_candidate';
const DISCOVERY_VERSION = 'participant-discovery-v1';
const MATCH_CANDIDATE_VERSION = 'participant-match-candidate-v1';
const DISCLOSURES = Object.freeze({
  general_discovery: 'If enabled, Founders with an eligible published Business can find and view the fields shown in your preview: display name, headline, bio, and your approved role-specific industry/skill tags. Only those fields are searchable or filterable. Your profile appears only to authenticated eligible Founders. Contacts, verification, financial preferences, experience history, compensation, availability details, and proficiency are not shown. You can withdraw consent at any time; future browsing and details will then hide your profile.',
  match_candidate: 'This separate permission allows your eligible profile to be scored for a selected Founder Business using the matching inputs named in the Phase 05.2 disclosure. It requires general discovery consent too. Scores, rank and broad explanations can reveal aspects of those inputs; raw values remain hidden. This does not consent to receive your own Business recommendations, and it grants no contact or messaging access. You can withdraw this permission separately.',
});

async function latestConsent(db, accountRoleId, purpose) {
  const [[row]] = await db.execute(`SELECT id,disclosure_version AS disclosureVersion,event_type AS eventType
    FROM participant_discoverability_consent_events WHERE account_role_id=? AND purpose_code=?
    ORDER BY id DESC LIMIT 1`, [accountRoleId, purpose]);
  return row ?? null;
}

async function consentState(db, accountRoleId, purpose) {
  const current = await latestConsent(db, accountRoleId, purpose);
  const version = purpose === DISCOVERY_PURPOSE ? DISCOVERY_VERSION : MATCH_CANDIDATE_VERSION;
  return { granted: current?.eventType === 'grant' && current.disclosureVersion === version,
    version, status: current?.eventType === 'grant' && current.disclosureVersion === version ? 'granted'
      : current ? 'withdrawn' : 'not_granted' };
}

async function appendConsent(db, actor, purpose, eventType) {
  const version = purpose === DISCOVERY_PURPOSE ? DISCOVERY_VERSION : MATCH_CANDIDATE_VERSION;
  await db.execute(`INSERT INTO participant_discoverability_consent_events
    (public_id,account_id,account_role_id,role_code,purpose_code,disclosure_version,event_type)
    VALUES(?,?,?,?,?,?,?)`, [randomUUID(),actor.accountId,actor.roleId,actor.role,purpose,version,eventType]);
}

module.exports = { DISCLOSURE_VERSION: DISCOVERY_VERSION, DISCOVERY_PURPOSE, MATCH_CANDIDATE_PURPOSE,
  MATCH_CANDIDATE_VERSION, DISCLOSURES, latestConsent, consentState, appendConsent };
