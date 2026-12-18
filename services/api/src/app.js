const crypto = require('node:crypto');

const cors = require('cors');
const express = require('express');

const { ApiError } = require('./middleware/api-error');
const { errorHandler } = require('./middleware/error-handler');
const authRouter = require('./modules/auth/auth.routes');
const profileRouter = require('./modules/profiles/profile.routes');
const { getProfileCatalog, getHeldRoles, changeRole } = require('./modules/profiles/profile.controller');
const {
  getParticipant,
  participantAuth,
} = require('./modules/auth/auth.controller');

const app = express();

app.disable('x-powered-by');
app.use(cors());
app.use((req, res, next) => {
  req.requestId = `req_${crypto.randomUUID()}`;
  res.setHeader('X-Request-ID', req.requestId);
  next();
});
const defaultJson = express.json({ limit: '32kb' });
const businessJson = express.json({ limit: '128kb' });
app.use((req, res, next) => {
  const parse = /^\/api\/v1\/me\/businesses(?:\/|$)/i.test(req.path) ? businessJson : defaultJson;
  parse(req, res, next);
});

app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Vault Ventures API is running',
  });
});

app.use('/api/v1/auth', authRouter);
app.get('/api/v1/me', participantAuth, getParticipant);
app.get('/api/v1/me/roles', participantAuth, getHeldRoles);
app.post('/api/v1/me/roles', participantAuth, changeRole(true));
app.put('/api/v1/me/active-role', participantAuth, changeRole(false));
app.use('/api/v1/me/profile', profileRouter);
app.use('/api/v1/me/businesses', require('./modules/businesses/business.routes'));
app.use('/api/v1/discovery', require('./modules/discovery/participant-profiles').createParticipantDiscoveryRouter());
app.use('/api/v1/discovery', require('./modules/discovery/businesses').createBusinessDiscoveryRouter());
app.use('/api/v1/me/discoverability', require('./modules/profiles/discoverability.routes').createDiscoverabilityRouter());
app.use('/api/v1/saved-items', require('./modules/bookmarks/routes').createBookmarksRouter());
app.use('/api/v1/matches', require('./modules/matching/routes').createMatchingRouter());
app.use('/api/v1', require('./modules/relationships/routes').createRelationshipsRouter());
app.use('/api/v1', require('./modules/disclosures/routes').createDisclosureRouter());
app.use('/api/v1', require('./modules/nda/routes').createNdaRouter());
app.get('/api/v1/reference-data/:listCode', participantAuth, getProfileCatalog);

app.use((req, res, next) => {
  next(new ApiError(404, 'NOT_FOUND', 'Route not found'));
});

app.use(errorHandler);

module.exports = app;
