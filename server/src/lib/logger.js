'use strict';

const pino = require('pino');

function createLogger({ level = 'info', nodeEnv } = {}) {
  return pino({
    level: nodeEnv === 'test' ? 'silent' : level,
    base: { service: 'book-search-server' },
    redact: {
      paths: ['req.headers["x-api-key"]', 'req.headers.authorization', 'req.headers.cookie'],
      censor: '[REDACTED]',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}

module.exports = { createLogger };
