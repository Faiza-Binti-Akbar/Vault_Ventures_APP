const { validateProfileRange } = require('./profile.validation');
const { ApiError } = require('../../middleware/api-error');
const { VERSION: ROLE_VERSION, accountRoles, resolveRole, mutateRole } = require('./profile.roles');
const { fields: catalogFields, listCatalog, readSelections, writeSelections, entryId } = require('./profile.catalog');

const REQUIRED_PROFILE_MIGRATION = '20261129120000_founder_experience_industry';
const CATALOG_MIGRATION = '20261128120000_participant_profile_catalog_schema';
const SIGNUP_PROFILE_MIGRATION = '20261129130000_participant_signup_profile';
const INVESTOR_HEADLINE_MIGRATION = '20261202120000_investor_profile_headline';
const PORTFOLIO_MIGRATION = '20261202130000_participant_experience_portfolio';
const MATCHING_ALIGNMENT_MIGRATION = '20261213121000_matching_profile_alignment';

const PROFILE_TABLE = {
  founder: 'founder_profiles', investor: 'investor_profiles', professional: 'professional_profiles',
};

const expandedColumns = {
  organisation: 'organisation', industryCode: 'industry_entry_id', startDate: 'started_on',
  endDate: 'ended_on', current: 'is_current', description: 'description',
};

async function saveExperiences(connection, role, profileId, experiences, expanded = false) {
  const table = role === 'founder' ? 'founder_experiences' : 'professional_experiences';
  const ownerColumn = role === 'founder' ? 'founder_profile_id' : 'professional_profile_id';
  const columns = role === 'founder'
    ? ['role_title', 'duration_months', 'industry_entry_id']
    : ['role_title', 'duration_months', 'organisation'];
  const [existing] = await connection.execute(
    `SELECT id, sort_order, ${columns.join(', ')}${expanded
      ? ", DATE_FORMAT(started_on, '%Y-%m-%d') AS started_on, DATE_FORMAT(ended_on, '%Y-%m-%d') AS ended_on, is_current"
      : ''} FROM ${table}
     WHERE ${ownerColumn} = ? ORDER BY sort_order, id FOR UPDATE`, [profileId],
  );
  const remaining = [...existing];
  for (const [index, item] of experiences.entries()) {
    const values = [item.roleTitle.trim(), item.durationMonths ?? null];
    if (role === 'professional') values.push(item.organisation?.trim() || null);
    else values.push(await entryId(connection, 'industry', item.industryCode.trim().toLowerCase(), `experiences[${index}].industryCode`));
    const extras = {};
    if (expanded) for (const [key, column] of Object.entries(expandedColumns)) {
      if (columns.includes(column) || !Object.hasOwn(item, key)) continue;
      extras[column] = key === 'industryCode' && item[key]
        ? await entryId(connection, 'industry', item[key].trim().toLowerCase(), `experiences[${index}].industryCode`)
        : key === 'current' ? Number(item[key]) : item[key]?.trim() || null;
    }
    const match = remaining.findIndex((row) => columns.every((column, i) => row[column] === values[i]));
    if (match >= 0) {
      const [row] = remaining.splice(match, 1);
      const candidate = { ...row, ...extras };
      if (candidate.ended_on && (candidate.is_current || (candidate.started_on && candidate.started_on > candidate.ended_on))) {
        throw new ApiError(400, 'VALIDATION_FAILED', 'Invalid experience dates.', [{
          field: `experiences[${index}].endDate`, message: 'End date cannot precede the start or be set for a current role.',
        }]);
      }
      if (Object.keys(extras).length) await connection.execute(
        `UPDATE ${table} SET sort_order = ?, ${Object.keys(extras).map((column) => `${column} = ?`).join(', ')} WHERE id = ? AND ${ownerColumn} = ?`,
        [index, ...Object.values(extras), row.id, profileId],
      );
      else if (row.sort_order !== index) await connection.execute(
        `UPDATE ${table} SET sort_order = ? WHERE id = ? AND ${ownerColumn} = ?`, [index, row.id, profileId],
      );
    } else {
      const allColumns = [...columns, ...Object.keys(extras)];
      const placeholders = allColumns.map(() => '?').join(', ');
      await connection.execute(
        `INSERT INTO ${table} (${ownerColumn}, ${allColumns.join(', ')}, sort_order)
         VALUES (?, ${placeholders}, ?)`, [profileId, ...values, ...Object.values(extras), index],
      );
    }
  }
  for (const row of remaining) {
    await connection.execute(`DELETE FROM ${table} WHERE id = ? AND ${ownerColumn} = ?`, [row.id, profileId]);
  }
}

