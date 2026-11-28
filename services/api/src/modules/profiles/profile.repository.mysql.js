const { validateProfileRange } = require('./profile.validation');
const { ApiError } = require('../../middleware/api-error');
const { VERSION: ROLE_VERSION, accountRoles, resolveRole, mutateRole } = require('./profile.roles');
const { fields: catalogFields, listCatalog, readSelections, writeSelections } = require('./profile.catalog');

const REQUIRED_PROFILE_MIGRATION = '20261122120000_m04_participant_profiles';
const PROFILE_CORRECTION = '20261128120400_participant_profile_m04_corrections';
const CATALOG_MIGRATION = '20261128120100_participant_profile_demo_catalog';

const PROFILE_TABLE = {
  founder: 'founder_profiles', investor: 'investor_profiles', professional: 'professional_profiles',
};

async function saveExperiences(connection, role, profileId, experiences) {
  const table = role === 'founder' ? 'founder_experiences' : 'professional_experiences';
  const ownerColumn = role === 'founder' ? 'founder_profile_id' : 'professional_profile_id';
  const columns = role === 'founder'
    ? ['role_title', 'duration_months']
    : ['role_title', 'duration_months', 'organisation'];
  const [existing] = await connection.execute(
    `SELECT id, sort_order, ${columns.join(', ')} FROM ${table}
     WHERE ${ownerColumn} = ? ORDER BY sort_order, id FOR UPDATE`, [profileId],
  );
  const remaining = [...existing];
  for (const [index, item] of experiences.entries()) {
    const values = [item.roleTitle.trim(), item.durationMonths ?? null];
    if (role === 'professional') values.push(item.organisation?.trim() || null);
    const match = remaining.findIndex((row) => columns.every((column, i) => row[column] === values[i]));
    if (match >= 0) {
      const [row] = remaining.splice(match, 1);
      if (row.sort_order !== index) await connection.execute(
        `UPDATE ${table} SET sort_order = ? WHERE id = ? AND ${ownerColumn} = ?`, [index, row.id, profileId],
      );
    } else {
      const placeholders = columns.map(() => '?').join(', ');
      await connection.execute(
        `INSERT INTO ${table} (${ownerColumn}, ${columns.join(', ')}, sort_order)
         VALUES (?, ${placeholders}, ?)`, [profileId, ...values, index],
      );
    }
  }
  for (const row of remaining) {
    await connection.execute(`DELETE FROM ${table} WHERE id = ? AND ${ownerColumn} = ?`, [row.id, profileId]);
  }
}

