const { createHash, randomBytes } = require('node:crypto');
const express = require('express');
const { ApiError } = require('../../middleware/api-error');
const { Argon2PasswordHasher } = require('../auth/password-hasher');
const {
  AdminLoginRateLimitService, AdminMfaChallengeService, AdminRecoveryCodeService,
  AdminSessionService, AdminTotpVerificationService, createAdminPasswordVerificationService,
} = require('./admin-auth.domain');
const { createMemoryAdminAuth, createMemoryAdminRateLimiter } = require('./admin-auth.development.memory');
const { createDevelopmentTotp } = require('./admin-auth.development.totp');
const { validateLoginRequest, validateTotpRequest, validateEmptyBodyRequest, validateSessionRequest } =
  require('./admin-auth.validation');

const cookieOptions = { httpOnly: true, sameSite: 'strict', path: '/api' };
const sessionCookie = 'vv_development_session';
const challengeCookie = 'vv_development_challenge';
const challengeMs = 5 * 60 * 1000;
const opaque = () => randomBytes(32).toString('base64url');
const hash = (value) => createHash('sha256').update(value).digest('hex');

function cookie(req, name) {
  const matches = (req.get('cookie') || '').split(';').map((part) => part.trim())
    .filter((part) => part.startsWith(name + '='));
  if (matches.length !== 1) return null;
  const value = matches[0].slice(name.length + 1);
  return /^[\w-]{43}$/.test(value) ? value : null;
}

const unauthorized = () => new ApiError(401, 'UNAUTHENTICATED', 'Authentication could not be completed');
const isDevProxy = (req) => req.get('x-verification-development') === 'local-preview';

