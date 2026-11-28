const { randomBytes, randomUUID } = require('node:crypto');
const express = require('express');
const { errorHandler } = require('../src/middleware/error-handler');
const { createDevelopmentAdminAuth } = require('../src/modules/admin-auth/admin-auth.development');
const { createInjectedVerificationRouter } = require('../src/modules/admin-verification-queue/admin-verification-queue.injected.routes');
const { createMemoryVerificationStore } = require('../src/modules/admin-verification-queue/admin-verification-queue.memory');
const { createAdminReadRouter } = require('../src/modules/admin-read/admin-read.routes');
const { createMemoryParticipantDirectory } = require('../src/modules/admin-read/admin-read.memory');
const { createAdminOperationsRouter } = require('../src/modules/admin-read/admin-operations.routes');

async function start() {
  const auth = await createDevelopmentAdminAuth({
    email: process.env.ADMIN_DEVELOPMENT_EMAIL,
    password: process.env.ADMIN_DEVELOPMENT_PASSWORD,
  });
  delete process.env.ADMIN_DEVELOPMENT_PASSWORD;
  const clock = { now: () => new Date() };
  const startedAt = clock.now().getTime();
  const fixtureRoles = ['founder', 'investor', 'professional'];
  const accounts = ['A', 'B', 'C', 'D', 'E', 'F'].map((label, index) => ({
    accountId: 'DEV-ACCOUNT-' + label,
    displayName: 'Synthetic Applicant ' + label,
    roles: [fixtureRoles[index % fixtureRoles.length]],
    status: index === 2 ? 'suspended' : 'active',
    verificationTier: 0,
    createdAt: new Date(startedAt - (index + 4) * 86400000).toISOString(),
    emailVerified: index !== 4,
    phoneVerified: index === 1,
    version: 0,
  }));
  const requests = accounts.slice(0, 3).map((account, index) => ({
    accountId: account.accountId,
    requestId: 'DEV-' + account.accountId.at(-1),
    applicantDisplayName: account.displayName,
    applicantSuspended: account.status === 'suspended',
    applicantTier: account.verificationTier,
    requestedTier: 1,
    status: 'pending',
    submittedAt: new Date(startedAt - (3 - index) * 3600000).toISOString(),
    applicantNotes: 'Synthetic request for development.',
    version: 0,
    decisionReason: null,
    decidedAt: null,
  }));
  const businesses = [
    { businessId: 'DEV-BUSINESS-A', name: 'Northfield Studio', teaser: 'A synthetic design studio offering brand and product design services.', status: 'published' },
    { businessId: 'DEV-BUSINESS-B', name: 'Greenline Works', teaser: 'A synthetic business developing reusable packaging tools.', status: 'suspended' },
  ].map((business) => ({ ...business, flagged: false, version: 0, lastReason: null }));
  const store = createMemoryVerificationStore(requests, {
    accounts: new Map(accounts.map((account) => [account.accountId, account])),
    businesses: new Map(businesses.map((business) => [business.businessId, business])),
    participantSessions: new Map(accounts.filter(({ status }) => status === 'active').map(({ accountId }) =>
      ['fixture-session-' + accountId, { accountId, revokedAt: null }])),
  });
  const unitOfWork = { run: (work) => auth.sessionUnitOfWork.run(() => store.unitOfWork.run(work)) };
  const requestByAccount = new Map(requests.map(({ accountId, requestId }) => [accountId, requestId]));
  const participants = createMemoryParticipantDirectory(accounts, {
    getAccountState: (accountId) => store.readAdminState().accounts.get(accountId),
    getVerificationTier: async (accountId) =>
      (await store.repository.findById(requestByAccount.get(accountId)))?.applicantTier,
  });
  const app = express();
  app.use((req, res, next) => {
    req.requestId = 'req_' + randomUUID();
    res.set('X-Request-ID', req.requestId);
    next();
  });
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/dev/admin-auth', auth.router);
  app.use('/api/dev/admin', createAdminReadRouter({
    participants, verification: store.repository, session: auth.verificationSession, clock,
  }));
  app.use('/api/dev/admin', createAdminOperationsRouter({
    store, participants, unitOfWork, session: auth.verificationSession, clock, authAuditEvents: auth.auditEvents,
  }));
  app.use('/api/v1/admin/verification-requests', createInjectedVerificationRouter({
    ...store,
    unitOfWork,
    cursorKey: randomBytes(32),
    clock,
    session: auth.verificationSession,
  }));
  app.use(errorHandler);
  app.listen(3311, '127.0.0.1', () => console.log('Synthetic verification API listening on 127.0.0.1:3311'));
}

start().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
