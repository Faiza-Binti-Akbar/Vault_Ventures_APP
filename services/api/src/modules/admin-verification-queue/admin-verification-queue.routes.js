const express = require('express');

const {
  createUnavailableAdminVerificationQueueRepository,
} = require('./admin-verification-queue.dependencies');
const { createAdminVerificationQueueController } = require('./admin-verification-queue.controller');
const { AdminVerificationQueueFoundationService } = require('./admin-verification-queue.service');
const {
  validateDecisionRequest,
  validateListRequests,
  validateRequestDetails,
} = require('./admin-verification-queue.validation');

const SERVICE_METHODS = Object.freeze([
  'listRequests',
  'getRequest',
  'decideRequest',
]);

function assertService(service) {
  const missing = SERVICE_METHODS.filter(
    (method) => !service || typeof service[method] !== 'function',
  );
  if (missing.length > 0) {
    throw new TypeError(`Invalid Admin Verification Queue service: ${missing.join(', ')}`);
  }
}

function createAdminVerificationQueueRouter({ repository, service } = {}) {
  const activeService =
    service ||
    new AdminVerificationQueueFoundationService({
      repository: repository || createUnavailableAdminVerificationQueueRepository(),
    });
  assertService(activeService);

  const controller = createAdminVerificationQueueController(activeService);
  const router = express.Router();

  router.get('/', validateListRequests, controller.listRequests);
  router.get('/:requestId', validateRequestDetails, controller.getRequest);
  router.post(
    '/:requestId/decision',
    validateDecisionRequest,
    controller.decideRequest,
  );

  return router;
}

module.exports = { createAdminVerificationQueueRouter };
