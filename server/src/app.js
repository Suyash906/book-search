'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');

const { createLogger } = require('./lib/logger');
const { isDbReady: defaultIsDbReady } = require('./lib/db');
const { requestLogger } = require('./middleware/requestLogger');
const { createRateLimiter } = require('./middleware/rateLimit');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const { createCache, safeCache } = require('./services/cache');
const { createBookSearchService } = require('./services/bookSearch');
const { createBookWriteService } = require('./services/bookWrite');
const { createBooksController } = require('./controllers/books');
const { createHealthController } = require('./controllers/health');
const { createBooksRouter } = require('./routes/books');
const { createHealthRouter } = require('./routes/health');

function buildCorsOptions(origins) {
  return {
    origin: origins.includes('*') ? '*' : origins,
    methods: ['GET', 'HEAD', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'x-api-key', 'x-request-id'],
    exposedHeaders: ['x-request-id'],
    maxAge: 600,
  };
}

/**
 * Build the Express application. Does not listen and does not connect to the
 * database; see src/server.js for process lifecycle.
 *
 * @param {object} deps
 * @param {object} deps.config   result of loadConfig()
 * @param {object} [deps.logger] pino logger
 * @param {object} [deps.cache]  cache implementation (see services/cache.js)
 * @param {Function} [deps.isDbReady]
 */
function createApp({ config, logger, cache, isDbReady = defaultIsDbReady }) {
  if (!config) throw new Error('createApp requires a config object');
  const log = logger || createLogger({ level: config.logLevel, nodeEnv: config.nodeEnv });
  const searchCache = safeCache(
    cache || createCache({ ttlSeconds: config.cacheTtlSeconds, logger: log }),
    log,
  );

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use(requestLogger(log));
  app.use(helmet());
  app.use(cors(buildCorsOptions(config.corsOrigins)));
  app.use(compression());

  // Health endpoints: not rate limited, no body parsing needed.
  app.use(createHealthRouter({ controller: createHealthController({ isDbReady }) }));

  const api = express.Router();
  api.use(createRateLimiter({ windowMs: config.rateLimitWindowMs, max: config.rateLimitMax }));
  api.use(express.json({ limit: '10kb' }));

  const controller = createBooksController({
    searchService: createBookSearchService({ cache: searchCache, logger: log }),
    writeService: createBookWriteService(),
    cacheTtlSeconds: config.cacheTtlSeconds,
  });
  api.use('/books', createBooksRouter({ controller, apiKey: config.apiKey }));

  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
