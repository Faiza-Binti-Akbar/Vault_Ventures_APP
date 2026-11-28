const { randomBytes, randomUUID } = require('node:crypto');
const express = require('express');
const { errorHandler } = require('../src/middleware/error-handler');
const { createDevelopmentAdminAuth } = require('../src/modules/admin-auth/admin-auth.development');
const { createInjectedVerificationRouter } = require('../src/modules/admin-verification-queue/admin-verification-queue.injected.routes');
const { createMemoryVerificationStore } = require('../src/modules/admin-verification-queue/admin-verification-queue.memory');

async function start() {
  const auth = await createDevelopmentAdminAuth({
    email: process.env.ADMIN_DEVELOPMENT_EMAIL,
    password: process.env.ADMIN_DEVELOPMENT_PASSWORD,
  });
  delete process.env.ADMIN_DEVELOPMENT_PASSWORD;
  const store = createMemoryVerificationStore(['A', 'B', 'C'].map((label, index) => ({
    requestId: 'DEV-' + label,
    applicantDisplayName: 'Synthetic Applicant ' + label,
    applicantSuspended: index === 2,
    applicantTier: 0,
    requestedTier: 1,
    status: 'pending',
    submittedAt: new Date(Date.UTC(2026, 10, 20 + index)).toISOString(),
    applicantNotes: 'Synthetic request for development.',
    version: 0,
    decisionReason: null,
    decidedAt: null,
  })));
  const app = express();
  app.use((req, res, next) => {
    req.requestId = 'req_' + randomUUID();
    res.set('X-Request-ID', req.requestId);
    next();
  });
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/dev/admin-auth', auth.router);
  app.use('/api/v1/admin/verification-requests', createInjectedVerificationRouter({
    ...store,
    unitOfWork: { run: (work) => auth.sessionUnitOfWork.run(() => store.unitOfWork.run(work)) },
    cursorKey: randomBytes(32),
    clock: { now: () => new Date() },
    session: auth.verificationSession,
  }));
  app.use(errorHandler);
  app.listen(3311, '127.0.0.1', () => console.log('Synthetic verification API listening on 127.0.0.1:3311'));
}

start().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
