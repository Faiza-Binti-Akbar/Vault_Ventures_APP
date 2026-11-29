const { ApiError } = require('../../middleware/api-error');
const { entryId, listCatalog, writeSelections } = require('../profiles/profile.catalog');
const { DEMO_LEGAL_DOCUMENTS } = require('./demo-legal-documents');

const SIGNUP_MIGRATION = '20261129130000_participant_signup_profile';
const catalogLists = ['industry', 'business_stage', 'skill', 'skill_proficiency'];
const roleFields = {
  founder: ['occupation', 'industry', 'experience'],
  investor: ['investorType', 'minAmount', 'maxAmount', 'industries', 'stage'],
  professional: ['title', 'skills', 'level', 'hours', 'availableFrom'],
};

function validateSignup(req, res, next) {
  const { roles, password, details } = req.body;
  // Preserve the disabled service's existing response for older clients.
  if (!details && !(process.env.NODE_ENV === 'development' && process.env.REGISTRATION_PERSISTENCE_ENABLED === 'true')) return next();
  const errors = [];
  function check(field, valid, message = 'Enter a valid value.') {
    if (!valid) errors.push({ field, message });
  }
  const role = roles[0];
  const input = details ?? {};
  const hasText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
  const code = (value) => typeof value === 'string' && /^[a-z0-9_]{1,60}$/.test(value);
  const codes = (value) => Array.isArray(value) && value.length > 0 && value.length <= 100 &&
    value.every(code) && new Set(value).size === value.length;
  check('roles', roles.length === 1, 'Choose one starting role.');
  check('password', password.length >= 12 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password),
    'Use at least 12 characters with uppercase, lowercase and a number.');
  check('name', hasText(input.name, 120));
  check('location', hasText(input.location, 160));
  check('phone', typeof input.phone === 'string' && /^\+[1-9]\d{7,14}$/.test(input.phone.trim()), 'Use international format, for example +880 followed by the local number.');
  check('details', details && typeof details === 'object' && !Array.isArray(details) &&
    Object.keys(input).every((key) => ['name', 'location', 'phone', ...roleFields[role]].includes(key)));
  if (role === 'founder') {
    check('occupation', hasText(input.occupation, 120));
    check('industry', code(input.industry));
    check('experience', hasText(input.experience, 2000));
  }
  if (role === 'investor') {
    const amount = (value) => typeof value === 'string' && /^\d{1,13}(\.\d{1,2})?$/.test(value);
    check('investorType', ['large', 'small_micro'].includes(input.investorType));
    check('minAmount', amount(input.minAmount));
    check('maxAmount', amount(input.maxAmount) && amount(input.minAmount) &&
      BigInt(input.maxAmount.split('.')[0] + (input.maxAmount.split('.')[1] ?? '').padEnd(2, '0')) >=
      BigInt(input.minAmount.split('.')[0] + (input.minAmount.split('.')[1] ?? '').padEnd(2, '0')), 'Enter a maximum at least as large as the minimum.');
    check('industries', codes(input.industries));
    check('stage', code(input.stage));
  }
  if (role === 'professional') {
    const date = typeof input.availableFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.availableFrom)
      ? new Date(input.availableFrom + 'T00:00:00Z') : null;
    check('title', hasText(input.title, 120));
    check('skills', codes(input.skills));
    check('level', code(input.level));
    check('hours', Number.isInteger(input.hours) && input.hours >= 0 && input.hours <= 168);
    check('availableFrom', date && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === input.availableFrom &&
      input.availableFrom >= '1000-01-01', 'Enter a valid date (YYYY-MM-DD).');
  }
  if (errors.length) return next(new ApiError(400, 'VALIDATION_FAILED', 'Review your registration details.', errors));
  req.body.details = Object.fromEntries(Object.entries(input).map(([key, value]) =>
    [key, typeof value === 'string' ? value.trim() : value]));
  return next();
}

async function getSignupResources(req, res, next) {
  try {
    if (process.env.NODE_ENV !== 'development' || process.env.REGISTRATION_PERSISTENCE_ENABLED !== 'true') {
      throw new ApiError(404, 'NOT_FOUND', 'Registration resources are unavailable.');
    }
    const pool = require('../../config/database');
    const catalogs = Object.fromEntries(await Promise.all(catalogLists.map(async (list) => [list, await listCatalog(pool, list)])));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ data: { catalogs, documents: DEMO_LEGAL_DOCUMENTS.map(({ documentCode, version, title, body }) =>
      ({ documentCode, version, title, body })) } });
  } catch (error) {
    next(error);
  }
}

async function writeSignupProfile(connection, role, membershipId, details) {
  if (role === 'founder') {
    const industryId = await entryId(connection, 'industry', details.industry, 'industry');
    await connection.execute('INSERT INTO founder_profiles (account_role_id, current_occupation, signup_industry_id, relevant_experience) VALUES (?, ?, ?, ?)',
      [membershipId, details.occupation, industryId, details.experience]);
  } else if (role === 'investor') {
    const [profile] = await connection.execute('INSERT INTO investor_profiles (account_role_id, investor_type, min_amount, max_amount) VALUES (?, ?, ?, ?)',
      [membershipId, details.investorType, details.minAmount, details.maxAmount]);
    await writeSelections(connection, role, profile.insertId, { industries: details.industries, stagePreference: details.stage });
  } else {
    await entryId(connection, 'skill_proficiency', details.level, 'level');
    const [profile] = await connection.execute('INSERT INTO professional_profiles (account_role_id, professional_title, experience_level, availability_hours_per_week, available_from) VALUES (?, ?, ?, ?, ?)',
      [membershipId, details.title, details.level, details.hours, details.availableFrom]);
    for (const skill of details.skills) {
      const id = await entryId(connection, 'skill', skill, 'skills');
      await connection.execute('INSERT INTO professional_primary_skills (professional_profile_id, skill_entry_id) VALUES (?, ?)', [profile.insertId, id]);
    }
  }
}

module.exports = { SIGNUP_MIGRATION, getSignupResources, validateSignup, writeSignupProfile };
