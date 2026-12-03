const { createValidationError } = require('./admin-auth.errors');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOGIN_FIELDS = new Set(['email', 'password']);
const TOTP_FIELDS = new Set(['totpCode']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function fieldError(field, message) {
  return { field, message };
}

function requestHasBody(req) {
  const contentLength = Number(req.get('content-length'));
  return (
    (Number.isFinite(contentLength) && contentLength > 0) ||
    Boolean(req.get('transfer-encoding'))
  );
}

function validateQuery(req, fields) {
  for (const key of Object.keys(req.query || {})) {
    fields.push(fieldError(`query.${key}`, 'Query parameters are not accepted.'));
  }
}

function validateJsonObject(req, allowedFields, fields) {
  if (!req.is('application/json')) {
    fields.push(fieldError('body', 'Provide a JSON object.'));
    return null;
  }

  if (!isPlainObject(req.body)) {
    fields.push(fieldError('body', 'Request body must be a JSON object.'));
    return null;
  }

  for (const key of Object.keys(req.body)) {
    if (!allowedFields.has(key)) {
      fields.push(fieldError(key, 'Unknown field.'));
    }
  }

  return req.body;
}

function validateBodylessRequest(req, fields, allowEmptyObject) {
  if (!requestHasBody(req) && req.body === undefined) {
    return;
  }

  if (
    allowEmptyObject &&
    req.is('application/json') &&
    isPlainObject(req.body) &&
    Object.keys(req.body).length === 0
  ) {
    return;
  }

  fields.push(fieldError('body', 'This route does not accept request body fields.'));
}

function finishValidation(fields) {
  if (fields.length > 0) {
    throw createValidationError(fields);
  }
}

function createValidator(validate) {
  return (req, res, next) => {
    try {
      const fields = [];
      validate(req, fields);
      finishValidation(fields);
      next();
    } catch (error) {
      next(error);
    }
  };
}

const validateLoginRequest = createValidator((req, fields) => {
  validateQuery(req, fields);
  const body = validateJsonObject(req, LOGIN_FIELDS, fields);
  if (!body) return;

  if (typeof body.email !== 'string' || body.email.trim() === '') {
    fields.push(fieldError('email', 'Email is required and must be a string.'));
  } else {
    const email = body.email.trim();
    if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
      fields.push(fieldError('email', 'Email format or length is invalid.'));
    }
  }

  if (
    typeof body.password !== 'string' ||
    body.password.length < 1 ||
    body.password.length > 1024
  ) {
    fields.push(fieldError('password', 'Password must be a string of 1–1024 characters.'));
  }
});

const validateEmptyBodyRequest = (allowEmptyObject = true) =>
  createValidator((req, fields) => {
    validateQuery(req, fields);
    validateBodylessRequest(req, fields, allowEmptyObject);
  });

const validateTotpRequest = createValidator((req, fields) => {
  validateQuery(req, fields);
  const body = validateJsonObject(req, TOTP_FIELDS, fields);
  if (!body) return;

  if (typeof body.totpCode !== 'string' || !/^[0-9]{6}$/.test(body.totpCode)) {
    fields.push(fieldError('totpCode', 'TOTP code must contain exactly six digits.'));
  }
});

const validateSessionRequest = validateEmptyBodyRequest(false);

module.exports = {
  validateEmptyBodyRequest,
  validateLoginRequest,
  validateSessionRequest,
  validateTotpRequest,
};
