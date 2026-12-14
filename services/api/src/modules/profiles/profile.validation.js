const { ApiError } = require('../../middleware/api-error');
const { normalizeSelections } = require('./profile.catalog');

const PERSONAL_FIELDS = ['displayName', 'bio', 'headline', 'location'];
const COMMON = new Set([...PERSONAL_FIELDS, 'experiences', 'projects']);
const ROLE_FIELDS = {
  founder: new Set([...COMMON, 'primaryIndustryCode', 'relevantExperience']),
  investor: new Set([
    ...PERSONAL_FIELDS, 'investorType', 'availableAmount', 'minAmount',
    'maxAmount', 'locationPreference', 'involvementLevel', 'involvementPreference',
    'industries', 'stagePreference', 'riskPreference',
  ]),
  professional: new Set([
    ...COMMON, 'availabilityHoursPerWeek', 'availableFrom', 'compensationType',
    'compensationMin', 'compensationMax', 'equityPct',
    'skills', 'primarySkillCodes', 'experienceLevel', 'professionalExperienceLevel', 'availabilityCommitment',
  ]),
};

function fieldError(field, message) { return { field, message }; }
function optionalText(value, field, fields, max) {
  if (value === undefined || value === null) return;
  if (typeof value !== 'string' || value.trim().length > max) {
    fields.push(fieldError(field, `${field} must be text of at most ${max} characters.`));
  }
}
function optionalDecimal(value, field, fields, max = 9999999999999.99) {
  if (value === undefined || value === null || value === '') return;
  if (typeof value !== 'string' || !/^\d+(\.\d{1,2})?$/.test(value) || Number(value) > max) {
    fields.push(fieldError(field, `${field} must be a non-negative decimal with at most two decimal places.`));
  }
}

function validateProfileRange(role, input, stored = {}) {
  const pair = role === 'investor' ? ['minAmount', 'maxAmount', 'min_amount', 'max_amount']
    : role === 'professional' ? ['compensationMin', 'compensationMax', 'compensation_min', 'compensation_max']
    : null;
  if (!pair) return;
  const [minKey, maxKey, minColumn, maxColumn] = pair;
  if (!Object.hasOwn(input, minKey) && !Object.hasOwn(input, maxKey)) return;
  const min = Object.hasOwn(input, minKey) ? input[minKey] : stored[minColumn];
  const max = Object.hasOwn(input, maxKey) ? input[maxKey] : stored[maxColumn];
  if (min != null && min !== '' && max != null && max !== '' && Number(min) > Number(max)) {
    const field = Object.hasOwn(input, maxKey) ? maxKey : minKey;
    throw new ApiError(400, 'VALIDATION_FAILED', 'Request validation failed', [
      fieldError(field, 'Minimum must not exceed maximum.'),
    ]);
  }
}

function validDate(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function experiences(value, professional, fields) {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.length > 20) {
    fields.push(fieldError('experiences', 'experiences must be an array of at most 20 entries.'));
    return;
  }
  value.forEach((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      fields.push(fieldError(`experiences[${index}]`, 'Experience must be an object.'));
      return;
    }
    const allowed = new Set(['roleTitle', 'organisation', 'durationMonths', 'industryCode', 'startDate', 'endDate', 'current', 'description']);
    Object.keys(item).filter((key) => !allowed.has(key)).forEach((key) =>
      fields.push(fieldError(`experiences[${index}].${key}`, 'Unknown field.')),
    );
    if (typeof item.roleTitle !== 'string' || !item.roleTitle.trim() || item.roleTitle.trim().length > 120) {
      fields.push(fieldError(`experiences[${index}].roleTitle`, 'Role title is required and must be at most 120 characters.'));
    }
    optionalText(item.organisation, `experiences[${index}].organisation`, fields, 160);
    if ((!professional || item.industryCode != null) && (typeof item.industryCode !== 'string' || !/^[a-z0-9_]{1,60}$/i.test(item.industryCode.trim()))) {
      fields.push(fieldError(`experiences[${index}].industryCode`, 'Select an industry from the available catalog.'));
    }
    optionalText(item.description, `experiences[${index}].description`, fields, 2000);
    for (const key of ['startDate', 'endDate']) {
      if (item[key] != null && !validDate(item[key])) fields.push(fieldError(`experiences[${index}].${key}`, 'Enter a valid date (YYYY-MM-DD).'));
    }
    if (item.current !== undefined && typeof item.current !== 'boolean') fields.push(fieldError(`experiences[${index}].current`, 'Choose current or past.'));
    if (item.endDate && (item.current === true || (item.startDate && item.startDate > item.endDate))) {
      fields.push(fieldError(`experiences[${index}].endDate`, 'End date cannot precede the start or be set for a current role.'));
    }
    if (item.durationMonths !== undefined && item.durationMonths !== null &&
      (!Number.isInteger(item.durationMonths) || item.durationMonths < 0 || item.durationMonths > 1200)) {
      fields.push(fieldError(`experiences[${index}].durationMonths`, 'Duration must be 0 to 1200 whole months.'));
    }
  });
}