async function createDevelopmentAdminAuth({
  email, password, origin = 'http://127.0.0.1:5173',
  clock = { now: () => new Date() },
  delay = { wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) },
  auditRepository,
}) {
  if (process.env.NODE_ENV === 'production') throw new Error('Synthetic Admin authentication cannot run in production');
  if (typeof email !== 'string' || !/^[^@\s]+@example\.test$/i.test(email) ||
      typeof password !== 'string' || password.length < 16 || password.length > 1024) {
    throw new Error('Configure a synthetic @example.test email and a development password of 16–1024 characters');
  }
  email = email.toLowerCase();
  const hasher = new Argon2PasswordHasher();
  const adminId = 'synthetic-reviewer';
  const store = createMemoryAdminAuth({
    id: adminId, email, passwordHash: await hasher.hash(password),
    status: 'active', totpReenrollmentRequired: false,
  });
  const { unitOfWork, accountRepository, challengeRepository, enrollmentRepository } = store;
  const domain = {
    clock, auditRepository: auditRepository ?? store.auditRepository,
    unitOfWork, adminAccountRepository: accountRepository,
  };
  const passwordService = createAdminPasswordVerificationService({ ...domain, dummyPasswordHash: await hasher.hash(opaque()) });
  const { secretCipher, totpVerifier, generate } = createDevelopmentTotp();
  const totp = new AdminTotpVerificationService({ ...store, ...domain, secretCipher, totpVerifier });
  const challenge = new AdminMfaChallengeService({
    ...domain, challengeRepository,
    challengeTokenGenerator: { generate: opaque }, challengeTokenHasher: { hash },
  });
  const sessions = new AdminSessionService({
    ...domain, sessionRepository: store.sessionRepository,
    sessionCredentialGenerator: { generate: opaque }, sessionCredentialHasher: { hash },
  });
  const recovery = new AdminRecoveryCodeService({
    ...domain, recoveryCodeRepository: store.recoveryCodeRepository,
    recoveryCodeGenerator: { generate: () => randomBytes(16).toString('base64url') },
    recoveryCodeHasher: { hash: (code) => hasher.hash(code), verify: (code, digest) => hasher.verify(digest, code) },
  });
  const limiter = new AdminLoginRateLimitService({
    ...domain, delay, rateLimitRepository: createMemoryAdminRateLimiter(),
    accountDelayPolicy: { getDelayMs: (count) => (count - 4) * 50, getMaximumDelayMs: () => 250 },
  });

  function rateLimit(req, candidate, authenticate) {
    return limiter.runLoginAttempt({
      accountKey: candidate === email ? 'configured-admin' : 'unknown-admin',
      ipKey: req.ip,
      authenticate,
    });
  }

  async function currentSession(req) {
    const token = cookie(req, sessionCookie);
    return isDevProxy(req) && token ? sessions.validate(token) : null;
  }

  function pending(req) {
    const token = cookie(req, challengeCookie);
    const entry = token && challengeRepository.inspect(hash(token), clock.now());
    return entry ? { ...entry, token } : null;
  }

  async function issueChallenge(purpose) {
    return challenge.create({ adminId, purpose, expiresAt: new Date(clock.now().getTime() + challengeMs) });
  }

  function sendChallenge(res, value, stage) {
    res.cookie(challengeCookie, value.token, { ...cookieOptions, maxAge: challengeMs });
    return { stage };
  }

  function sendSession(res, value, codes) {
    res.clearCookie(challengeCookie, cookieOptions);
    res.cookie(sessionCookie, value.credential, { ...cookieOptions, maxAge: 8 * 60 * 60 * 1000 });
    return {
      stage: 'authenticated', idleExpiresAt: value.idleExpiresAt, absoluteExpiresAt: value.absoluteExpiresAt,
      serverNow: clock.now(),
      ...(codes ? { recoveryCodes: codes } : {}),
    };
  }

  const router = express.Router();
  function endpoint(method, path, validator, action) {
    router[method](path, validator, async (req, res, next) => {
      try {
        if (!isDevProxy(req)) throw unauthorized();
        if (method === 'post' && req.get('origin') !== origin) {
          throw new ApiError(403, 'FORBIDDEN', 'Request origin could not be verified');
        }
        const data = await action(req, res);
        res.set('Cache-Control', 'no-store').json({ data, meta: { requestId: req.requestId } });
      } catch (error) {
        next(error.code === 'RATE_LIMITED'
          ? new ApiError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.')
          : error);
      }
    });
  }

  endpoint('post', '/login', validateLoginRequest, async (req, res) => {
    const candidate = req.body.email.trim().toLowerCase();
    const result = await unitOfWork.run(async () => {
      const identity = await rateLimit(req, candidate, () => passwordService.verifyCredentials({
        email: candidate, password: req.body.password,
      }));
      if (!identity) return null;
      const account = await accountRepository.findById(adminId);
      const stage = enrollmentRepository.hasFactor() || account.totpReenrollmentRequired ? 'mfa' : 'enroll';
      return { stage, value: await issueChallenge(stage) };
    });
    if (!result) throw unauthorized();
    return sendChallenge(res, result.value, result.stage);
  });

  endpoint('post', '/enrollment/start', validateEmptyBodyRequest(), async (req) => {
    const factor = await unitOfWork.run(async (tx) => {
      if (pending(req)?.purpose !== 'enroll') return null;
      const generated = generate();
      enrollmentRepository.save({ encrypted: generated.encrypted }, tx);
      return generated;
    });
    if (!factor) throw unauthorized();
    return { setupKey: factor.setupKey };
  });

  endpoint('post', '/enrollment/confirm', validateTotpRequest, async (req, res) => {
    const result = await unitOfWork.run(async (tx) => {
      const entry = pending(req);
      const enrollment = enrollmentRepository.read();
      if (entry?.purpose !== 'enroll' || !enrollment) return null;
      let match;
      const verified = await rateLimit(req, email, async () => {
        match = totpVerifier.verify({
          secret: secretCipher.decrypt(enrollment.encrypted), code: req.body.totpCode, at: clock.now(),
        });
        return match ? { adminId } : null;
      });
      if (!verified) return null;
      if (!await challenge.consume({ token: entry.token, purpose: 'enroll' })) throw unauthorized();
      enrollmentRepository.activate(enrollment.encrypted, match.matchedStep, tx);
      const codes = await recovery.issue({ adminId });
      return { codes, value: await sessions.create({ adminId }) };
    });
    if (!result) throw unauthorized();
    return sendSession(res, result.value, result.codes);
  });

  endpoint('post', '/mfa/verify', validateTotpRequest, async (req, res) => {
    const value = await unitOfWork.run(async () => {
      const entry = pending(req);
      if (entry?.purpose !== 'mfa') return null;
      const verified = await rateLimit(req, email, async () =>
        await totp.verify({ adminId, code: req.body.totpCode }) ? { adminId } : null);
      if (!verified) return null;
      if (!await challenge.consume({ token: entry.token, purpose: 'mfa' })) throw unauthorized();
      return sessions.create({ adminId });
    });
    if (!value) throw unauthorized();
    return sendSession(res, value);
  });

  function validateRecovery(req, _res, next) {
    if (!req.is('application/json') || Object.keys(req.query).length ||
        !req.body || Object.keys(req.body).length !== 1 ||
        typeof req.body.code !== 'string' || !/^[\w-]{22}$/.test(req.body.code.trim())) {
      next(new ApiError(400, 'VALIDATION_FAILED', 'A valid recovery code is required'));
      return;
    }
    next();
  }

  endpoint('post', '/recovery/consume', validateRecovery, async (req, res) => {
    const value = await unitOfWork.run(async () => {
      const entry = pending(req);
      if (entry?.purpose !== 'mfa') return null;
      const verified = await rateLimit(req, email, async () =>
        (await recovery.consume({ adminId, code: req.body.code.trim() })).consumed ? { adminId } : null);
      if (!verified) return null;
      if (!await challenge.consume({ token: entry.token, purpose: 'mfa' })) throw unauthorized();
      await sessions.revokeAllForAdmin({ adminId, reason: 'recovery' });
      return issueChallenge('enroll');
    });
    if (!value) throw unauthorized();
    res.clearCookie(sessionCookie, cookieOptions);
    return sendChallenge(res, value, 'enroll');
  });

  endpoint('post', '/recovery/regenerate', validateTotpRequest, async (req) => {
    const codes = await unitOfWork.run(async () => {
      const session = await currentSession(req);
      if (!session || session.totpReenrollmentRequired) return null;
      const verified = await rateLimit(req, email, async () =>
        await totp.verify({ adminId, code: req.body.totpCode }) ? { adminId } : null);
      return verified ? recovery.issue({ adminId }) : null;
    });
    if (!codes) throw unauthorized();
    return { recoveryCodes: codes };
  });

  endpoint('get', '/session', validateSessionRequest, async (req) => {
    const session = await currentSession(req);
    if (!session || session.totpReenrollmentRequired) throw unauthorized();
    return {
      stage: 'authenticated', idleExpiresAt: session.idleExpiresAt, absoluteExpiresAt: session.absoluteExpiresAt,
      serverNow: clock.now(),
    };
  });

  endpoint('post', '/logout', validateEmptyBodyRequest(), async (req, res) => {
    await unitOfWork.run(async () => {
      const token = cookie(req, sessionCookie);
      if (token) await sessions.revoke(token);
      const entry = pending(req);
      if (entry) await challenge.consume({ token: entry.token, purpose: entry.purpose });
    });
    res.clearCookie(sessionCookie, cookieOptions);
    res.clearCookie(challengeCookie, cookieOptions);
    return { stage: 'signed_out' };
  });

  return {
    router,
    sessionUnitOfWork: unitOfWork,
    auditEvents() {
      return store.auditEvents().flatMap(({ event, adminId, occurredAt, reason }) => {
        const code = {
          'admin.auth.session.created': 'AD-EVT-001',
          'admin.auth.password.rejected': 'AD-EVT-002',
          'admin.auth.totp.rejected': 'AD-EVT-002',
          'admin.auth.totp.replay_rejected': 'AD-EVT-002',
          'admin.auth.recovery_code.rejected': 'AD-EVT-002',
        }[event] ?? (event === 'admin.auth.session.revoked' && reason === 'logout' ? 'AD-EVT-003' : null);
        return code ? [{ event: code, adminId, targetId: adminId, targetType: 'admin', occurredAt: occurredAt.toISOString() }] : [];
      });
    },
    verificationSession: {
      async resolve(req) {
        const session = await currentSession(req);
        return session && {
          adminId: session.adminId, active: true, fullAdmin: true, mfaComplete: true,
          reenrollmentRequired: session.totpReenrollmentRequired,
          permissions: [
            'verification:list', 'verification:read', 'verification:decide',
            'participants:list', 'participants:read', 'overview:read',
            'participants:manage', 'businesses:read', 'businesses:moderate', 'audit:read',
          ],
        };
      },
      async verifyMutation(req) { return isDevProxy(req) && req.get('origin') === origin; },
    },
  };
}

module.exports = { createDevelopmentAdminAuth };
