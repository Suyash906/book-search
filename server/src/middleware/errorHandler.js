'use strict';

const { AppError, ErrorCodes, errors } = require('../lib/errors');

function notFoundHandler(req, _res, next) {
  next(errors.notFound(`Route ${req.method} ${req.path} not found`));
}

/** Translate known framework/driver errors into AppErrors. */
function normalizeError(err) {
  if (err instanceof AppError) return err;
  if (err && err.type === 'entity.parse.failed') {
    return new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Malformed JSON body');
  }
  if (err && err.type === 'entity.too.large') {
    return new AppError(413, ErrorCodes.PAYLOAD_TOO_LARGE, 'Request body too large');
  }
  if (err && (err.type === 'encoding.unsupported' || err.type === 'charset.unsupported')) {
    return new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Unsupported body encoding');
  }
  if (err && err.name === 'ValidationError') {
    return new AppError(400, ErrorCodes.VALIDATION_ERROR, err.message);
  }
  if (err && err.name === 'CastError') {
    return new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Invalid identifier');
  }
  if (err && (err.code === 11000 || err.code === 11001)) {
    return new AppError(409, ErrorCodes.CONFLICT, 'Resource already exists');
  }
  return null;
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const known = normalizeError(err);
  const status = known ? known.status : 500;
  const body = known
    ? { error: { code: known.code, message: known.message } }
    : { error: { code: ErrorCodes.INTERNAL, message: 'Internal server error' } };

  const log = req.log;
  if (status >= 500 && log) {
    log.error({ err }, 'request failed');
  } else if (log) {
    log.debug({ code: body.error.code, msg: body.error.message }, 'request rejected');
  }

  res.set('Cache-Control', 'no-store');
  return res.status(status).json(body);
}

module.exports = { errorHandler, notFoundHandler, normalizeError };
