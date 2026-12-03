const { createFeatureNotEnabledError } = require('./admin-verification-queue.errors');

const REPOSITORY_METHODS = Object.freeze([
  'listRequests',
  'getRequest',
  'recordDecision',
]);

function assertAdminVerificationQueueRepository(repository) {
  const missing = REPOSITORY_METHODS.filter(
    (method) => !repository || typeof repository[method] !== 'function',
  );

  if (missing.length > 0) {
    throw new TypeError(
      `Invalid Admin Verification Queue repository: ${missing.join(', ')}`,
    );
  }
}

function createUnavailableAdminVerificationQueueRepository() {
  const unavailable = async () => {
    throw createFeatureNotEnabledError();
  };

  return Object.freeze({
    listRequests: unavailable,
    getRequest: unavailable,
    recordDecision: unavailable,
  });
}

module.exports = {
  assertAdminVerificationQueueRepository,
  createUnavailableAdminVerificationQueueRepository,
  REPOSITORY_METHODS,
};
