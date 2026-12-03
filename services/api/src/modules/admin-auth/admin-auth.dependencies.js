const { createFeatureNotEnabledError } = require('./admin-auth.errors');

const DEPENDENCY_METHODS = Object.freeze({
  adminAccountRepository: ['findByEmail'],
  totpService: ['startEnrollment', 'confirmEnrollment', 'verifyCode'],
  sessionService: ['createSession', 'validateSession', 'revokeSession'],
  logoutService: ['logout'],
});

function assertAdminAuthDependencies(dependencies) {
  const missing = [];

  for (const [dependencyName, methods] of Object.entries(DEPENDENCY_METHODS)) {
    const dependency = dependencies && dependencies[dependencyName];
    for (const method of methods) {
      if (!dependency || typeof dependency[method] !== 'function') {
        missing.push(`${dependencyName}.${method}`);
      }
    }
  }

  if (missing.length > 0) {
    throw new TypeError(`Invalid Admin auth dependencies: ${missing.join(', ')}`);
  }
}

function createUnavailableAdminAuthDependencies() {
  const unavailable = async () => {
    throw createFeatureNotEnabledError();
  };

  return Object.freeze({
    adminAccountRepository: Object.freeze({ findByEmail: unavailable }),
    totpService: Object.freeze({
      startEnrollment: unavailable,
      confirmEnrollment: unavailable,
      verifyCode: unavailable,
    }),
    sessionService: Object.freeze({
      createSession: unavailable,
      validateSession: unavailable,
      revokeSession: unavailable,
    }),
    logoutService: Object.freeze({ logout: unavailable }),
  });
}

module.exports = {
  assertAdminAuthDependencies,
  createUnavailableAdminAuthDependencies,
  DEPENDENCY_METHODS,
};
