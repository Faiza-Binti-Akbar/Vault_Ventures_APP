function createMemoryVerificationStore(initialRecords) {
  let records = new Map(initialRecords.map((record) => [record.requestId, structuredClone(record)]));
  let audit = [];
  let tail = Promise.resolve();

  const repository = {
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
        .slice(0, limit);
    },
    async findById(id) {
      return records.get(id);
    },
    async getForUpdate(id, transaction) {
      return transaction.records.get(id);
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
          const transaction = { records: new Map(records), audit: [] };
          const result = await work(transaction);
          records = transaction.records;
          audit = audit.concat(transaction.audit);
          return result;
        });
        tail = operation.catch(() => {});
        return operation;
      },
    },
    auditEvents: () => structuredClone(audit),
  };
}

module.exports = { createMemoryVerificationStore };
