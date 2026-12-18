const { createHash } = require('node:crypto');
const express = require('express');
const { ApiError } = require('../../middleware/api-error');
const { participantAuth } = require('../auth/auth.controller');
const { accountRoles, resolveRole } = require('../profiles/profile.roles');
const { project } = require('../businesses/lifecycle/projection');
const { readBusinessDisclosure, withReadSnapshot } = require('../disclosures/repository');

const PROJECTION_VERSION = 'business-teaser-v1';
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const MAX_QUERY_LENGTH = 120;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const filterFields = ['q', 'industry', 'stage', 'location', 'sort', 'limit', 'cursor'];

function invalid(message, field = 'query') {
  throw new ApiError(400, 'VALIDATION_FAILED', message, [{ field, message }]);
}

function normalizeText(value) {
  return value.normalize('NFKC').trim().toLocaleLowerCase('en-US');
}

function parseQuery(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('Invalid search parameters.');
  for (const [name, value] of Object.entries(input)) {
    if (!filterFields.includes(name) || typeof value !== 'string') invalid('Unsupported or repeated search parameter.', name);
  }
  const q = input.q === undefined ? '' : input.q.normalize('NFKC').trim();
  if ([...q].length > MAX_QUERY_LENGTH) invalid(`Search text must be at most ${MAX_QUERY_LENGTH} characters.`, 'q');

  const industry = input.industry === undefined ? '' : normalizeText(input.industry);
  const stage = input.stage === undefined ? '' : normalizeText(input.stage);
  const location = input.location === undefined ? '' : input.location.normalize('NFKC').trim();
  for (const [name, value, maximum] of [
    ['industry', industry, 60], ['stage', stage, 60], ['location', location, 160],
  ]) {
    if ([...value].length > maximum) invalid(`${name} must be at most ${maximum} characters.`, name);
  }
  const sort = input.sort ?? 'recent';
  if (!['recent', 'name'].includes(sort)) invalid('Sort must be recent or name.', 'sort');
  const limitValue = input.limit ?? String(DEFAULT_LIMIT);
  if (!/^(?:[1-9]|[1-4]\d|50)$/.test(limitValue)) invalid(`Page size must be between 1 and ${MAX_LIMIT}.`, 'limit');
  const limit = Number(limitValue);
  return { q, industry, stage, location, sort, limit, cursor: input.cursor };
}

function fingerprint(query) {
  const payload = JSON.stringify([query.q, query.industry, query.stage, normalizeText(query.location), query.sort, query.limit]);
  return createHash('sha256').update(payload).digest('hex');
}

function encodeCursor(query, anchor) {
  return Buffer.from(JSON.stringify({ v: 1, f: fingerprint(query), s: query.sort, a: anchor }), 'utf8').toString('base64url');
}

function decodeCursor(value, query) {
  if (value === undefined) return null;
  if (typeof value !== 'string' || value.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(value)) invalid('Invalid page cursor.', 'cursor');
  let parsed;
  try {
    const raw = Buffer.from(value, 'base64url').toString('utf8');
    if (Buffer.from(raw, 'utf8').toString('base64url') !== value) invalid('Invalid page cursor.', 'cursor');
    parsed = JSON.parse(raw);
  } catch {
    invalid('Invalid page cursor.', 'cursor');
  }
  const expectedKeys = ['a', 'f', 's', 'v'];
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
      Object.keys(parsed).sort().join(',') !== expectedKeys.join(',') || parsed.v !== 1 ||
      parsed.f !== fingerprint(query) || parsed.s !== query.sort || !parsed.a || typeof parsed.a !== 'object' || Array.isArray(parsed.a) ||
      Object.keys(parsed.a).sort().join(',') !== (query.sort === 'recent' ? 'id,t' : 'id,n') || !uuid.test(parsed.a.id) ||
      (query.sort === 'recent' && (typeof parsed.a.t !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{6}$/.test(parsed.a.t))) ||
      (query.sort === 'name' && typeof parsed.a.n !== 'string')) {
    invalid('Page cursor does not match this search.', 'cursor');
  }
  return parsed.a;
}

