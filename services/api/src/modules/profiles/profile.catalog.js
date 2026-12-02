const { ApiError } = require('../../middleware/api-error');

const lists = new Set(['industry', 'business_stage', 'risk_level', 'skill', 'skill_proficiency']);
const fields = ['industries', 'stagePreference', 'riskPreference', 'skills', 'primarySkillCodes', 'experienceLevel'];

function catalogError(field) {
  return new ApiError(400, 'VALIDATION_FAILED', 'Invalid catalog selection', [{ field, message: 'Select distinct values from the available catalog.' }]);
}

function normalizeCode(value, field) {
  if (typeof value !== 'string' || !/^[a-z0-9_]{1,60}$/i.test(value.trim())) throw catalogError(field);
  return value.trim().toLowerCase();
}

function normalizeSelections(input) {
  const result = { ...input };
  for (const field of ['stagePreference', 'riskPreference', 'experienceLevel']) {
    if (Object.hasOwn(input, field) && input[field] !== null) result[field] = normalizeCode(input[field], field);
  }
  for (const field of ['industries', 'skills', 'primarySkillCodes']) {
    if (!Object.hasOwn(input, field)) continue;
    if (!Array.isArray(input[field]) || input[field].length > 100) throw catalogError(field);
    const seen = new Set();
    result[field] = input[field].map((item) => {
      if (field === 'skills' && (!item || typeof item !== 'object' || Object.keys(item).some((key) => !['code', 'proficiency'].includes(key)))) throw catalogError(field);
      const code = normalizeCode(field === 'skills' ? item.code : item, field);
      if (seen.has(code)) throw catalogError(field);
      seen.add(code);
      return field === 'skills' ? { code, proficiency: normalizeCode(item.proficiency, field) } : code;
    });
  }
  return result;
}

async function listCatalog(connection, list) {
  if (!lists.has(list)) throw new ApiError(404, 'NOT_FOUND', 'Reference list not found');
  const [rows] = await connection.execute(
    'SELECT value_code AS code, label FROM reference_list_entries WHERE list_code = ? AND is_active = 1 ORDER BY sort_order, id', [list],
  );
  return rows.map((row) => ({ ...row, isActive: true }));
}

async function entryId(connection, list, code, field) {
  const [[row]] = await connection.execute(
    'SELECT id FROM reference_list_entries WHERE list_code = ? AND value_code = ? AND is_active = 1', [list, code],
  );
  if (!row) throw catalogError(field);
  return row.id;
}

async function writeSelections(connection, role, profileId, input) {
  if (role === 'investor') {
    for (const [field, list, column] of [
      ['stagePreference', 'business_stage', 'stage_preference_entry_id'],
      ['riskPreference', 'risk_level', 'risk_level_entry_id'],
    ]) {
      if (!Object.hasOwn(input, field)) continue;
      const id = input[field] === null ? null : await entryId(connection, list, input[field], field);
      await connection.execute(`UPDATE investor_profiles SET ${column} = ? WHERE id = ?`, [id, profileId]);
    }
    if (Object.hasOwn(input, 'industries')) {
      await connection.execute('DELETE FROM investor_preference_industries WHERE investor_profile_id = ?', [profileId]);
      for (const code of input.industries) {
        const id = await entryId(connection, 'industry', code, 'industries');
        await connection.execute('INSERT INTO investor_preference_industries (investor_profile_id, industry_entry_id) VALUES (?, ?)', [profileId, id]);
      }
    }
  }
  if (role === 'professional' && Object.hasOwn(input, 'skills')) {
    await connection.execute('DELETE FROM professional_skills WHERE professional_profile_id = ?', [profileId]);
    for (const { code, proficiency } of input.skills) {
      const id = await entryId(connection, 'skill', code, 'skills');
      await entryId(connection, 'skill_proficiency', proficiency, 'skills');
      await connection.execute('INSERT INTO professional_skills (professional_profile_id, skill_entry_id, proficiency) VALUES (?, ?, ?)', [profileId, id, proficiency]);
    }
  }
  if (role === 'professional' && Object.hasOwn(input, 'primarySkillCodes')) {
    await connection.execute('DELETE FROM professional_primary_skills WHERE professional_profile_id = ?', [profileId]);
    for (const code of input.primarySkillCodes) {
      const id = await entryId(connection, 'skill', code, 'primarySkillCodes');
      await connection.execute('INSERT INTO professional_primary_skills (professional_profile_id, skill_entry_id) VALUES (?, ?)', [profileId, id]);
    }
  }
  if (role === 'professional' && Object.hasOwn(input, 'experienceLevel')) {
    if (input.experienceLevel !== null) await entryId(connection, 'skill_proficiency', input.experienceLevel, 'experienceLevel');
    await connection.execute('UPDATE professional_profiles SET experience_level = ? WHERE id = ?', [input.experienceLevel, profileId]);
  }
}

async function readSelections(connection, role, profile) {
  if (role === 'investor') {
    const [industries] = await connection.execute(
      'SELECT e.value_code FROM investor_preference_industries i JOIN reference_list_entries e ON e.id = i.industry_entry_id WHERE i.investor_profile_id = ? ORDER BY e.sort_order, e.id', [profile.id],
    );
    const [[choices]] = await connection.execute(
      'SELECT s.value_code AS stagePreference, r.value_code AS riskPreference FROM investor_profiles p LEFT JOIN reference_list_entries s ON s.id = p.stage_preference_entry_id LEFT JOIN reference_list_entries r ON r.id = p.risk_level_entry_id WHERE p.id = ?', [profile.id],
    );
    return { ...choices, industries: industries.map((row) => row.value_code) };
  }
  if (role === 'professional') {
    const [skills] = await connection.execute(
      'SELECT e.value_code AS code, s.proficiency FROM professional_skills s JOIN reference_list_entries e ON e.id = s.skill_entry_id WHERE s.professional_profile_id = ? ORDER BY e.sort_order, e.id', [profile.id],
    );
    return { skills };
  }
  return {};
}

module.exports = { fields, normalizeSelections, listCatalog, writeSelections, readSelections, entryId };
