const { ApiError } = require('../../middleware/api-error');

const COMMON = new Set(['displayName', 'bio', 'experiences']);
const ROLE_FIELDS = {
  founder: COMMON,
  investor: new Set([
    'displayName', 'bio', 'investorType', 'availableAmount', 'minAmount',
    'maxAmount', 'locationPreference', 'involvementLevel',
  ]),
  professional: new Set([
    ...COMMON, 'availabilityHoursPerWeek', 'availableFrom', 'compensationType',
    'compensationMin', 'compensationMax', 'equityPct',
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
    const allowed = professional
      ? new Set(['roleTitle', 'organisation', 'durationMonths'])
      : new Set(['roleTitle', 'durationMonths']);
    Object.keys(item).filter((key) => !allowed.has(key)).forEach((key) =>
      fields.push(fieldError(`experiences[${index}].${key}`, 'Unknown field.')),
    );
    if (typeof item.roleTitle !== 'string' || !item.roleTitle.trim() || item.roleTitle.trim().length > 120) {
      fields.push(fieldError(`experiences[${index}].roleTitle`, 'Role title is required and must be at most 120 characters.'));
    }
    optionalText(item.organisation, `experiences[${index}].organisation`, fields, 160);
    if (item.durationMonths !== undefined && item.durationMonths !== null &&
      (!Number.isInteger(item.durationMonths) || item.durationMonths < 0 || item.durationMonths > 1200)) {
      fields.push(fieldError(`experiences[${index}].durationMonths`, 'Duration must be 0 to 1200 whole months.'));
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
  if (body.displayName !== undefined && body.displayName !== null && !body.displayName.trim()) fields.push(fieldError('displayName', 'Display name cannot be empty.'));
  if (role === 'founder') experiences(body.experiences, false, fields);
  if (role === 'investor') {
    if (body.investorType !== undefined && body.investorType !== null && !['large', 'small_micro'].includes(body.investorType)) fields.push(fieldError('investorType', 'Investor type must be large or small_micro.'));
    ['availableAmount', 'minAmount', 'maxAmount'].forEach((key) => optionalDecimal(body[key], key, fields));
    optionalText(body.locationPreference, 'locationPreference', fields, 160);
    optionalText(body.involvementLevel, 'involvementLevel', fields, 40);
    if (body.minAmount && body.maxAmount && Number(body.minAmount) > Number(body.maxAmount)) fields.push(fieldError('maxAmount', 'Maximum amount must be at least the minimum amount.'));
  }
  if (role === 'professional') {
    experiences(body.experiences, true, fields);
    if (body.availabilityHoursPerWeek !== undefined && body.availabilityHoursPerWeek !== null && (!Number.isInteger(body.availabilityHoursPerWeek) || body.availabilityHoursPerWeek < 0 || body.availabilityHoursPerWeek > 168)) fields.push(fieldError('availabilityHoursPerWeek', 'Availability must be 0 to 168 whole hours.'));
    if (body.availableFrom !== undefined && body.availableFrom !== null && !/^\d{4}-\d{2}-\d{2}$/.test(body.availableFrom)) fields.push(fieldError('availableFrom', 'Available-from date must use YYYY-MM-DD.'));
    if (body.compensationType !== undefined && body.compensationType !== null && !['salary', 'equity', 'hybrid'].includes(body.compensationType)) fields.push(fieldError('compensationType', 'Compensation type must be salary, equity, or hybrid.'));
    ['compensationMin', 'compensationMax'].forEach((key) => optionalDecimal(body[key], key, fields));
    optionalDecimal(body.equityPct, 'equityPct', fields, 100);
    if (body.compensationMin && body.compensationMax && Number(body.compensationMin) > Number(body.compensationMax)) fields.push(fieldError('compensationMax', 'Maximum compensation must be at least the minimum compensation.'));
  }
  if (fields.length) throw new ApiError(400, 'VALIDATION_FAILED', 'Request validation failed', fields);
  return body;
}

module.exports = { validateProfileInput };
