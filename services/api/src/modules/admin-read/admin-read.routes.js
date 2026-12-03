const express = require('express');
const { ApiError } = require('../../middleware/api-error');

const filters = {
  role: ['founder', 'investor', 'professional'],
  tier: ['0', '1', '2'],
  status: ['active', 'suspended'],
};
const weekMs = 7 * 24 * 60 * 60 * 1000;

function invalid(field, message) {
  throw new ApiError(400, 'VALIDATION_FAILED', 'Request validation failed', [{ field, message }]);
}

function parseDirectoryQuery(query) {
  for (const [key, value] of Object.entries(query)) {
    if (!['q', 'role', 'tier', 'status', 'page', 'limit'].includes(key) || typeof value !== 'string') {
      invalid('query.' + key, 'Provide one supported filter value.');
    }
  }
  const { q = '', role, tier, status, page = '1', limit = '25' } = query;
  const name = q.trim();
  if ([...name].length > 120) invalid('query.q', 'Use at most 120 characters.');
  for (const [key, allowed] of Object.entries(filters)) {
    if (query[key] !== undefined && !allowed.includes(query[key])) invalid('query.' + key, 'Unsupported filter value.');
  }
  const size = Number(limit);
  if (!/^[1-9]\d*$/.test(limit) || !Number.isSafeInteger(size) || size > 100) {
    invalid('query.limit', 'Use a page size from 1 to 100.');
  }
  const offset = (Number(page) - 1) * size;
  if (!/^[1-9]\d*$/.test(page) || !Number.isSafeInteger(Number(page)) || !Number.isSafeInteger(offset + size)) {
    invalid('query.page', 'Use a valid positive page number.');
  }
  return { name, role, tier: tier === undefined ? undefined : Number(tier), status, page: Number(page), offset, size };
}

function summary(record) {
  const { accountId, displayName, roles, status, verificationTier, createdAt } = record;
  return { accountId, displayName, roles, status, verificationTier, createdAt };
}

function requireNoQuery(req) {
  if (Object.keys(req.query).length) invalid('query', 'Query parameters are not accepted.');
}

function createAdminReadRouter({ participants, verification, session, clock }) {
  if (process.env.NODE_ENV === 'production') throw new Error('Admin read development routes cannot run in production');
  const router = express.Router();

  function read(permission, handler) {
    return async (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      try {
        const principal = await session.resolve(req);
        if (!principal) throw new ApiError(401, 'UNAUTHENTICATED', 'Admin session required');
        if (principal.active !== true || principal.fullAdmin !== true || principal.mfaComplete !== true ||
            principal.reenrollmentRequired || typeof principal.adminId !== 'string' || !principal.adminId ||
            !Array.isArray(principal.permissions) || !principal.permissions.includes(permission)) {
          if (req.params.accountId) throw new ApiError(404, 'NOT_FOUND', 'Participant not found');
          throw new ApiError(403, 'FORBIDDEN', 'Admin access denied');
        }
        if (req.get('transfer-encoding') || Number(req.get('content-length')) > 0 || req.body !== undefined) {
          invalid('body', 'This route does not accept a request body.');
        }
        res.json({ data: await handler(req), meta: { requestId: req.requestId } });
      } catch (error) {
        next(error);
      }
    };
  }

  router.get('/users', read('participants:list', async (req) => {
    const input = parseDirectoryQuery(req.query);
    const rows = await participants.list({ ...input, limit: input.size + 1 });
    return { items: rows.slice(0, input.size).map(summary), page: input.page, hasNext: rows.length > input.size };
  }));

  router.get('/users/:accountId', read('participants:read', async (req) => {
    requireNoQuery(req);
    const row = await participants.findByPublicId(req.params.accountId);
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'Participant not found');
    return {
      ...summary(row), emailVerified: row.emailVerified, phoneVerified: row.phoneVerified,
      ...(row.version !== undefined ? { version: String(row.version) } : {}),
    };
  }));

  router.get('/overview', read('overview:read', async (req) => {
    requireNoQuery(req);
    const now = clock.now();
    const [pending, newParticipants] = await Promise.allSettled([
      Promise.resolve().then(() => verification.getPendingSummary()),
      Promise.resolve().then(() => participants.countCreatedBetween(new Date(now.getTime() - weekMs), now)),
    ]);
    const snapshot = pending.status === 'fulfilled' ? pending.value : null;
    const oldest = snapshot?.oldestSubmittedAt;
    return {
      pendingVerifications: snapshot?.count ?? null,
      oldestPendingSeconds: oldest ? Math.max(0, Math.floor((now.getTime() - Date.parse(oldest)) / 1000)) : null,
      newParticipants: newParticipants.status === 'fulfilled' ? newParticipants.value : null,
    };
  }));

  return router;
}

module.exports = { createAdminReadRouter };
