const { createHmac, timingSafeEqual } = require('node:crypto');
const { ApiError } = require('../../middleware/api-error');
const { createValidationError } = require('./admin-verification-queue.errors');

const transitions = new Map([
  ['approve', ['approved', 'AD-EVT-008']],
  ['reject', ['rejected', 'AD-EVT-009']],
  ['request_more_information', ['more_information_requested', 'AD-EVT-010']],
]);

function invalid(field, message) {
  throw createValidationError([{ field, message }]);
}

function summary(record) {
  const { requestId, applicantDisplayName, applicantSuspended, requestedTier, status, submittedAt } = record;
  return { requestId, applicantDisplayName, applicantSuspended, requestedTier, status, submittedAt };
}

function detail(record) {
  const { applicantNotes, version, decisionReason, decidedAt } = record;
  return { ...summary(record), applicantNotes, version: String(version), decisionReason, decidedAt };
}

// The repository returns a stable oldest-first page and locks the request on
// getForUpdate. applyDecision updates the request and any tier change together.
// The unit of work commits only when all writes and reauthorization succeed.
function createVerificationWorkflow({ repository, unitOfWork, auditRepository, session, cursorKey, clock }) {
  if (!Buffer.isBuffer(cursorKey) || cursorKey.length < 32) throw new TypeError('A cursor key is required');
  for (const [dependency, methods] of [
    [repository, ['listPending', 'findById', 'getForUpdate', 'applyDecision']],
    [unitOfWork, ['run']],
    [auditRepository, ['record']],
    [session, ['resolve', 'verifyMutation']],
    [clock, ['now']],
  ]) {
    if (methods.some((method) => typeof dependency?.[method] !== 'function')) {
      throw new TypeError('Incomplete verification workflow dependency');
    }
  }

  function sign(payload) {
    return createHmac('sha256', cursorKey).update(payload).digest();
  }

  function readCursor(cursor, filters) {
    if (cursor === undefined) return null;
    try {
      if (!/^[\w-]{1,1500}\.[\w-]{43}$/.test(cursor)) throw new Error();
      const [payload, signature] = cursor.split('.');
      if (!timingSafeEqual(sign(payload), Buffer.from(signature, 'base64url'))) throw new Error();
      const { position, scope } = JSON.parse(Buffer.from(payload, 'base64url').toString());
      if (scope !== JSON.stringify(filters)) throw new Error();
      return position;
    } catch {
      invalid('query.cursor', 'Invalid cursor for these filters.');
    }
  }

  async function authorize(req, action, requestId, transaction) {
    const principal = await session.resolve(req, transaction);
    if (!principal) throw new ApiError(401, 'UNAUTHENTICATED', 'Admin session required');
    const allowed = principal.active === true && principal.fullAdmin === true && principal.mfaComplete === true &&
      !principal.reenrollmentRequired && typeof principal.adminId === 'string' && principal.adminId &&
      Array.isArray(principal.permissions) && principal.permissions.includes(action);
    if (!allowed) {
      throw requestId
        ? new ApiError(404, 'NOT_FOUND', 'Verification request not found')
        : new ApiError(403, 'FORBIDDEN', 'Verification queue access denied');
    }
    if (action === 'verification:decide' && !await session.verifyMutation(req, principal, transaction)) {
      throw new ApiError(403, 'FORBIDDEN', 'Decision request could not be verified');
    }
    return principal.adminId;
  }

  return {
    async list(req) {
      await authorize(req, 'verification:list');
      const { status, limit = 25, submittedFrom, submittedTo, cursor } = req.query;
      if (status !== undefined && status !== 'pending') invalid('query.status', 'Only pending requests can be listed.');
      if (Number(limit) > 100) invalid('query.limit', 'Limit must be at most 100.');
      const from = submittedFrom ? new Date(submittedFrom).toISOString() : null;
      const to = submittedTo ? new Date(submittedTo).toISOString() : null;
      if (from && to && from >= to) invalid('query.submittedTo', 'End must follow the start.');
      const filters = { from, to };
      const records = await repository.listPending({
        ...filters, after: readCursor(cursor, filters), limit: Number(limit) + 1,
      });
      const page = records.slice(0, Number(limit));
      let nextCursor = null;
      if (records.length > page.length) {
        const { requestId, submittedAt } = page.at(-1);
        const payload = Buffer.from(JSON.stringify({
          position: { requestId, submittedAt }, scope: JSON.stringify(filters),
        })).toString('base64url');
        nextCursor = payload + '.' + sign(payload).toString('base64url');
      }
      return { items: page.map(summary), nextCursor };
    },

    async get(req) {
      const { requestId } = req.params;
      await authorize(req, 'verification:read', requestId);
      const record = await repository.findById(requestId);
      if (!record || record.requestedTier !== 1) throw new ApiError(404, 'NOT_FOUND', 'Verification request not found');
      return detail(record);
    },

    async decide(req) {
      const { requestId } = req.params;
      const actor = await authorize(req, 'verification:decide', requestId);
      const { decision, expectedVersion } = req.body;
      const reason = req.body.reason.trim();
      if (!transitions.has(decision)) invalid('decision', 'Unsupported decision.');
      if ([...reason].length > 500) invalid('reason', 'Use at most 500 characters.');
      if (!/^(0|[1-9]\d*)$/.test(expectedVersion ?? '')) invalid('expectedVersion', 'A decimal version is required.');
      const [status, event] = transitions.get(decision);

      return unitOfWork.run(async (transaction) => {
        const record = await repository.getForUpdate(requestId, transaction);
        if (!record || record.requestedTier !== 1) throw new ApiError(404, 'NOT_FOUND', 'Verification request not found');
        if (String(record.version) !== expectedVersion) throw new ApiError(409, 'STALE_VERSION', 'Refresh the request before deciding');
        if (record.status !== 'pending' || record.applicantSuspended || record.applicantTier !== 0) {
          throw new ApiError(409, 'CONFLICT', 'Request is not eligible for a decision');
        }
        const decidedAt = clock.now().toISOString();
        const updated = await repository.applyDecision({
          requestId, expectedVersion, status, reason, decidedAt, adminId: actor,
        }, transaction);
        const audit = {
          requestId, adminId: actor, reason, occurredAt: decidedAt, requestRef: req.requestId,
          fromStatus: record.status, toStatus: status, fromTier: record.applicantTier, toTier: updated.applicantTier,
        };
        await auditRepository.record({ ...audit, event }, transaction);
        if (audit.fromTier !== audit.toTier) {
          await auditRepository.record({ ...audit, event: 'AD-EVT-011' }, transaction);
        }
        if (await authorize(req, 'verification:decide', requestId, transaction) !== actor) {
          throw new ApiError(403, 'FORBIDDEN', 'Admin session changed during review');
        }
        return detail(updated);
      });
    },
  };
}

module.exports = { createVerificationWorkflow };
