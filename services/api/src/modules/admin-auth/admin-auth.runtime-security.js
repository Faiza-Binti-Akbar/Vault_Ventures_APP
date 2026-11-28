const { timingSafeEqual } = require('node:crypto');
const { ApiError } = require('../../middleware/api-error');
const { AdminLoginRateLimitService, AdminLoginRateLimitedError } = require('./admin-auth.domain');

function createAdminBrowserSecurity({ origin, cookieName, sameSite, csrfHeader, csrfTokens }) {
  const allowed = new URL(origin);
  if (allowed.protocol !== 'https:' || allowed.origin !== origin) throw new TypeError('An exact HTTPS Admin origin is required');
  if (typeof cookieName !== 'string' || !/^[A-Za-z0-9_-]+$/.test(cookieName) ||
      !['strict', 'lax', 'none'].includes(sameSite) ||
      typeof csrfHeader !== 'string' || !/^[a-z][a-z0-9-]*$/i.test(csrfHeader) ||
      typeof csrfTokens?.getExpected !== 'function') {
    throw new TypeError('Approved Admin cookie and CSRF configuration is required');
  }
  const cookieOptions = { secure: true, httpOnly: true, sameSite, path: '/' };

  return {
    setSessionCookie(res, credential) {
      if (typeof credential !== 'string' || !/^[A-Za-z0-9_-]+$/.test(credential)) throw new TypeError('Invalid opaque credential');
      res.cookie(cookieName, credential, cookieOptions);
    },
    clearSessionCookie(res) {
      res.clearCookie(cookieName, cookieOptions);
    },
    readSessionCookie(req) {
      const matches = (req.get('cookie') || '').split(';').map((part) => part.trim())
        .filter((part) => part.startsWith(cookieName + '='));
      if (matches.length !== 1) return null;
      const credential = matches[0].slice(cookieName.length + 1);
      return /^[A-Za-z0-9_-]+$/.test(credential) ? credential : null;
    },
    async verifyMutation(req, { sessionId } = {}) {
      const received = req.get(csrfHeader);
      if (req.get('origin') !== origin || typeof sessionId !== 'string' || !sessionId || !received || received.includes(',')) return false;
      const expected = await csrfTokens.getExpected(sessionId);
      if (typeof expected !== 'string' || !expected) return false;
      const left = Buffer.from(expected);
      const right = Buffer.from(received);
      return left.length === right.length && timingSafeEqual(left, right);
    },
  };
}

// The injected store must serialize overlapping account and IP keys and commit
// failure counts before returning. Issue challenges or sessions only after run resolves.
function createAtomicAdminLoginLimiter({ attemptStore, ...dependencies }) {
  if (typeof attemptStore?.run !== 'function') throw new TypeError('Atomic Admin attempt storage is required');
  return {
    async runLoginAttempt(attempt) {
      let outcome;
      let completed;
      let started = false;
      try {
        outcome = await attemptStore.run({ accountKey: attempt.accountKey, ipKey: attempt.ipKey }, async (rateLimitRepository) => {
          if (started) throw new Error('Repeated attempt callback');
          started = true;
          const limiter = new AdminLoginRateLimitService({ ...dependencies, rateLimitRepository });
          try {
            completed = { identity: await limiter.runLoginAttempt(attempt) };
          } catch (error) {
            if (!(error instanceof AdminLoginRateLimitedError)) throw error;
            completed = { limited: true };
          }
          return completed;
        });
        if (!completed || outcome !== completed) throw new Error('Missing attempt result');
      } catch {
        throw new ApiError(503, 'FEATURE_NOT_ENABLED', 'Admin sign-in is temporarily unavailable');
      }
      if (outcome.limited) throw new AdminLoginRateLimitedError();
      return outcome.identity;
    },
  };
}

module.exports = { createAdminBrowserSecurity, createAtomicAdminLoginLimiter };
