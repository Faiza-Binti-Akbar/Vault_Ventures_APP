const { createValidationError } = require('./admin-verification-queue.errors');

const LIST_QUERY_FIELDS = new Set([
  'cursor',
  'limit',
  'status',
  'submittedFrom',
  'submittedTo',
]);
const DECISION_BODY_FIELDS = new Set(['decision', 'reason', 'expectedVersion']);
const RFC3339_TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-](?:0\d|1\d|2[0-3]):[0-5]\d)$/;

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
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

function validatePathRequestId(req, fields) {
  if (typeof req.params.requestId !== 'string' || req.params.requestId.length === 0) {
    fields.push(fieldError('path.requestId', 'A non-empty request ID is required.'));
  }
}

function validateNoQuery(req, fields) {
  for (const key of Object.keys(req.query || {})) {
    fields.push(fieldError(`query.${key}`, 'Query parameters are not accepted.'));
  }
}

function validateNoBody(req, fields) {
  if (requestHasBody(req) || req.body !== undefined) {
    fields.push(fieldError('body', 'This route does not accept a request body.'));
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

function isRfc3339Timestamp(value) {
  if (typeof value !== 'string') return false;

  const match = RFC3339_TIMESTAMP.exec(value);
  if (!match) return false;

  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthDays = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];

  return (
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= monthDays[month - 1] &&
    hour <= 23 &&
    minute <= 59 &&
    second <= 59
  );
}

function validateListQuery(req, fields) {
  validateNoBody(req, fields);
  const query = req.query || {};

  for (const key of Object.keys(query)) {
    if (!LIST_QUERY_FIELDS.has(key)) {
      fields.push(fieldError(`query.${key}`, 'Query parameter is not accepted.'));
    }
  }

  for (const field of LIST_QUERY_FIELDS) {
    const value = query[field];
    if (value === undefined) continue;

    if (typeof value !== 'string') {
      fields.push(fieldError(`query.${field}`, 'Provide one scalar value.'));
      continue;
    }

    if (field === 'limit' && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1)) {
      fields.push(fieldError('query.limit', 'Limit must be a positive integer.'));
    } else if (
      (field === 'submittedFrom' || field === 'submittedTo') &&
      !isRfc3339Timestamp(value)
    ) {
      fields.push(fieldError(`query.${field}`, 'Provide an RFC 3339 timestamp.'));
    }
  }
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

const validateListRequests = createValidator(validateListQuery);

const validateRequestDetails = createValidator((req, fields) => {
  validatePathRequestId(req, fields);
  validateNoQuery(req, fields);
  validateNoBody(req, fields);
});

const validateDecisionRequest = createValidator((req, fields) => {
  validatePathRequestId(req, fields);
  validateNoQuery(req, fields);
  const body = validateJsonObject(req, DECISION_BODY_FIELDS, fields);
  if (!body) return;

  if (typeof body.decision !== 'string' || body.decision.length === 0) {
    fields.push(fieldError('decision', 'Decision must be a non-empty string.'));
  }

  if (typeof body.reason !== 'string' || body.reason.trim() === '') {
    fields.push(fieldError('reason', 'Reason must be a non-blank string.'));
  }

  if (
    body.expectedVersion !== undefined &&
    typeof body.expectedVersion !== 'string'
  ) {
    fields.push(fieldError('expectedVersion', 'Expected version must be a string.'));
  }
});

module.exports = {
  validateDecisionRequest,
  validateListRequests,
  validateRequestDetails,
};
