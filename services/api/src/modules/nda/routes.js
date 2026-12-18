const express = require('express');
const { ApiError } = require('../../middleware/api-error');
const { participantAuth } = require('../auth/auth.controller');
const { readConnectionNda, getConnectionRequests, initiate, mutate, getRequest, getHistory } = require('./repository');

const REQUIRED_MIGRATION = '20261216183000_participant_nda_foundation';
function createNdaRouter({ db, authenticate = participantAuth } = {}) {
  const database = db ?? { execute: (...args) => require('../../config/database').execute(...args),
    getConnection: (...args) => require('../../config/database').getConnection(...args) };
  const router = express.Router(); router.use(authenticate);
  router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  router.use(async (_req, _res, next) => {
    try {
      const [rows] = await database.execute('SELECT version FROM schema_migrations WHERE version=? LIMIT 1', [REQUIRED_MIGRATION]);
      if (rows.length !== 1) throw new ApiError(503, 'NDA_SCHEMA_REQUIRED', 'NDA services are unavailable until the Participant migration is installed.');
      next();
    } catch (error) { next(error); }
  });
  router.get('/connections/:connectionId/nda', async (req, res, next) => {
    try { res.status(200).json({ data: await readConnectionNda(database, req, req.params.connectionId), meta: { requestId: req.requestId } }); }
    catch (error) { next(error); }
  });
  router.get('/connections/:connectionId/nda/requests', async (req, res, next) => {
    try { res.status(200).json({ data: await getConnectionRequests(database, req), meta: { requestId: req.requestId } }); }
    catch (error) { next(error); }
  });
  router.post('/connections/:connectionId/nda/requests', async (req, res, next) => {
    try {
      if (Object.keys(req.body ?? {}).length) throw new ApiError(400, 'VALIDATION_FAILED', 'NDA initiation does not accept client-supplied agreement or actor data.');
      const result = await initiate(database, req);
      res.status(result.duplicate ? 200 : 201).json({ data: result.request, meta: { requestId: req.requestId, duplicate: result.duplicate } });
    } catch (error) { next(error); }
  });
  router.get('/nda/requests/:requestId', async (req, res, next) => {
    try { res.status(200).json({ data: await getRequest(database, req), meta: { requestId: req.requestId } }); }
    catch (error) { next(error); }
  });
  router.get('/nda/requests/:requestId/history', async (req, res, next) => {
    try { res.status(200).json({ data: await getHistory(database, req), meta: { requestId: req.requestId } }); }
    catch (error) { next(error); }
  });
  for (const action of ['accept', 'decline']) router.post('/nda/requests/:requestId/:action', async (req, res, next) => {
    try {
      if (req.params.action !== action) return next();
      const result = await mutate(database, req, action);
      res.status(200).json({ data: result.request, meta: { requestId: req.requestId, duplicate: result.duplicate } });
    } catch (error) { next(error); }
  });
  return router;
}
module.exports = { REQUIRED_MIGRATION, createNdaRouter };