class MySqlProfileRepository {
  constructor(pool, { demoRolesEnabled = false } = {}) {
    this.pool = pool;
    this.demoRolesEnabled = demoRolesEnabled;
  }
  async roleReady() {
    if (!this.demoRolesEnabled) return false;
    return this.hasMigrations([REQUIRED_PROFILE_MIGRATION, ROLE_VERSION, PROFILE_CORRECTION]);
  }
  async changeRole(accountId, body, enrollment) {
    if (!(await this.roleReady())) {
      throw new ApiError(503, 'ROLE_MANAGEMENT_UNAVAILABLE', 'Demo role management requires its approved migration and configuration.');
    }
    return mutateRole(this.pool, accountId, body, enrollment);
  }
  async assertReady() {
    return this.hasMigrations([REQUIRED_PROFILE_MIGRATION, PROFILE_CORRECTION]);
  }
  async hasMigrations(versions) {
    const query = 'SELECT version FROM schema_migrations WHERE version IN (' + versions.map(() => '?').join(', ') + ')';
    const [rows] = await this.pool.execute(query, versions);
    const applied = new Set(rows.map(({ version }) => version));
    return versions.every((version) => applied.has(version));
  }
  async catalogReady() {
    return this.hasMigrations([REQUIRED_PROFILE_MIGRATION, CATALOG_MIGRATION, PROFILE_CORRECTION]);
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
    const [accountRows] = await this.pool.execute('SELECT display_name FROM accounts WHERE id = ? LIMIT 1', [accountDbId]);
    const [profileRows] = await this.pool.execute(`SELECT * FROM ${table} WHERE account_role_id = ? LIMIT 1`, [accountRoleId]);
    const profile = profileRows[0] ?? null;
    let experienceRows = [];
    if (profile && role === 'founder') [experienceRows] = await this.pool.execute('SELECT role_title, duration_months FROM founder_experiences WHERE founder_profile_id = ? ORDER BY sort_order, id', [profile.id]);
    if (profile && role === 'professional') [experienceRows] = await this.pool.execute('SELECT role_title, organisation, duration_months FROM professional_experiences WHERE professional_profile_id = ? ORDER BY sort_order, id', [profile.id]);
    const selections = profile && role !== 'founder' && await this.catalogReady()
      ? await readSelections(this.pool, role, profile) : {};
    return { displayName: accountRows[0]?.display_name ?? null, profile, experiences: experienceRows, selections };
  }
  async updateProfile({ accountDbId, accountRoleId, role, input }) {
    const checkActive = await this.roleReady();
    const writesCatalog = catalogFields.some((field) => Object.hasOwn(input, field));
    if (writesCatalog && !(await this.catalogReady())) throw new ApiError(503, 'PROFILE_CATALOG_REQUIRED', 'Profile catalog is not installed');
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      if (checkActive) {
        await connection.execute('SELECT id FROM accounts WHERE id = ? FOR UPDATE', [accountDbId]);
        const [active] = resolveRole(await accountRoles(connection, accountDbId, true));
        if (!active || String(active.id) !== String(accountRoleId)) {
          throw new ApiError(409, 'ACTIVE_ROLE_CHANGED', 'Your active role changed. Reopen the profile before saving.');
        }
      }
      if (Object.hasOwn(input, 'displayName')) await connection.execute('UPDATE accounts SET display_name = ? WHERE id = ?', [input.displayName?.trim() || null, accountDbId]);
      let profileId;
      if (role === 'founder') {
        await connection.execute(`INSERT INTO founder_profiles (account_role_id, bio) VALUES (?, ?)
          ON DUPLICATE KEY UPDATE bio = IF(?, VALUES(bio), bio)`, [accountRoleId, input.bio?.trim() || null, Object.hasOwn(input, 'bio')]);
        [[{ id: profileId }]] = await connection.execute('SELECT id FROM founder_profiles WHERE account_role_id = ?', [accountRoleId]);
        if (Object.hasOwn(input, 'experiences')) {
          await saveExperiences(connection, role, profileId, input.experiences);
        }
      } else if (role === 'investor') {
        const fields = ['bio', 'investorType', 'availableAmount', 'minAmount', 'maxAmount', 'locationPreference', 'involvementLevel'];
        const columns = { bio: 'bio', investorType: 'investor_type', availableAmount: 'available_amount', minAmount: 'min_amount', maxAmount: 'max_amount', locationPreference: 'location_preference', involvementLevel: 'involvement_level' };
        await connection.execute('INSERT INTO investor_profiles (account_role_id) VALUES (?) ON DUPLICATE KEY UPDATE account_role_id = account_role_id', [accountRoleId]);
        const [[stored]] = await connection.execute('SELECT min_amount, max_amount FROM investor_profiles WHERE account_role_id = ? FOR UPDATE', [accountRoleId]);
        validateProfileRange(role, input, stored);
        for (const field of fields) if (Object.hasOwn(input, field)) await connection.execute(`UPDATE investor_profiles SET ${columns[field]} = ? WHERE account_role_id = ?`, [typeof input[field] === 'string' ? input[field].trim() || null : input[field], accountRoleId]);
      } else {
        const fields = ['bio', 'availabilityHoursPerWeek', 'availableFrom', 'compensationType', 'compensationMin', 'compensationMax', 'equityPct'];
        const columns = { bio: 'bio', availabilityHoursPerWeek: 'availability_hours_per_week', availableFrom: 'available_from', compensationType: 'compensation_type', compensationMin: 'compensation_min', compensationMax: 'compensation_max', equityPct: 'equity_pct' };
        await connection.execute('INSERT INTO professional_profiles (account_role_id) VALUES (?) ON DUPLICATE KEY UPDATE account_role_id = account_role_id', [accountRoleId]);
        const [[stored]] = await connection.execute('SELECT compensation_min, compensation_max FROM professional_profiles WHERE account_role_id = ? FOR UPDATE', [accountRoleId]);
        validateProfileRange(role, input, stored);
        for (const field of fields) if (Object.hasOwn(input, field)) await connection.execute(`UPDATE professional_profiles SET ${columns[field]} = ? WHERE account_role_id = ?`, [typeof input[field] === 'string' ? input[field].trim() || null : input[field], accountRoleId]);
        [[{ id: profileId }]] = await connection.execute('SELECT id FROM professional_profiles WHERE account_role_id = ?', [accountRoleId]);
        if (Object.hasOwn(input, 'experiences')) {
          await saveExperiences(connection, role, profileId, input.experiences);
        }
      }
      if (writesCatalog) {
        if (!profileId) [[{ id: profileId }]] = await connection.execute('SELECT id FROM investor_profiles WHERE account_role_id = ?', [accountRoleId]);
        await writeSelections(connection, role, profileId, input);
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
  }
}

module.exports = { MySqlProfileRepository, REQUIRED_PROFILE_MIGRATION };
