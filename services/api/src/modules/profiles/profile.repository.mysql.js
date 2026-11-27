const REQUIRED_PROFILE_MIGRATION = '20261122120000_m04_participant_profiles';

const PROFILE_TABLE = {
  founder: 'founder_profiles', investor: 'investor_profiles', professional: 'professional_profiles',
};

class MySqlProfileRepository {
  constructor(pool) { this.pool = pool; }
  async assertReady() {
    const [rows] = await this.pool.execute('SELECT version FROM schema_migrations WHERE version = ? LIMIT 1', [REQUIRED_PROFILE_MIGRATION]);
    return rows.length === 1;
  }
  async resolveSoleRole(accountDbId) {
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
    return { displayName: accountRows[0]?.display_name ?? null, profile, experiences: experienceRows };
  }
  async updateProfile({ accountDbId, accountRoleId, role, input }) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      if (Object.hasOwn(input, 'displayName')) await connection.execute('UPDATE accounts SET display_name = ? WHERE id = ?', [input.displayName?.trim() || null, accountDbId]);
      let profileId;
      if (role === 'founder') {
        await connection.execute(`INSERT INTO founder_profiles (account_role_id, bio) VALUES (?, ?)
          ON DUPLICATE KEY UPDATE bio = IF(?, VALUES(bio), bio)`, [accountRoleId, input.bio?.trim() || null, Object.hasOwn(input, 'bio')]);
        [[{ id: profileId }]] = await connection.execute('SELECT id FROM founder_profiles WHERE account_role_id = ?', [accountRoleId]);
        if (Object.hasOwn(input, 'experiences')) {
          await connection.execute('DELETE FROM founder_experiences WHERE founder_profile_id = ?', [profileId]);
          for (const [index, item] of input.experiences.entries()) await connection.execute('INSERT INTO founder_experiences (founder_profile_id, role_title, duration_months, sort_order) VALUES (?, ?, ?, ?)', [profileId, item.roleTitle.trim(), item.durationMonths ?? null, index]);
        }
      } else if (role === 'investor') {
        const fields = ['bio', 'investorType', 'availableAmount', 'minAmount', 'maxAmount', 'locationPreference', 'involvementLevel'];
        const columns = { bio: 'bio', investorType: 'investor_type', availableAmount: 'available_amount', minAmount: 'min_amount', maxAmount: 'max_amount', locationPreference: 'location_preference', involvementLevel: 'involvement_level' };
        await connection.execute('INSERT INTO investor_profiles (account_role_id) VALUES (?) ON DUPLICATE KEY UPDATE account_role_id = account_role_id', [accountRoleId]);
        for (const field of fields) if (Object.hasOwn(input, field)) await connection.execute(`UPDATE investor_profiles SET ${columns[field]} = ? WHERE account_role_id = ?`, [typeof input[field] === 'string' ? input[field].trim() || null : input[field], accountRoleId]);
      } else {
        const fields = ['bio', 'availabilityHoursPerWeek', 'availableFrom', 'compensationType', 'compensationMin', 'compensationMax', 'equityPct'];
        const columns = { bio: 'bio', availabilityHoursPerWeek: 'availability_hours_per_week', availableFrom: 'available_from', compensationType: 'compensation_type', compensationMin: 'compensation_min', compensationMax: 'compensation_max', equityPct: 'equity_pct' };
        await connection.execute('INSERT INTO professional_profiles (account_role_id) VALUES (?) ON DUPLICATE KEY UPDATE account_role_id = account_role_id', [accountRoleId]);
        for (const field of fields) if (Object.hasOwn(input, field)) await connection.execute(`UPDATE professional_profiles SET ${columns[field]} = ? WHERE account_role_id = ?`, [typeof input[field] === 'string' ? input[field].trim() || null : input[field], accountRoleId]);
        [[{ id: profileId }]] = await connection.execute('SELECT id FROM professional_profiles WHERE account_role_id = ?', [accountRoleId]);
        if (Object.hasOwn(input, 'experiences')) {
          await connection.execute('DELETE FROM professional_experiences WHERE professional_profile_id = ?', [profileId]);
          for (const [index, item] of input.experiences.entries()) await connection.execute('INSERT INTO professional_experiences (professional_profile_id, role_title, organisation, duration_months, sort_order) VALUES (?, ?, ?, ?, ?)', [profileId, item.roleTitle.trim(), item.organisation?.trim() || null, item.durationMonths ?? null, index]);
        }
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
  }
}

module.exports = { MySqlProfileRepository, REQUIRED_PROFILE_MIGRATION };
