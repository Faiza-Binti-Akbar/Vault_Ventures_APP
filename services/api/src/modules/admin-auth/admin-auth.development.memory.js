const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');

function createMemoryAdminAuth(account) {
  const context = new AsyncLocalStorage();
  let state = {
    account, factor: null, enrollment: null, codes: new Set(),
    sessions: new Map(), challenges: new Map(), audit: [],
  };
  let tail = Promise.resolve();
  const current = () => context.getStore() ?? state;
  const unitOfWork = {
    run(work) {
      const joined = context.getStore();
      if (joined) return work(joined);
      const operation = tail.then(async () => {
        const transaction = structuredClone(state);
        const result = await context.run(transaction, () => work(transaction));
        state = transaction;
        return result;
      });
      tail = operation.catch(() => {});
      return operation;
    },
  };

  return {
    unitOfWork,
    auditEvents: () => structuredClone(state.audit),
    auditRepository: {
      async record(event) {
        await unitOfWork.run(async (tx) => {
          tx.audit.push(event);
          if (tx.audit.length > 500) tx.audit.shift();
        });
      },
    },
    accountRepository: {
      async findByEmail(email) { return current().account.email === email ? current().account : null; },
      async findById(id) { return current().account.id === id ? current().account : null; },
      async setTotpReenrollmentRequiredAtomically({ adminId }, tx) {
        if (tx.account.id !== adminId || tx.account.status !== 'active') return false;
        tx.account.totpReenrollmentRequired = true;
        tx.factor = null;
        tx.enrollment = null;
        return true;
      },
    },
    enrollmentRepository: {
      read: () => current().enrollment,
      hasFactor: () => Boolean(current().factor),
      save(enrollment, tx) { tx.enrollment = enrollment; },
      activate(encrypted, step, tx) {
        tx.factor = { encrypted, lastStep: step };
        tx.enrollment = null;
        tx.account.totpReenrollmentRequired = false;
      },
    },
    totpSecretRepository: {
      async findEncryptedSecret(id) {
        return current().account.id === id ? current().factor?.encrypted : null;
      },
    },
    replayRepository: {
      async consumeStepAtomically({ adminId, step }, tx) {
        if (tx.account.id !== adminId || !tx.factor || step <= tx.factor.lastStep) return false;
        tx.factor.lastStep = step;
        return true;
      },
    },
    recoveryCodeRepository: {
      async replaceCodesAtomically({ codeHashes }, tx) { tx.codes = new Set(codeHashes); },
      async listActiveCodeHashes() { return [...current().codes]; },
      async consumeCodeAtomically({ codeHash }, tx) { return tx.codes.delete(codeHash); },
    },
    challengeRepository: {
      inspect(tokenHash, now) {
        const entry = current().challenges.get(tokenHash);
        return entry && entry.expiresAt > now ? entry : null;
      },
      async createChallenge(entry, tx) {
        tx.challenges.clear();
        tx.enrollment = null;
        tx.challenges.set(entry.tokenHash, entry);
      },
      async consumeActiveChallenge({ tokenHash, purpose, consumedAt }, tx) {
        const entry = tx.challenges.get(tokenHash);
        if (!entry || entry.purpose !== purpose || entry.expiresAt <= consumedAt) return null;
        tx.challenges.delete(tokenHash);
        return entry;
      },
    },
    sessionRepository: {
      async createSession(entry, tx) {
        for (const [key, session] of tx.sessions) {
          if (session.revokedAt || session.idleExpiresAt <= entry.issuedAt || session.absoluteExpiresAt <= entry.issuedAt) {
            tx.sessions.delete(key);
          }
        }
        const session = { ...entry, id: randomUUID(), revokedAt: null };
        tx.sessions.set(entry.credentialHash, session);
        return session;
      },
      async findByCredentialHash(hash) { return current().sessions.get(hash); },
      async touchIfActiveAtomically({ sessionId, at, idleExpiresAt }, tx) {
        const session = [...tx.sessions.values()].find(({ id }) => id === sessionId);
        if (!session || session.revokedAt || session.idleExpiresAt <= at || session.absoluteExpiresAt <= at) return false;
        if (session.lastSeenAt <= at) Object.assign(session, { lastSeenAt: at, idleExpiresAt });
        return true;
      },
      async revokeSession({ sessionId, revokedAt }, tx) {
        const session = [...tx.sessions.values()].find(({ id }) => id === sessionId);
        if (!session || session.revokedAt) return false;
        session.revokedAt = revokedAt;
        return true;
      },
      async revokeAllForAdmin({ adminId, revokedAt }, tx) {
        let count = 0;
        for (const session of tx.sessions.values()) {
          if (session.adminId === adminId && !session.revokedAt) {
            session.revokedAt = revokedAt;
            count++;
          }
        }
        return count;
      },
    },
  };
}

function createMemoryAdminRateLimiter() {
  const accounts = new Map();
  const ips = new Map();
  const counts = (entries, key, at, window) => {
    const live = (entries.get(key) ?? []).filter((time) => time > at.getTime() - window);
    if (live.length) entries.set(key, live);
    else entries.delete(key);
    return live;
  };
  const windows = ({ accountKey, ipKey, at, accountWindowMs, ipWindowMs }) => [
    counts(accounts, accountKey, at, accountWindowMs),
    counts(ips, ipKey, at, ipWindowMs),
  ];
  return {
    async getFailureCounts(input) {
      const [account, ip] = windows(input);
      return { accountFailures: account.length, ipFailures: ip.length };
    },
    async recordFailedLoginAtomically(input) {
      const [account, ip] = windows(input);
      account.push(input.at.getTime());
      ip.push(input.at.getTime());
      accounts.set(input.accountKey, account);
      ips.set(input.ipKey, ip);
      return { accountFailures: account.length, ipFailures: ip.length };
    },
  };
}

module.exports = { createMemoryAdminAuth, createMemoryAdminRateLimiter };
