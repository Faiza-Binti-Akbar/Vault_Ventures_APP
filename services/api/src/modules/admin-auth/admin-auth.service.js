const {
  assertAdminAuthDependencies,
  createUnavailableAdminAuthDependencies,
} = require('./admin-auth.dependencies');
const { createFeatureNotEnabledError } = require('./admin-auth.errors');

class AdminAuthFoundationService {
  constructor({ dependencies = createUnavailableAdminAuthDependencies() } = {}) {
    assertAdminAuthDependencies(dependencies);
    this.dependencies = dependencies;
  }

  async login() {
    throw createFeatureNotEnabledError();
  }

  async startEnrollment() {
    throw createFeatureNotEnabledError();
  }

  async confirmEnrollment() {
    throw createFeatureNotEnabledError();
  }

  async verifyMfa() {
    throw createFeatureNotEnabledError();
  }

  async refresh() {
    throw createFeatureNotEnabledError();
  }

  async getSession() {
    throw createFeatureNotEnabledError();
  }

  async logout() {
    throw createFeatureNotEnabledError();
  }
}

module.exports = { AdminAuthFoundationService };
