const {
  assertAdminVerificationQueueRepository,
  createUnavailableAdminVerificationQueueRepository,
} = require('./admin-verification-queue.dependencies');
const { createFeatureNotEnabledError } = require('./admin-verification-queue.errors');

class AdminVerificationQueueFoundationService {
  constructor({
    repository = createUnavailableAdminVerificationQueueRepository(),
  } = {}) {
    assertAdminVerificationQueueRepository(repository);
    this.repository = repository;
  }

  async listRequests() {
    throw createFeatureNotEnabledError();
  }

  async getRequest() {
    throw createFeatureNotEnabledError();
  }

  async decideRequest() {
    throw createFeatureNotEnabledError();
  }
}

module.exports = { AdminVerificationQueueFoundationService };
