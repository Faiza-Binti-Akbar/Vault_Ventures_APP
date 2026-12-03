const { ApiError } = require('../../middleware/api-error');

const FEATURE_NOT_ENABLED_MESSAGE = 'Admin verification queue is not enabled';

function createFeatureNotEnabledError() {
  return new ApiError(503, 'FEATURE_NOT_ENABLED', FEATURE_NOT_ENABLED_MESSAGE);
}

function createValidationError(fields) {
  return new ApiError(400, 'VALIDATION_FAILED', 'Request validation failed', fields);
}

module.exports = {
  createFeatureNotEnabledError,
  createValidationError,
  FEATURE_NOT_ENABLED_MESSAGE,
};
