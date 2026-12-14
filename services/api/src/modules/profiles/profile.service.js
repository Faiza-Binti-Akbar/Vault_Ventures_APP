const { ApiError } = require('../../middleware/api-error');
const { validateProfileInput } = require('./profile.validation');
const { demoCompletion } = require('./profile.completion');

function dateOnly(value) {
  if (!value) return null;
  if (typeof value === 'string') return value.slice(0, 10);
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return null;
}

function responseShape(role, row, demoEnabled = false) {
  const p = row.profile;
  const common = { displayName: row.displayName, bio: p?.bio ?? null };
  let profileFields = common;
  if (role === 'founder') profileFields = { ...common, experiences: row.experiences.map((e) => ({ roleTitle: e.role_title, durationMonths: e.duration_months, industryCode: e.industry_code ?? null })) };
  if (role === 'investor') profileFields = { ...common, investorType: p?.investor_type ?? null, availableAmount: p?.available_amount ?? null, minAmount: p?.min_amount ?? null, maxAmount: p?.max_amount ?? null, locationPreference: p?.location_preference ?? null, involvementLevel: p?.involvement_level ?? null, involvementPreference: p?.involvement_preference ?? null };
  if (role === 'professional') profileFields = { ...common, availabilityHoursPerWeek: p?.availability_hours_per_week ?? null, availabilityCommitment: p?.availability_commitment ?? null, professionalExperienceLevel: p?.professional_experience_level ?? null, availableFrom: dateOnly(p?.available_from), compensationType: p?.compensation_type ?? null, compensationMin: p?.compensation_min ?? null, compensationMax: p?.compensation_max ?? null, equityPct: p?.equity_pct ?? null, experiences: row.experiences.map((e) => ({ roleTitle: e.role_title, organisation: e.organisation, durationMonths: e.duration_months })) };
  const fields = { ...profileFields, ...row.selections };
  fields.experiences?.forEach((entry, index) => {
    const saved = row.experiences[index];
    if (saved.organisation != null) entry.organisation = saved.organisation;
    if (saved.industry_code != null) entry.industryCode = saved.industry_code;
    if (saved.started_on) entry.startDate = dateOnly(saved.started_on);
    if (saved.ended_on) entry.endDate = dateOnly(saved.ended_on);
    if (saved.is_current) entry.current = true;
    if (saved.description != null) entry.description = saved.description;
  });
  fields.headline = (role === 'founder' ? fields.occupation : role === 'professional' ? fields.professionalTitle : p?.headline) ?? null;
  const completeness = demoEnabled ? demoCompletion(role, fields) : { calculationStatus: 'pending_definition', percentage: null };
  return { roleCode: role, profileFields: fields, completeness };
}

class ProfileService {
  constructor(repository, { demoCompletionEnabled = false } = {}) {
    this.repository = repository;
    this.demoCompletionEnabled = demoCompletionEnabled;
  }
  async context(accountDbId) {
    if (!(await this.repository.assertReady())) throw new ApiError(503, 'PROFILE_SCHEMA_REQUIRED', 'Participant profiles are unavailable until the reviewed profile migration is explicitly applied');
    const roles = await this.repository.resolveSoleRole(accountDbId);
    if (roles.length !== 1) throw new ApiError(409, 'ACTIVE_ROLE_REQUIRED', 'Profile access requires one unambiguous active participant role');
    const [{ id, role_code: role }] = roles;
    if (!['founder', 'investor', 'professional'].includes(role)) throw new ApiError(403, 'ROLE_NOT_ALLOWED', 'Participant role cannot access profiles');
    return { accountRoleId: id, role };
  }
  async get(accountDbId) {
    const { accountRoleId, role } = await this.context(accountDbId);
    return responseShape(role, await this.repository.getProfile(accountDbId, accountRoleId, role), this.demoCompletionEnabled);
  }
  async update(accountDbId, body, expectedRole) {
    const { accountRoleId, role } = await this.context(accountDbId);
    if (expectedRole !== undefined && expectedRole !== role) throw new ApiError(409, 'ACTIVE_ROLE_CHANGED', 'Your active role changed. Reopen the profile before saving.');
    const input = validateProfileInput(role, body);
    await this.repository.updateProfile({ accountDbId, accountRoleId, role, input });
    return responseShape(role, await this.repository.getProfile(accountDbId, accountRoleId, role), this.demoCompletionEnabled);
  }
}

module.exports = { ProfileService, responseShape };