async function readProjects(connection, accountRoleId) {
  const [rows] = await connection.execute(`SELECT p.id, p.title, p.contribution, p.project_year AS year,
    p.description, p.external_url AS url, e.value_code AS skill
    FROM participant_projects p LEFT JOIN participant_project_skills s ON s.project_id = p.id
    LEFT JOIN reference_list_entries e ON e.id = s.skill_entry_id
    WHERE p.account_role_id = ? ORDER BY p.sort_order, p.id, e.sort_order, e.id`, [accountRoleId]);
  const projects = new Map();
  for (const { id, skill, ...data } of rows) {
    if (!projects.has(id)) projects.set(id, { ...data, skillCodes: [] });
    if (skill) projects.get(id).skillCodes.push(skill);
  }
  return [...projects.values()];
}

async function saveProjects(connection, accountRoleId, projects) {
  await connection.execute('DELETE FROM participant_projects WHERE account_role_id = ?', [accountRoleId]);
  for (const [index, item] of projects.entries()) {
    const [result] = await connection.execute(`INSERT INTO participant_projects
      (account_role_id, title, contribution, project_year, description, external_url, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, [accountRoleId, item.title.trim(), item.contribution.trim(),
      item.year ?? null, item.description?.trim() || null, item.url?.trim() || null, index]);
    for (const code of item.skillCodes ?? []) {
      const skillId = await entryId(connection, 'skill', code, `projects[${index}].skillCodes`);
      await connection.execute('INSERT INTO participant_project_skills (project_id, skill_entry_id) VALUES (?, ?)', [result.insertId, skillId]);
    }
  }
}

class MySqlProfileRepository {
  constructor(pool, { demoRolesEnabled = false } = {}) {
    this.pool = pool;
    this.demoRolesEnabled = demoRolesEnabled;
  }
  async roleReady() {
    if (!this.demoRolesEnabled) return false;
    const [rows] = await this.pool.execute('SELECT version FROM schema_migrations WHERE version = ?', [ROLE_VERSION]);
    return rows.length === 1;
  }
  async changeRole(accountId, body, enrollment) {
    if (!(await this.assertReady()) || !(await this.roleReady())) {
      throw new ApiError(503, 'ROLE_MANAGEMENT_UNAVAILABLE', 'Demo role management requires its approved migration and configuration.');
    }
    return mutateRole(this.pool, accountId, body, enrollment);
  }
  async assertReady() {
    const [rows] = await this.pool.execute('SELECT version FROM schema_migrations WHERE version = ? LIMIT 1', [REQUIRED_PROFILE_MIGRATION]);
    return rows.length === 1;
  }
  async catalogReady() {
    const [rows] = await this.pool.execute('SELECT version FROM schema_migrations WHERE version = ?', [CATALOG_MIGRATION]);
    return rows.length === 1;
  }
  async getCatalog(list) {
    if (!(await this.catalogReady())) throw new ApiError(503, 'PROFILE_CATALOG_REQUIRED', 'Profile catalog is not installed');
    return listCatalog(this.pool, list);
  }
  async resolveSoleRole(accountDbId) {
    if (await this.roleReady()) return resolveRole(await accountRoles(this.pool, accountDbId));
    const [rows] = await this.pool.execute(
      `SELECT id, role_code FROM account_roles
        WHERE account_id = ? AND removed_at IS NULL ORDER BY id`, [accountDbId],
    );
    return rows;
  }
  async getProfile(accountDbId, accountRoleId, role) {
    const table = PROFILE_TABLE[role];
    const [signupMigrations] = await this.pool.execute(
      'SELECT version FROM schema_migrations WHERE version = ?', [SIGNUP_PROFILE_MIGRATION],
    );
    const signupReady = signupMigrations.length > 0;
    const [accountRows] = await this.pool.execute(
      signupReady ? 'SELECT display_name, phone_e164, phone_verified_at, location FROM accounts WHERE id = ? LIMIT 1'
        : 'SELECT display_name FROM accounts WHERE id = ? LIMIT 1', [accountDbId],
    );
    const [profileRows] = await this.pool.execute(`SELECT * FROM ${table} WHERE account_role_id = ? LIMIT 1`, [accountRoleId]);
    const profile = profileRows[0] ?? null;
    const [portfolioVersions] = role !== 'investor'
      ? await this.pool.execute('SELECT version FROM schema_migrations WHERE version = ?', [PORTFOLIO_MIGRATION])
      : [[]];
    const expanded = portfolioVersions.length > 0;
    let experienceRows = [];
    if (profile && role === 'founder') [experienceRows] = await this.pool.execute(`SELECT x.*, e.value_code AS industry_code
      FROM founder_experiences x LEFT JOIN reference_list_entries e ON e.id = x.industry_entry_id
      WHERE x.founder_profile_id = ? ORDER BY x.sort_order, x.id`, [profile.id]);
    if (profile && role === 'professional') [experienceRows] = await this.pool.execute(expanded
      ? `SELECT x.*, e.value_code AS industry_code FROM professional_experiences x
          LEFT JOIN reference_list_entries e ON e.id = x.industry_entry_id
          WHERE x.professional_profile_id = ? ORDER BY x.sort_order, x.id`
      : 'SELECT role_title, organisation, duration_months FROM professional_experiences WHERE professional_profile_id = ? ORDER BY sort_order, id', [profile.id]);
    const selections = profile && role !== 'founder' && await this.catalogReady()
      ? await readSelections(this.pool, role, profile) : {};
    if (expanded) selections.projects = await readProjects(this.pool, accountRoleId);
    if (signupReady) {
      selections.phone = accountRows[0]?.phone_e164 ?? null;
      selections.phoneVerified = Boolean(selections.phone && accountRows[0]?.phone_verified_at);
      selections.location = accountRows[0]?.location ?? null;
      if (role === 'founder') {
        selections.occupation = profile?.current_occupation ?? null;
        selections.relevantExperience = profile?.relevant_experience ?? null;
        selections.primaryIndustryCode = null;
      }
      if (role === 'professional') selections.professionalTitle = profile?.professional_title ?? null;
      if (role === 'founder' && profile?.signup_industry_id) {
        const [[industry]] = await this.pool.execute('SELECT value_code, label FROM reference_list_entries WHERE id = ?', [profile.signup_industry_id]);
        Object.assign(selections, { signupIndustry: industry?.label, primaryIndustryCode: industry?.value_code ?? null });
      }
      if (role === 'professional' && profile) {
        const [skills] = await this.pool.execute('SELECT e.value_code AS code, e.label FROM professional_primary_skills s JOIN reference_list_entries e ON e.id = s.skill_entry_id WHERE s.professional_profile_id = ? ORDER BY e.sort_order, e.id', [profile.id]);
        Object.assign(selections, { experienceLevel: profile.experience_level, primarySkills: skills.map(({ label }) => label), primarySkillCodes: skills.map(({ code }) => code) });
      }
    }
    return { displayName: accountRows[0]?.display_name ?? null, profile, experiences: experienceRows, selections };
  }
  async updateProfile({ accountDbId, accountRoleId, role, input }) {
    const alignmentFields = role === 'investor' ? ['involvementPreference'] : role === 'professional' ? ['availabilityCommitment', 'professionalExperienceLevel'] : [];
    if (alignmentFields.some((field) => Object.hasOwn(input, field))) {
      const [alignment] = await this.pool.execute('SELECT version FROM schema_migrations WHERE version = ?', [MATCHING_ALIGNMENT_MIGRATION]);
      if (!alignment.length) throw new ApiError(503, 'PROFILE_ALIGNMENT_REQUIRED', 'Profile matching fields are unavailable until the approved alignment migration is installed.');
    }
    const checkActive = await this.roleReady();
    const writesCatalog = catalogFields.some((field) => Object.hasOwn(input, field)) ||
      (role === 'founder' && Object.hasOwn(input, 'experiences'));
    if (writesCatalog && !(await this.catalogReady())) throw new ApiError(503, 'PROFILE_CATALOG_REQUIRED', 'Profile catalog is not installed');
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      let expanded = false;
      if (input.experiences || input.projects) {
        const [versions] = await connection.execute('SELECT version FROM schema_migrations WHERE version = ?', [PORTFOLIO_MIGRATION]);
        expanded = versions.length > 0;
        const needsExpansion = input.projects || input.experiences?.some((item) =>
          Object.keys(expandedColumns).some((key) => key !== (role === 'founder' ? 'industryCode' : 'organisation') && Object.hasOwn(item, key)));
        if (needsExpansion && !expanded) throw new ApiError(503, 'PROFILE_SCHEMA_REQUIRED', 'Experience and project changes require the current profile schema.');
      }
      if (checkActive) {
        await connection.execute('SELECT id FROM accounts WHERE id = ? FOR UPDATE', [accountDbId]);
        const [active] = resolveRole(await accountRoles(connection, accountDbId, true));
        if (!active || String(active.id) !== String(accountRoleId)) {
          throw new ApiError(409, 'ACTIVE_ROLE_CHANGED', 'Your active role changed. Reopen the profile before saving.');
        }
      }
      if (Object.hasOwn(input, 'displayName')) await connection.execute('UPDATE accounts SET display_name = ? WHERE id = ?', [input.displayName?.trim() || null, accountDbId]);
      const writesLocation = Object.hasOwn(input, 'location');
      const writesHeadline = Object.hasOwn(input, 'headline');
      const writesFounderBackground = role === 'founder' &&
        (Object.hasOwn(input, 'primaryIndustryCode') || Object.hasOwn(input, 'relevantExperience'));
      const writesProfessionalIdentity = role === 'professional' &&
        (Object.hasOwn(input, 'primarySkillCodes') || Object.hasOwn(input, 'experienceLevel'));
      if (writesLocation || writesHeadline || writesFounderBackground || writesProfessionalIdentity) {
        const versions = [];
        if (writesLocation || role !== 'investor') versions.push(SIGNUP_PROFILE_MIGRATION);
        if (writesHeadline && role === 'investor') versions.push(INVESTOR_HEADLINE_MIGRATION);
        for (const version of versions) {
          const [rows] = await connection.execute('SELECT version FROM schema_migrations WHERE version = ?', [version]);
          if (!rows.length) throw new ApiError(503, 'PROFILE_SCHEMA_REQUIRED', 'Profile editing requires the current profile schema.');
        }
        if (writesLocation) await connection.execute('UPDATE accounts SET location = ? WHERE id = ?', [input.location?.trim() || null, accountDbId]);
      }
      let profileId;
      if (role === 'founder') {
        await connection.execute(`INSERT INTO founder_profiles (account_role_id, bio) VALUES (?, ?)
          ON DUPLICATE KEY UPDATE bio = IF(?, VALUES(bio), bio)`, [accountRoleId, input.bio?.trim() || null, Object.hasOwn(input, 'bio')]);
        [[{ id: profileId }]] = await connection.execute('SELECT id FROM founder_profiles WHERE account_role_id = ?', [accountRoleId]);
        if (Object.hasOwn(input, 'primaryIndustryCode')) {
          const code = input.primaryIndustryCode?.trim();
          const industryId = code ? await entryId(connection, 'industry', code, 'primaryIndustryCode') : null;
          await connection.execute('UPDATE founder_profiles SET signup_industry_id = ? WHERE id = ?', [industryId, profileId]);
        }
        if (Object.hasOwn(input, 'relevantExperience')) {
          await connection.execute('UPDATE founder_profiles SET relevant_experience = ? WHERE id = ?', [input.relevantExperience?.trim() || null, profileId]);
        }
        if (Object.hasOwn(input, 'experiences')) {
          await saveExperiences(connection, role, profileId, input.experiences, expanded);
        }
      } else if (role === 'investor') {
        const fields = ['bio', 'investorType', 'availableAmount', 'minAmount', 'maxAmount', 'locationPreference', 'involvementLevel', 'involvementPreference'];
        const columns = { bio: 'bio', investorType: 'investor_type', availableAmount: 'available_amount', minAmount: 'min_amount', maxAmount: 'max_amount', locationPreference: 'location_preference', involvementLevel: 'involvement_level', involvementPreference: 'involvement_preference' };
        await connection.execute('INSERT INTO investor_profiles (account_role_id) VALUES (?) ON DUPLICATE KEY UPDATE account_role_id = account_role_id', [accountRoleId]);
        const [[stored]] = await connection.execute('SELECT min_amount, max_amount FROM investor_profiles WHERE account_role_id = ? FOR UPDATE', [accountRoleId]);
        validateProfileRange(role, input, stored);
        for (const field of fields) if (Object.hasOwn(input, field)) await connection.execute(`UPDATE investor_profiles SET ${columns[field]} = ? WHERE account_role_id = ?`, [typeof input[field] === 'string' ? input[field].trim() || null : input[field], accountRoleId]);
      } else {
        const fields = ['bio', 'availabilityHoursPerWeek', 'availabilityCommitment', 'professionalExperienceLevel', 'availableFrom', 'compensationType', 'compensationMin', 'compensationMax', 'equityPct'];
        const columns = { bio: 'bio', availabilityHoursPerWeek: 'availability_hours_per_week', availabilityCommitment: 'availability_commitment', professionalExperienceLevel: 'professional_experience_level', availableFrom: 'available_from', compensationType: 'compensation_type', compensationMin: 'compensation_min', compensationMax: 'compensation_max', equityPct: 'equity_pct' };
        await connection.execute('INSERT INTO professional_profiles (account_role_id) VALUES (?) ON DUPLICATE KEY UPDATE account_role_id = account_role_id', [accountRoleId]);
        const [[stored]] = await connection.execute('SELECT compensation_min, compensation_max FROM professional_profiles WHERE account_role_id = ? FOR UPDATE', [accountRoleId]);
        validateProfileRange(role, input, stored);
        for (const field of fields) if (Object.hasOwn(input, field)) await connection.execute(`UPDATE professional_profiles SET ${columns[field]} = ? WHERE account_role_id = ?`, [typeof input[field] === 'string' ? input[field].trim() || null : input[field], accountRoleId]);
        [[{ id: profileId }]] = await connection.execute('SELECT id FROM professional_profiles WHERE account_role_id = ?', [accountRoleId]);
        if (Object.hasOwn(input, 'experiences')) {
          await saveExperiences(connection, role, profileId, input.experiences, expanded);
        }
      }
      if (writesHeadline) {
        const column = { founder: 'current_occupation', investor: 'headline', professional: 'professional_title' }[role];
        await connection.execute(`UPDATE ${PROFILE_TABLE[role]} SET ${column} = ? WHERE account_role_id = ?`, [input.headline?.trim() || null, accountRoleId]);
      }
      if (writesCatalog) {
        if (!profileId) [[{ id: profileId }]] = await connection.execute('SELECT id FROM investor_profiles WHERE account_role_id = ?', [accountRoleId]);
        await writeSelections(connection, role, profileId, input);
      }
      if (input.projects) await saveProjects(connection, accountRoleId, input.projects);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
  }
}

module.exports = { MySqlProfileRepository, REQUIRED_PROFILE_MIGRATION };
