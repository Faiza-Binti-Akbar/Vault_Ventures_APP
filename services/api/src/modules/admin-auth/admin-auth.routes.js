const express = require('express');

const {
  createUnavailableAdminAuthDependencies,
} = require('./admin-auth.dependencies');
const { createAdminAuthController } = require('./admin-auth.controller');
const { AdminAuthFoundationService } = require('./admin-auth.service');
const {
  validateEmptyBodyRequest,
  validateLoginRequest,
  validateSessionRequest,
  validateTotpRequest,
} = require('./admin-auth.validation');

function createAdminAuthRouter({ dependencies } = {}) {
  const service = new AdminAuthFoundationService({
    dependencies: dependencies || createUnavailableAdminAuthDependencies(),
  });
  const controller = createAdminAuthController(service);
  const router = express.Router();

  router.post('/login', validateLoginRequest, controller.login);
  router.post(
    '/mfa/enrollment/start',
    validateEmptyBodyRequest(),
    controller.startEnrollment,
  );
  router.post(
    '/mfa/enrollment/confirm',
    validateTotpRequest,
    controller.confirmEnrollment,
  );
  router.post('/mfa/verify', validateTotpRequest, controller.verifyMfa);
  router.post('/refresh', validateEmptyBodyRequest(), controller.refresh);
  router.get('/session', validateSessionRequest, controller.getSession);
  router.post('/logout', validateEmptyBodyRequest(), controller.logout);

  return router;
}

module.exports = { createAdminAuthRouter };
