'use strict';

const { rateLimit } = require('express-rate-limit');
const { errors } = require('../lib/errors');

function createRateLimiter({ windowMs, max }) {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(errors.rateLimited()),
  });
}

module.exports = { createRateLimiter };
