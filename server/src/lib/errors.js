'use strict';

/**
 * Application error carrying an HTTP status and a stable, machine-readable code.
 * Every non-2xx response body has the shape { error: { code, message } }.
 */
class AppError extends Error {
  constructor(status, code, message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.expose = true;
  }
}

const ErrorCodes = Object.freeze({
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL: 'INTERNAL',
  WRITES_DISABLED: 'WRITES_DISABLED',
  NOT_READY: 'NOT_READY',
});

const errors = {
  validation: (message = 'Invalid request') => new AppError(400, ErrorCodes.VALIDATION_ERROR, message),
  unauthorized: (message = 'Missing or invalid API key') => new AppError(401, ErrorCodes.UNAUTHORIZED, message),
  notFound: (message = 'Resource not found') => new AppError(404, ErrorCodes.NOT_FOUND, message),
  conflict: (message = 'Resource already exists') => new AppError(409, ErrorCodes.CONFLICT, message),
  rateLimited: (message = 'Too many requests, please try again later') =>
    new AppError(429, ErrorCodes.RATE_LIMITED, message),
  writesDisabled: (message = 'Writes are disabled on this server') =>
    new AppError(503, ErrorCodes.WRITES_DISABLED, message),
  notReady: (message = 'Service not ready') => new AppError(503, ErrorCodes.NOT_READY, message),
};

module.exports = { AppError, ErrorCodes, errors };