function validateProjects(projects, fields) {
  if (projects === undefined) return;
  if (!Array.isArray(projects) || projects.length > 20) {
    fields.push(fieldError('projects', 'Enter at most 20 projects.'));
    return;
  }
  projects.forEach((item, index) => {
    const key = `projects[${index}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      fields.push(fieldError(key, 'Enter a project.'));
      return;
    }
    const allowed = ['title', 'contribution', 'year', 'description', 'skillCodes', 'url'];
    for (const field of Object.keys(item)) if (!allowed.includes(field)) fields.push(fieldError(`${key}.${field}`, 'Unknown field.'));
    for (const [field, limit] of [['title', 120], ['contribution', 160]]) {
      if (typeof item[field] !== 'string' || !item[field].trim()) fields.push(fieldError(`${key}.${field}`, 'This field is required.'));
      else optionalText(item[field], `${key}.${field}`, fields, limit);
    }
    optionalText(item.description, `${key}.description`, fields, 2000);
    if (item.year != null && (!Number.isInteger(item.year) || item.year < 1000 || item.year > 9999)) fields.push(fieldError(`${key}.year`, 'Enter a four-digit year.'));
    const codes = item.skillCodes;
    if (codes !== undefined && (!Array.isArray(codes) || codes.length > 100 || codes.some((code) => typeof code !== 'string' || !/^[a-z0-9_]{1,60}$/.test(code)) || new Set(codes).size !== codes.length)) {
      fields.push(fieldError(`${key}.skillCodes`, 'Select distinct skills from the catalog.'));
    }
    if (item.url != null) {
      const url = typeof item.url === 'string' ? item.url.trim() : '';
      let valid = false;
      if (url.length <= 2048 && /^https?:\/\/[^/\s\\][^\s\\]*$/i.test(url)) {
        try {
          const parsed = new URL(url);
          valid = Boolean(parsed.hostname && !parsed.username && !parsed.password);
        } catch { /* Invalid URL */ }
      }
      if (!valid) fields.push(fieldError(`${key}.url`, 'Enter a valid HTTP or HTTPS link without credentials.'));
    }
  });
}

function validateProfileInput(role, body) {
  const fields = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'VALIDATION_FAILED', 'Request validation failed', [fieldError('body', 'Request body must be an object.')]);
  }
  const allowed = ROLE_FIELDS[role];
  Object.keys(body).filter((key) => !allowed.has(key)).forEach((key) => fields.push(fieldError(key, 'Unknown field.')));
  optionalText(body.displayName, 'displayName', fields, 120);
  optionalText(body.bio, 'bio', fields, 5000);
  optionalText(body.headline, 'headline', fields, 120);
  optionalText(body.location, 'location', fields, 160);
  optionalText(body.primaryIndustryCode, 'primaryIndustryCode', fields, 120);
  optionalText(body.relevantExperience, 'relevantExperience', fields, 2000);
  if (typeof body.displayName === 'string' && !body.displayName.trim()) fields.push(fieldError('displayName', 'Display name cannot be empty.'));
  if (role === 'founder') experiences(body.experiences, false, fields);
  if (role !== 'investor') validateProjects(body.projects, fields);
  if (role === 'investor') {
    if (body.investorType !== undefined && body.investorType !== null && !['large', 'small_micro'].includes(body.investorType)) fields.push(fieldError('investorType', 'Investor type must be large or small_micro.'));
    ['availableAmount', 'minAmount', 'maxAmount'].forEach((key) => optionalDecimal(body[key], key, fields));
    optionalText(body.locationPreference, 'locationPreference', fields, 160);
    optionalText(body.involvementLevel, 'involvementLevel', fields, 40);
    // Structured preference is a separate private signal; legacy free text stays untouched.
    if (body.involvementPreference != null && !['passive', 'advisory', 'hands_on', 'flexible'].includes(body.involvementPreference)) fields.push(fieldError('involvementPreference', 'Choose a supported involvement preference.'));
  }
  if (role === 'professional') {
    experiences(body.experiences, true, fields);
    if (body.availabilityHoursPerWeek !== undefined && body.availabilityHoursPerWeek !== null && (!Number.isInteger(body.availabilityHoursPerWeek) || body.availabilityHoursPerWeek < 0 || body.availabilityHoursPerWeek > 168)) fields.push(fieldError('availabilityHoursPerWeek', 'Availability must be 0 to 168 whole hours.'));
    if (body.availableFrom !== undefined && body.availableFrom !== null && !validDate(body.availableFrom)) fields.push(fieldError('availableFrom', 'Enter a valid calendar date in YYYY-MM-DD format.'));
    if (body.professionalExperienceLevel != null && !['entry', 'experienced', 'expert'].includes(body.professionalExperienceLevel)) fields.push(fieldError('professionalExperienceLevel', 'Choose a supported professional experience level.'));
    if (body.availabilityCommitment != null && !['part_time', 'full_time', 'flexible'].includes(body.availabilityCommitment)) fields.push(fieldError('availabilityCommitment', 'Choose a supported availability commitment.'));
    if (body.compensationType !== undefined && body.compensationType !== null && !['salary', 'equity', 'hybrid'].includes(body.compensationType)) fields.push(fieldError('compensationType', 'Compensation type must be salary, equity, or hybrid.'));
    ['compensationMin', 'compensationMax'].forEach((key) => optionalDecimal(body[key], key, fields));
    optionalDecimal(body.equityPct, 'equityPct', fields, 100);
  }
  if (fields.length) throw new ApiError(400, 'VALIDATION_FAILED', 'Request validation failed', fields);
  validateProfileRange(role, body);
  return normalizeSelections(body);
}

module.exports = { validateProfileInput, validateProfileRange };
