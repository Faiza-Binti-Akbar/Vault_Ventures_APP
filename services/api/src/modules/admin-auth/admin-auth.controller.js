const { createFeatureNotEnabledError } = require('./admin-auth.errors');

function createAdminAuthController(service) {
  const invoke = (method) => async (req, res, next) => {
    try {
      await service[method](req.body);
      next(createFeatureNotEnabledError());
    } catch (error) {
      next(error);
    }
  };

  return Object.freeze({
    login: invoke('login'),
    startEnrollment: invoke('startEnrollment'),
    confirmEnrollment: invoke('confirmEnrollment'),
    verifyMfa: invoke('verifyMfa'),
    refresh: invoke('refresh'),
    getSession: invoke('getSession'),
    logout: invoke('logout'),
  });
}

module.exports = { createAdminAuthController };
