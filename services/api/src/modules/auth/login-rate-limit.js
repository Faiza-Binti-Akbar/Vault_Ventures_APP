const { createHash } = require('node:crypto');
const { ApiError } = require('../../middleware/api-error');
const { normalizeEmail } = require('./registration.service');

const WINDOW_MS = 60_000;
const MAX_BUCKETS = 100_000;

function createLoginRateLimit(now = () => performance.now(), { participant = false } = {}) {
  const buckets = new Map();
  let sweepAt = 0;

  return function limitLogin(req, res, next) {
    const time = now();
    if (time >= sweepAt) {
      for (const [key, bucket] of buckets) {
        if (bucket.expires <= time) buckets.delete(key);
      }
      sweepAt = time + WINDOW_MS;
    }

    // The API accepts direct connections. Forwarded headers are client input.
    const ip = req.socket.remoteAddress?.replace(/^::ffff:(?=\d)/i, '') ?? 'unknown';
    const email = typeof req.body?.email === 'string' ? normalizeEmail(req.body.email) : '';
    const emailKey = createHash('sha256').update(email).digest('hex');
    const keys = participant ? [`account/${req.auth.participant.account_db_id}`] : [ip, `${ip}/${emailKey}`];
    const limits = participant ? [5] : [30, 5];
    const active = keys.map((key) => {
      const bucket = buckets.get(key);
      if (bucket && bucket.expires > time) return bucket;
      buckets.delete(key);
      return undefined;
    });

    let retryMs = 0;
    for (const [index, bucket] of active.entries()) {
      if (bucket && bucket.count >= limits[index]) {
        retryMs = Math.max(retryMs, bucket.expires - time);
      }
    }
    // Fail closed under memory pressure without evicting active limits.
    const missing = active.filter((bucket) => !bucket).length;
    if (retryMs === 0 && buckets.size + missing > MAX_BUCKETS) retryMs = sweepAt - time;
    if (retryMs > 0) {
      res.setHeader('Retry-After', String(Math.ceil(retryMs / 1000)));
      res.setHeader('Cache-Control', 'no-store');
      return next(new ApiError(429, 'RATE_LIMITED', participant ? 'Too many password-change attempts. Try again later.' : 'Too many sign-in attempts. Try again later.'));
    }

    for (const [index, key] of keys.entries()) {
      const bucket = active[index] ?? { count: 0, expires: time + WINDOW_MS };
      bucket.count += 1;
      buckets.set(key, bucket);
    }
    return next();
  };
}

module.exports = { createLoginRateLimit };
