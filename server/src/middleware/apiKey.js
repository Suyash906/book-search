'use strict';

const crypto = require('node:crypto');
const { errors } = require('../lib/errors');

/**
 * Constant-time string comparison without hashing. Both values are copied
 * into equal-length buffers so crypto.timingSafeEqual never throws, and the
 * length check is folded in afterwards so mismatched lengths take the same path.
 */
function safeEqual(provided, expected) {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  const size = Math.max(a.length, b.length, 1);
  const pa = Buffer.alloc(size);
  const pb = Buffer.alloc(size);
  a.copy(pa);
  b.copy(pb);
  const sameBytes = crypto.timingSafeEqual(pa, pb);
  return sameBytes && a.length === b.length;
}

/**
 * Require a matching `x-api-key` header.
 * If no API key is configured, writes are disabled entirely (503).
 */
function requireApiKey(apiKey) {
  return (req, _res, next) => {
    if (!apiKey) return next(errors.writesDisabled());
    const provided = req.get('x-api-key');
    if (typeof provided !== 'string' || provided.length === 0) {
      return next(errors.unauthorized('Missing API key'));
    }
    if (!safeEqual(provided, apiKey)) {
      return next(errors.unauthorized('Invalid API key'));
    }
    return next();
  };
}

module.exports = { requireApiKey, safeEqual };
