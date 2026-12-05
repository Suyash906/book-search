'use strict';

require('dotenv').config({ quiet: true });

const { loadConfig } = require('./config/env');
const { createLogger } = require('./lib/logger');
const { connectMongo, disconnectMongo, ensureIndexes } = require('./lib/db');
const { Book } = require('./models/book');
const { createCache } = require('./services/cache');
const { createApp } = require('./app');

const SHUTDOWN_TIMEOUT_MS = 10000;

async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    // Logger depends on config; fall back to stderr.
    process.stderr.write(`${err.message}\n`);
    process.exit(1);
  }

  const logger = createLogger({ level: config.logLevel, nodeEnv: config.nodeEnv });
  const cache = createCache({ redisUrl: config.redisUrl, ttlSeconds: config.cacheTtlSeconds, logger });
  logger.info({ cache: cache.kind, readPreference: config.mongoReadPreference }, 'starting');

  try {
    await connectMongo(config.mongoUri, { readPreference: config.mongoReadPreference, logger });
  } catch (err) {
    logger.fatal({ err }, 'could not connect to MongoDB');
    await cache.close().catch(() => {});
    process.exit(1);
  }
  await ensureIndexes([Book], logger);

  const app = createApp({ config, logger, cache });
  const server = app.listen(config.port, () => logger.info({ port: config.port }, 'server listening'));
  // Keep idle connections open longer than typical load balancer timeouts.
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  server.on('error', (err) => {
    logger.fatal({ err }, 'http server error');
    process.exit(1);
  });

  let shuttingDown = false;
  async function shutdown(signal, exitCode = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'shutting down');

    const force = setTimeout(() => {
      logger.error('graceful shutdown timed out, forcing exit');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    force.unref();

    try {
      await new Promise((resolve) => {
        server.close(() => resolve());
        if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
      });
      await disconnectMongo();
      await cache.close();
      logger.info('shutdown complete');
    } catch (err) {
      logger.error({ err }, 'error during shutdown');
      exitCode = 1;
    }
    process.exit(exitCode);
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'unhandled promise rejection');
    shutdown('unhandledRejection', 1);
  });
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'uncaught exception');
    shutdown('uncaughtException', 1);
  });
}

main();
