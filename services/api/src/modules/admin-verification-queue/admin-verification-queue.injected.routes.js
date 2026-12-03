const express = require('express');
const { createVerificationWorkflow } = require('./admin-verification-queue.workflow');
const {
  validateListRequests,
  validateRequestDetails,
  validateDecisionRequest,
} = require('./admin-verification-queue.validation');

function createInjectedVerificationRouter(dependencies) {
  if (process.env.NODE_ENV === 'production') throw new Error('Injected verification is unavailable in production');
  const workflow = createVerificationWorkflow(dependencies);
  const router = express.Router();
  const respond = (method) => async (req, res, next) => {
    try {
      const data = await workflow[method](req);
      res.set('Cache-Control', 'no-store').json({ data, meta: { requestId: req.requestId } });
    } catch (error) {
      next(error);
    }
  };

  router.get('/', validateListRequests, respond('list'));
  router.get('/:requestId', validateRequestDetails, respond('get'));
  router.post('/:requestId/decision', validateDecisionRequest, respond('decide'));
  return router;
}

module.exports = { createInjectedVerificationRouter };
