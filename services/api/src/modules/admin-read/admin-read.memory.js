function createMemoryParticipantDirectory(accounts, { getVerificationTier, getAccountState } = {}) {
  const records = structuredClone(accounts).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt) || a.accountId.localeCompare(b.accountId),
  );

  async function withCurrentTier(record) {
    const currentTier = await getVerificationTier?.(record.accountId);
    return { ...record, verificationTier: currentTier ?? record.verificationTier };
  }

  const current = (record) => getAccountState?.(record.accountId) ?? record;

  return {
    async list({ name, role, tier, status, offset, limit }) {
      const query = name.toLowerCase();
      const candidates = records.map(current).filter((record) =>
        (!query || record.displayName?.toLowerCase().includes(query)) &&
        (!role || record.roles.includes(role)) && (!status || record.status === status));
      const hydrated = await Promise.all(candidates.map(withCurrentTier));
      return hydrated.filter((record) => tier === undefined || record.verificationTier === tier)
        .slice(offset, offset + limit);
    },
    async findByPublicId(id) {
      const record = records.find((account) => account.accountId === id);
      return record ? withCurrentTier(current(record)) : null;
    },
    async countCreatedBetween(from, to) {
      const start = from.toISOString();
      const end = to.toISOString();
      return records.filter(({ createdAt }) => createdAt >= start && createdAt < end).length;
    },
    async getParticipantSummary() {
      const accountCounts = { active: 0, suspended: 0 };
      const roles = { founder: 0, investor: 0, professional: 0 };
      for (const record of records) {
        const { status, roles: enrolled } = current(record);
        if (Object.hasOwn(accountCounts, status)) accountCounts[status]++;
        for (const role of new Set(enrolled)) if (Object.hasOwn(roles, role)) roles[role]++;
      }
      return { totalParticipants: records.length, accountCounts, roles };
    },
  };
}

module.exports = { createMemoryParticipantDirectory };
