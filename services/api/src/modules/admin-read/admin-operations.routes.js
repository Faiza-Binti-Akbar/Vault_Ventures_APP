const express = require('express');
const { ApiError } = require('../../middleware/api-error');

const accountActions = {
  suspension: { from: 'active', to: 'suspended', event: 'AD-EVT-012' },
  restoration: { from: 'suspended', to: 'active', event: 'AD-EVT-013' },
};
const businessActions = {
  flag: { event: 'AD-EVT-014' },
  suspend: { from: 'published', to: 'suspended', event: 'AD-EVT-015' },
  restore: { from: 'suspended', to: 'published', event: 'AD-EVT-016' },
};

function fault(status, code, message) {
  throw new ApiError(status, code, message);
}

const invalid = (message) => fault(400, 'VALIDATION_FAILED', message);
const missing = () => fault(404, 'NOT_FOUND', 'Resource not found');

function query(req, keys) {
  for (const [name, value] of Object.entries(req.query)) {
    if (!keys.includes(name) || typeof value !== 'string') invalid('Invalid query parameter.');
  }
  return req.query;
}

function pagination(input) {
  const { page = '1', limit = '25' } = input;
  if (!/^[1-9]\d*$/.test(page) || !/^[1-9]\d*$/.test(limit) || Number(limit) > 100 ||
      !Number.isSafeInteger(Number(page) * Number(limit))) invalid('Invalid page or limit (maximum 100).');
  return { page: Number(page), limit: Number(limit) };
}

function pageOf(rows, input) {
  const { page, limit } = pagination(input);
  const start = (page - 1) * limit;
  return { items: rows.slice(start, start + limit), page, hasNext: rows.length > start + limit };
}

