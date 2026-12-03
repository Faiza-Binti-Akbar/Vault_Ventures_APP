const { createFeatureNotEnabledError } = require('./admin-verification-queue.errors');

function createAdminVerificationQueueController(service) {
  const invoke = (method, getInput) => async (req, res, next) => {
    try {
      await service[method](getInput(req));
      next(createFeatureNotEnabledError());
    } catch (error) {
      next(error);
    }
  };

  return Object.freeze({
    listRequests: invoke('listRequests', (req) => req.query),
    getRequest: invoke('getRequest', (req) => req.params.requestId),
    decideRequest: invoke('decideRequest', (req) => ({
      requestId: req.params.requestId,
      ...req.body,
    })),
  });
}

module.exports = { createAdminVerificationQueueController };
