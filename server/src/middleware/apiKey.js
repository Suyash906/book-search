'use strict';

const crypto = require('node:crypto');
const { errors } = require('../lib/errors');

// Per-process random key: digests are only used for a fixed-length,
// constant-time comparison and are never stored or exposed.
const hmacKey = crypto.randomBytes(32);
const digest = (value) => crypto.createHmac('sha256', hmacKey).update(String(value), 'utf8').digest();

/**
 * Require a matching `x-api-key` header. Both values are HMAC-ed to a fixed
 * length first so crypto.timingSafeEqual neither throws nor leaks length.
 * If no API key is configured, writes are disabled entirely (503).
 */
function requireApiKey(apiKey) {
  const expected = apiKey ? digest(apiKey) : null;
  return (req, _res, next) => {
    if (!expected) return next(errors.writesDisabled());
    const provided = req.get('x-api-key');
    if (typeof provided !== 'string' || provided.length === 0) {
      return next(errors.unauthorized('Missing API key'));
    }
    if (!crypto.timingSafeEqual(digest(provided), expected)) {
      return next(errors.unauthorized('Invalid API key'));
    }
    return next();
  };
}

module.exports = { requireApiKey };
