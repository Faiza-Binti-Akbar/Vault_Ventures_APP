const express = require('express');
const { ApiError } = require('../../middleware/api-error');
const { participantAuth } = require('../auth/auth.controller');
const { actorFor, invalid, assertEligibleProduction } = require('./policy');
const { createInterest, listInterests, respondToInterest, scopedInterest, interestSummary } = require('./repository');
const { submitApplication, listApplications, getApplication, transitionApplication, listConnections, getConnection, closeConnection } = require('./applications');

const REQUIRED_MIGRATION = '20261216153000_participant_connection_lifecycle';

function createRelationshipsRouter({ db, authenticate = participantAuth } = {}) {
  const database = db ?? {
    execute: (...args) => require('../../config/database').execute(...args),
    getConnection: (...args) => require('../../config/database').getConnection(...args),
  };
  const router = express.Router();
  router.use(authenticate);
  router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });

  async function schemaReady() {
    const [rows] = await database.execute('SELECT version FROM schema_migrations WHERE version=? LIMIT 1', [REQUIRED_MIGRATION]);
    return rows.length === 1;
  }
  router.use(async (_req, _res, next) => {
    try {
      if (!(await schemaReady())) throw new ApiError(503, 'RELATIONSHIP_SCHEMA_REQUIRED', 'Relationship services are unavailable until the approved Participant migration is installed.');
      next();
    } catch (error) { next(error); }
  });

  router.post('/interests', async (req, res, next) => {
    try {
      assertEligibleProduction(req);
      const result = await createInterest(database, req);
      res.status(result.duplicate ? 200 : 201).json({ data: result.item, meta: { requestId: req.requestId } });
    } catch (error) { next(error); }
  });
  router.get('/interests', async (req, res, next) => {
    try { res.status(200).json({ data: await listInterests(database, req), meta: { requestId: req.requestId } }); }
    catch (error) { next(error); }
  });
  router.get('/interests/:interestId', async (req, res, next) => {
    try {
      const actor = await actorFor(database, req);
      const row = await scopedInterest(database, req.params.interestId, actor);
      const [events] = await database.execute(`SELECT e.public_id AS eventId,e.from_status AS fromStatus,e.to_status AS toStatus,e.revision,e.created_at AS createdAt,
          r.role_code AS actorRole,a.public_id AS actorAccountId,a.display_name AS actorDisplayName
        FROM participant_interest_events e JOIN account_roles r ON r.id=e.actor_account_role_id
        JOIN accounts a ON a.id=r.account_id WHERE e.interest_id=? ORDER BY e.id`, [row.id]);
      res.status(200).json({ data: { ...await interestSummary(database, row, actor.roleId), events }, meta: { requestId: req.requestId } });
    } catch (error) { next(error); }
  });
  router.post('/interests/:interestId/respond', async (req, res, next) => {
    try {
      const action = req.body?.action;
      if (!['accept', 'decline'].includes(action)) invalid('action', 'Choose accept or decline.');
      assertEligibleProduction(req);
      const result = await respondToInterest(database, req, action);
      res.status(200).json({ data: result.item, meta: { requestId: req.requestId } });
    } catch (error) { next(error); }
  });
  router.post('/interests/:interestId/withdraw', async (req, res, next) => {
    try {
      if (!req.body || Object.keys(req.body).length) invalid('body', 'Withdraw does not accept additional fields.');
      const result = await respondToInterest(database, { ...req, body: { action: 'withdraw' } }, 'withdraw');
      res.status(200).json({ data: result.item, meta: { requestId: req.requestId } });
    } catch (error) { next(error); }
  });

  router.post('/applications', async (req, res, next) => {
    try { assertEligibleProduction(req); const result = await submitApplication(database, req); res.status(201).json({ data: result.item, meta: { requestId: req.requestId } }); }
    catch (error) { next(error); }
  });
  router.get('/applications', async (req, res, next) => {
    try { res.status(200).json({ data: await listApplications(database, req), meta: { requestId: req.requestId } }); }
    catch (error) { next(error); }
  });
  router.get('/applications/:applicationId', async (req, res, next) => {
    try { res.status(200).json({ data: await getApplication(database, req), meta: { requestId: req.requestId } }); }
    catch (error) { next(error); }
  });
  router.post('/applications/:applicationId/respond', async (req, res, next) => {
    try {
      const action = req.body?.action;
      if (!['under_review', 'shortlisted', 'declined'].includes(action)) invalid('action', 'Choose an available review action.');
      assertEligibleProduction(req);
      const result = await transitionApplication(database, req, action);
      res.status(200).json({ data: result.item, meta: { requestId: req.requestId } });
    } catch (error) { next(error); }
  });
  router.post('/applications/:applicationId/withdraw', async (req, res, next) => {
    try {
      if (!req.body || Object.keys(req.body).length) invalid('body', 'Withdraw does not accept additional fields.');
      const result = await transitionApplication(database, { ...req, body: { action: 'withdrawn' } }, 'withdrawn');
      res.status(200).json({ data: result.item, meta: { requestId: req.requestId } });
    } catch (error) { next(error); }
  });

  router.get('/connections', async (req, res, next) => {
    try { res.status(200).json({ data: await listConnections(database, req), meta: { requestId: req.requestId } }); }
    catch (error) { next(error); }
  });
  router.post('/connections/:connectionId/close', async (req, res, next) => {
    try {
      const result = await closeConnection(database, req);
      res.status(200).json({ data: result.item, meta: { requestId: req.requestId, duplicate: result.duplicate } });
    } catch (error) { next(error); }
  });
  router.get('/connections/:connectionId', async (req, res, next) => {
    try { res.status(200).json({ data: await getConnection(database, req), meta: { requestId: req.requestId } }); }
    catch (error) { next(error); }
  });
  return router;
}

module.exports = { REQUIRED_MIGRATION, createRelationshipsRouter };
