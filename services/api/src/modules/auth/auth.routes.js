const express = require('express');
const { createLoginRateLimit } = require('./login-rate-limit');
const { createEmailDelivery } = require('./email-delivery');
const { createEmailOtpHandlers } = require('./email-otp');
const { createPasswordRecoveryHandlers } = require('./password-recovery');
const { createPasswordChange } = require('./password-change');

const {
  loginParticipant,
  logoutParticipant,
  refreshParticipant,
  getParticipant,
  participantAuth,
  registerParticipant,
} = require('./auth.controller');
const {
  validateLoginRequest,
  validateLogoutRequest,
  validatePasswordResetRequest,
  validateRefreshRequest,
  validateRegistrationRequest,
} = require('./auth.validation');

const router = express.Router();
const emailOtp = createEmailOtpHandlers({
  getPool: () => require('../../config/database'),
  delivery: createEmailDelivery(),
});
const passwordRecovery = createPasswordRecoveryHandlers({
  getPool: () => require('../../config/database'),
  delivery: createEmailDelivery(),
  key: process.env.PASSWORD_RECOVERY_HMAC_KEY
    ? Buffer.from(process.env.PASSWORD_RECOVERY_HMAC_KEY, 'base64')
    : undefined,
});

const { getSignupResources, validateSignup } = require('./signup');
router.get('/signup-resources', getSignupResources);
router.post('/register', validateRegistrationRequest, validateSignup, registerParticipant);
router.post('/login', createLoginRateLimit(), validateLoginRequest, loginParticipant);
router.post('/password-reset-requests', validatePasswordResetRequest, passwordRecovery.request);
router.post('/password-resets', passwordRecovery.complete);
router.post('/password-change', participantAuth, createLoginRateLimit(undefined, { participant: true }),
  createPasswordChange({ getPool: () => require('../../config/database') }));
router.post('/email-verification-requests', participantAuth, emailOtp.request);
router.post('/email-verifications', participantAuth, emailOtp.confirm);
// Provisional non-production extension: the draft API Contract does not define refresh.
router.post('/refresh', validateRefreshRequest, refreshParticipant);
router.post('/logout', participantAuth, validateLogoutRequest, logoutParticipant);
router.get('/me', participantAuth, getParticipant);

module.exports = router;