function textExpression(path) {
  return `LOWER(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(s.snapshot_json, '${path}')), ''))`;
}

function searchConditions(query, viewerId) {
  const clauses = [
    "b.status = 'published'",
    "s.status = 'approved'",
    's.projection_version = ?',
    's.content_revision = b.content_revision',
    's.id = (SELECT MAX(latest.id) FROM business_submissions latest WHERE latest.business_id = b.id)',
    "owner_role.role_code = 'founder'",
    'owner_role.removed_at IS NULL',
    "owner.status = 'active'",
    'owner.id <> ?',
  ];
  const params = [PROJECTION_VERSION, viewerId];
  if (query.q) {
    const fields = [
      '$.businessName', '$.description', '$.industry', '$.industryLabel',
      '$.businessStage', '$.stageLabel', '$.location',
    ];
    clauses.push(`(${fields.map((path) => `INSTR(${textExpression(path)}, ?) > 0`).join(' OR ')})`);
    const term = normalizeText(query.q);
    params.push(...fields.map(() => term));
  }
  if (query.industry) {
    clauses.push(`(${textExpression('$.industry')} = ? OR ${textExpression('$.industryLabel')} = ?)`);
    params.push(query.industry, query.industry);
  }
  if (query.stage) {
    clauses.push(`(${textExpression('$.businessStage')} = ? OR ${textExpression('$.stageLabel')} = ?)`);
    params.push(query.stage, query.stage);
  }
  if (query.location) {
    clauses.push(`INSTR(${textExpression('$.location')}, ?) > 0`);
    params.push(normalizeText(query.location));
  }
  return { clauses, params };
}

function snapshotFromRow(row) {
  let stored;
  try {
    stored = typeof row.snapshotJson === 'string' ? JSON.parse(row.snapshotJson) : row.snapshotJson;
  } catch {
    throw new ApiError(503, 'DISCOVERY_UNAVAILABLE', 'A published Business record could not be verified.');
  }
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    throw new ApiError(503, 'DISCOVERY_UNAVAILABLE', 'A published Business record could not be verified.');
  }
  const safe = project(stored);
  const digest = createHash('sha256').update(JSON.stringify(safe)).digest('hex');
  if (stored.id !== row.businessId || digest !== row.snapshotHash || typeof safe.businessName !== 'string' || !safe.businessName.trim()) {
    throw new ApiError(503, 'DISCOVERY_UNAVAILABLE', 'A published Business record could not be verified.');
  }
  return { ...safe, projectionVersion: PROJECTION_VERSION, disclosureStage: 1 };
}

async function authorizedRole(db, req) {
  const accountId = req.auth?.participant?.account_db_id;
  if (!Number.isSafeInteger(accountId) || accountId < 1) throw new ApiError(401, 'UNAUTHENTICATED', 'Participant session required.');
  const [role] = resolveRole(await accountRoles(db, accountId));
  if (!role || !['investor', 'professional'].includes(role.role_code)) {
    throw new ApiError(403, 'FORBIDDEN', 'Business Discovery is available in the Investor and Professional workspaces.');
  }
  return accountId;
}

