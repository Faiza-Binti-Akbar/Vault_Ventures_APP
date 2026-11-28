function createMemoryVerificationStore(initialRecords, initialAdminState = null) {
  let records = new Map(initialRecords.map((record) => [record.requestId, structuredClone(record)]));
  let audit = [];
  let admin = structuredClone(initialAdminState);
  let tail = Promise.resolve();

  function withAccountStatus(record, state) {
    const account = record && state?.accounts.get(record.accountId);
    return account ? { ...record, applicantSuspended: account.status === 'suspended' } : record;
  }

  const repository = {
    async getPendingSummary() {
      let count = 0;
      let oldestSubmittedAt = null;
      for (const record of records.values()) {
        if (record.status !== 'pending' || record.requestedTier !== 1) continue;
        count++;
        if (!oldestSubmittedAt || record.submittedAt < oldestSubmittedAt) oldestSubmittedAt = record.submittedAt;
      }
      return { count, oldestSubmittedAt };
    },
    async listPending({ from, to, after, limit }) {
      return [...records.values()]
        .filter((record) => record.status === 'pending' && record.requestedTier === 1 &&
          (!from || record.submittedAt >= from) && (!to || record.submittedAt < to) &&
          (!after || record.submittedAt > after.submittedAt ||
            (record.submittedAt === after.submittedAt && record.requestId > after.requestId)))
        .sort((left, right) => {
          if (left.submittedAt !== right.submittedAt) return left.submittedAt < right.submittedAt ? -1 : 1;
          return left.requestId < right.requestId ? -1 : Number(left.requestId !== right.requestId);
        })
        .slice(0, limit)
        .map((record) => withAccountStatus(record, admin));
    },
    async findById(id) {
      return withAccountStatus(records.get(id), admin);
    },
    async getForUpdate(id, transaction) {
      return withAccountStatus(transaction.records.get(id), transaction.admin);
    },
    async applyDecision(input, transaction) {
      const record = transaction.records.get(input.requestId);
      const updated = {
        ...record,
        status: input.status,
        applicantTier: input.status === 'approved' ? 1 : record.applicantTier,
        decisionReason: input.reason,
        decidedAt: input.decidedAt,
        decidedBy: input.adminId,
        version: record.version + 1,
      };
      transaction.records.set(input.requestId, updated);
      return updated;
    },
  };

  return {
    repository,
    auditRepository: { async record(event, transaction) { transaction.audit.push(event); } },
    unitOfWork: {
      async run(work) {
        const operation = tail.then(async () => {
          const transaction = { records: new Map(records), audit: [], admin: structuredClone(admin) };
          const result = await work(transaction);
          records = transaction.records;
          admin = transaction.admin;
          audit = audit.concat(transaction.audit);
          return result;
        });
        tail = operation.catch(() => {});
        return operation;
      },
    },
    auditEvents: () => structuredClone(audit),
    readAdminState: () => admin,
    countDecisions(from, to) {
      const counts = { approved: 0, rejected: 0 };
      for (const { status, decidedAt, requestedTier } of records.values()) {
        if (requestedTier === 1 && Object.hasOwn(counts, status) && decidedAt >= from && decidedAt < to) counts[status]++;
      }
      return counts;
    },
  };
}

module.exports = { createMemoryVerificationStore };