function range(input, required = false) {
  function utcDay(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid('Use YYYY-MM-DD dates.');
    const date = new Date(value + 'T00:00:00.000Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) invalid('Unknown calendar date.');
    return date.toISOString();
  }
  const from = required || input.from !== undefined ? utcDay(input.from) : null;
  const to = required || input.to !== undefined ? utcDay(input.to) : null;
  if (from && to && from >= to) invalid('The end date must follow the start date.');
  return { from, to };
}

function actionBody(req, business) {
  query(req, []);
  const keys = business ? ['action', 'reason', 'expectedVersion'] : ['reason', 'expectedVersion'];
  if (!req.is('application/json') || !req.body || typeof req.body !== 'object' || Array.isArray(req.body) ||
      Object.keys(req.body).length !== keys.length || Object.keys(req.body).some((key) => !keys.includes(key))) {
    invalid('Provide the required decision fields as JSON.');
  }
  const { action, reason, expectedVersion } = req.body;
  if (typeof reason !== 'string' || !reason.trim() || [...reason.trim()].length > 500) {
    invalid('Enter a reason of 1–500 characters.');
  }
  if (typeof expectedVersion !== 'string' || !/^(0|[1-9]\d*)$/.test(expectedVersion)) invalid('A decimal version is required.');
  if (business && (typeof action !== 'string' || !Object.hasOwn(businessActions, action))) invalid('Unsupported moderation action.');
  return { action, reason: reason.trim(), expectedVersion };
}

function businessView({ businessId, name, teaser, status, flagged, version, lastReason }) {
  return { businessId, name, teaser, status, flagged, version: String(version), lastReason };
}

function createAdminOperationsRouter({
  store, operations, participants, unitOfWork, session, clock,
  auditRepository = store?.auditRepository ?? operations?.auditRepository,
  authAuditEvents = () => [],
}) {
  if (process.env.NODE_ENV === 'production') throw new Error('Admin operations are unavailable in production');
  if (!store && !operations) throw new TypeError('An Admin operations repository is required');
  const router = express.Router();

  async function authorize(req, permission, resource, write, transaction) {
    const principal = await session.resolve(req, transaction);
    if (!principal) fault(401, 'UNAUTHENTICATED', 'Admin session required');
    if (principal.active !== true || principal.fullAdmin !== true || principal.mfaComplete !== true ||
        principal.reenrollmentRequired || !principal.adminId ||
        !Array.isArray(principal.permissions) || !principal.permissions.includes(permission)) {
      if (resource) missing();
      fault(403, 'FORBIDDEN', 'Admin access denied');
    }
    if (write && !await session.verifyMutation(req, principal, transaction)) {
      fault(403, 'FORBIDDEN', 'Request origin could not be verified');
    }
    return principal.adminId;
  }

  function endpoint(method, path, permission, handle) {
    const write = method === 'post';
    router[method](path, async (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      try {
        const actor = await authorize(req, permission, Object.keys(req.params).length > 0, write);
        if (!write && (req.body !== undefined || req.get('transfer-encoding') || Number(req.get('content-length')) > 0)) {
          invalid('This route does not accept a request body.');
        }
        const data = await handle(req, actor);
        res.json({ data, meta: { requestId: req.requestId } });
      } catch (error) {
        next(error);
      }
    });
  }

  async function mutate(req, actor, options) {
    const { business, action, reason, expectedVersion } = options;
    const permission = business ? 'businesses:moderate' : 'participants:manage';
    const policy = (business ? businessActions : accountActions)[action];
    const target = business ? req.params.businessId : req.params.accountId;
    if (operations) {
      const input = {
        adminId: actor, action, reason, expectedVersion, requestRef: req.requestId,
        reauthorize: (transaction) => authorize(req, permission, true, true, transaction),
      };
      return business
        ? operations.moderateBusiness({ ...input, businessId: target })
        : operations.changeParticipantStatus({ ...input, accountId: target });
    }
    return unitOfWork.run(async (tx) => {
      if (await authorize(req, permission, true, true) !== actor) fault(403, 'FORBIDDEN', 'Admin session changed');
      const records = business ? tx.admin.businesses : tx.admin.accounts;
      const current = records.get(target);
      if (!current) missing();
      if (String(current.version) !== expectedVersion) fault(409, 'STALE_VERSION', 'Reload this record before trying again');
      if ((policy.from && current.status !== policy.from) || (action === 'flag' && current.flagged)) {
        fault(409, 'CONFLICT', 'This action cannot be applied to the current state');
      }
      const updated = {
        ...current, status: policy.to ?? current.status, version: current.version + 1, lastReason: reason,
        ...(action === 'flag' && { flagged: true }),
      };
      records.set(target, updated);
      const event = {
        adminId: actor, event: policy.event, targetId: target, targetType: business ? 'business' : 'participant',
        occurredAt: clock.now().toISOString(), requestRef: req.requestId,
        fromStatus: current.status, toStatus: updated.status, reason,
      };
      if (!business && action === 'suspension') {
        let revoked = 0;
        for (const fixtureSession of tx.admin.participantSessions.values()) {
          if (fixtureSession.accountId === target && !fixtureSession.revokedAt) {
            fixtureSession.revokedAt = event.occurredAt;
            revoked++;
          }
        }
        if (revoked) await auditRepository.record({ ...event, event: 'AD-EVT-004', revoked }, tx);
      }
      await auditRepository.record(event, tx);
      if (await authorize(req, permission, true, true) !== actor) fault(403, 'FORBIDDEN', 'Admin session changed');
      return business ? businessView(updated) : { accountId: target, status: updated.status, version: String(updated.version) };
    });
  }

  for (const action of Object.keys(accountActions)) {
    endpoint('post', '/users/:accountId/' + action, 'participants:manage', (req, actor) =>
      mutate(req, actor, { ...actionBody(req, false), action }));
  }
  endpoint('post', '/businesses/:businessId/moderation-actions', 'businesses:moderate', (req, actor) =>
    mutate(req, actor, { ...actionBody(req, true), business: true }));

  endpoint('get', '/businesses', 'businesses:read', (req) => {
    const input = query(req, ['page', 'limit']);
    if (operations) {
      const { page, limit } = pagination(input);
      return operations.listBusinesses({ offset: (page - 1) * limit, limit: limit + 1 })
        .then((rows) => ({ items: rows.slice(0, limit), page, hasNext: rows.length > limit }));
    }
    return pageOf([...store.readAdminState().businesses.values()].map(businessView), input);
  });
  endpoint('get', '/businesses/:businessId', 'businesses:read', (req) => {
    query(req, []);
    if (operations) {
      return operations.findBusiness(req.params.businessId).then((row) => {
        if (!row) missing();
        return row;
      });
    }
    const row = store.readAdminState().businesses.get(req.params.businessId);
    if (!row) missing();
    return businessView(row);
  });

  endpoint('get', '/audit', 'audit:read', (req) => {
    const input = query(req, ['q', 'event', 'targetType', 'from', 'to', 'page', 'limit']);
    const { from, to } = range(input);
    const search = (input.q ?? '').trim().toLowerCase();
    if ([...search].length > 120 || (input.event && !/^AD-EVT-\d{3}$/.test(input.event)) ||
        (input.targetType && !['admin', 'participant', 'business', 'verification'].includes(input.targetType))) invalid('Invalid audit filter.');
    if (operations) {
      const { page, limit } = pagination(input);
      return operations.listAudit({ ...input, q: search, from, to, page, limit })
        .then((rows) => ({ items: rows.slice(0, limit), page, hasNext: rows.length > limit }));
    }
    const rows = [...authAuditEvents(), ...store.auditEvents()].reverse().map((entry) => ({
      event: entry.event, actor: entry.adminId ?? null, targetId: entry.targetId ?? entry.requestId ?? null,
      targetType: entry.targetType ?? 'verification', occurredAt: entry.occurredAt,
      ...(entry.fromStatus && { fromStatus: entry.fromStatus }),
      ...(entry.toStatus && { toStatus: entry.toStatus }),
    })).filter((entry) =>
      (!search || [entry.event, entry.actor, entry.targetId].some((value) => value?.toLowerCase().includes(search))) &&
      (!input.event || entry.event === input.event) && (!input.targetType || entry.targetType === input.targetType) &&
      (!from || entry.occurredAt >= from) && (!to || entry.occurredAt < to));
    return pageOf(rows.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)), input);
  });

  endpoint('get', '/overview/additional', 'overview:read', async (req) => {
    const input = query(req, ['from', 'to']);
    const { from, to } = range(input, true);
    const summary = await participants.getParticipantSummary();
    const verification = operations
      ? await operations.countDecisions(from, to)
      : store.countDecisions(from, to);
    return { ...summary, verification };
  });

  return router;
}

module.exports = { createAdminOperationsRouter };