function createBusinessDiscoveryRouter({ db, authenticate = participantAuth } = {}) {
  // Defer database configuration until a request reaches this router. This keeps
  // importing the application safe for tooling that does not initialize a DB.
  const database = db ?? {
    execute: (...args) => require('../../config/database').execute(...args),
    getConnection: (...args) => require('../../config/database').getConnection(...args),
  };
  const router = express.Router();
  router.use(authenticate);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  router.get('/businesses', async (req, res, next) => {
    try {
      const query = parseQuery(req.query);
      const viewerId = await authorizedRole(database, req);
      const { clauses, params } = searchConditions(query, viewerId);
      const from = `FROM businesses b
        JOIN account_roles owner_role ON owner_role.id = b.owner_account_role_id
        JOIN accounts owner ON owner.id = owner_role.account_id
        JOIN business_submissions s ON s.business_id = b.id`;
      const where = clauses.join(' AND ');
      const cursor = decodeCursor(query.cursor, query);
      const cursorClauses = [];
      const cursorParams = [];
      if (cursor && query.sort === 'recent') {
        cursorClauses.push('(s.created_at < ? OR (s.created_at = ? AND b.public_id > ?))');
        cursorParams.push(cursor.t, cursor.t, cursor.id);
      } else if (cursor) {
        const name = textExpression('$.businessName');
        cursorClauses.push(`(${name} > ? OR (${name} = ? AND b.public_id > ?))`);
        cursorParams.push(cursor.n, cursor.n, cursor.id);
      }
      const order = query.sort === 'recent'
        ? 's.created_at DESC, b.public_id ASC'
        : `${textExpression('$.businessName')} ASC, b.public_id ASC`;
      const [rows, countRows] = await Promise.all([
        database.execute(`SELECT b.public_id AS businessId, s.snapshot_json AS snapshotJson,
            s.snapshot_sha256 AS snapshotHash,
            DATE_FORMAT(s.created_at, '%Y-%m-%d %H:%i:%s.%f') AS sortTime,
            ${textExpression('$.businessName')} AS sortName
          ${from} WHERE ${where}${cursorClauses.length ? ` AND ${cursorClauses.join(' AND ')}` : ''}
          ORDER BY ${order} LIMIT ?`, [...params, ...cursorParams, query.limit + 1]),
        database.execute(`SELECT COUNT(*) AS totalCount ${from} WHERE ${where}`, params),
      ]);
      const found = rows[0];
      const selected = found.slice(0, query.limit);
      const items = selected.map(snapshotFromRow);
      const hasMore = found.length > query.limit;
      const last = selected.at(-1);
      const nextCursor = hasMore && last ? encodeCursor(query, query.sort === 'recent'
        ? { t: last.sortTime, id: last.businessId }
        : { n: last.sortName, id: last.businessId }) : null;
      const totalCount = Number(countRows[0][0].totalCount);
      if (!Number.isSafeInteger(totalCount)) throw new ApiError(503, 'DISCOVERY_UNAVAILABLE', 'Discovery result count is unavailable.');
      res.status(200).json({ data: items, page: { cursor: query.cursor ?? null, nextCursor, limit: query.limit, totalCount }, meta: { requestId: req.requestId } });
    } catch (error) {
      next(error);
    }
  });

  router.get('/businesses/:businessId', async (req, res, next) => {
    try {
      const businessId = req.params.businessId;
      if (!uuid.test(businessId)) throw new ApiError(404, 'NOT_FOUND', 'Business not found.');
      const data = await withReadSnapshot(database, async (db) => {
        const viewerId = await authorizedRole(db, req);
        const [rows] = await db.execute(`SELECT b.public_id AS businessId, s.snapshot_json AS snapshotJson,
            s.snapshot_sha256 AS snapshotHash
          FROM businesses b
          JOIN account_roles owner_role ON owner_role.id = b.owner_account_role_id
          JOIN accounts owner ON owner.id = owner_role.account_id
          JOIN business_submissions s ON s.business_id = b.id
          WHERE b.public_id = ? AND b.status = 'published' AND s.status = 'approved'
            AND s.projection_version = ? AND s.content_revision = b.content_revision
            AND s.id = (SELECT MAX(latest.id) FROM business_submissions latest WHERE latest.business_id = b.id)
            AND owner_role.role_code = 'founder' AND owner_role.removed_at IS NULL
            AND owner.status = 'active' AND owner.id <> ?
          LIMIT 1`, [businessId, PROJECTION_VERSION, viewerId]);
        if (!rows.length) throw new ApiError(404, 'NOT_FOUND', 'Business not found.');
        return readBusinessDisclosure(db, req, businessId, snapshotFromRow(rows[0]));
      });
      res.status(200).json({ data, meta: { requestId: req.requestId } });
    } catch (error) {
      next(error);
    }
  });
  return router;
}

module.exports = {
  PROJECTION_VERSION,
  createBusinessDiscoveryRouter,
  decodeCursor,
  encodeCursor,
  parseQuery,
  searchConditions,
  snapshotFromRow,
};
