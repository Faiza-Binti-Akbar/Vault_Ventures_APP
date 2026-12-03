const crypto = require('node:crypto');

const cors = require('cors');
const express = require('express');

const { ApiError } = require('./middleware/api-error');
const { errorHandler } = require('./middleware/error-handler');
const authRouter = require('./modules/auth/auth.routes');
const { createAdminAuthRouter } = require('./modules/admin-auth/admin-auth.routes');
const {
  createAdminVerificationQueueRouter,
} = require('./modules/admin-verification-queue/admin-verification-queue.routes');
const profileRouter = require('./modules/profiles/profile.routes');
const { getProfileCatalog, getHeldRoles, changeRole } = require('./modules/profiles/profile.controller');
const {
  getParticipant,
  participantAuth,
} = require('./modules/auth/auth.controller');

const app = express();

app.disable('x-powered-by');
app.use((req, res, next) => {
  req.requestId = `req_${crypto.randomUUID()}`;
  res.setHeader('X-Request-ID', req.requestId);
  next();
});
app.use(cors());
app.use(express.json({ limit: '32kb' }));

app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Vault Ventures API is running',
  });
});

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/admin/auth', createAdminAuthRouter());
app.use(
  '/api/v1/admin/verification-requests',
  createAdminVerificationQueueRouter(),
);
app.get('/api/v1/me', participantAuth, getParticipant);
app.get('/api/v1/me/roles', participantAuth, getHeldRoles);
app.post('/api/v1/me/roles', participantAuth, changeRole(true));
app.put('/api/v1/me/active-role', participantAuth, changeRole(false));
app.use('/api/v1/me/profile', profileRouter);
app.get('/api/v1/reference-data/:listCode', participantAuth, getProfileCatalog);

app.use((req, res, next) => {
  next(new ApiError(404, 'NOT_FOUND', 'Route not found'));
});

app.use(errorHandler);

module.exports = app;
