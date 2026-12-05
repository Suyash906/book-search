'use strict';

const mongoose = require('mongoose');

mongoose.set('strictQuery', true);

/**
 * Connect to MongoDB with a bounded number of retries.
 * readPreference is applied at the connection level so every query
 * (including lean finds) honours it.
 */
async function connectMongo(uri, { readPreference, logger, retries = 5, retryDelayMs = 2000 } = {}) {
  const conn = mongoose.connection;
  conn.on('connected', () => logger?.info('mongo connected'));
  conn.on('disconnected', () => logger?.warn('mongo disconnected'));
  conn.on('reconnected', () => logger?.info('mongo reconnected'));
  conn.on('error', (err) => logger?.error({ err }, 'mongo connection error'));

  let attempt = 0;
  for (;;) {
    attempt += 1;
    try {
      await mongoose.connect(uri, {
        readPreference,
        serverSelectionTimeoutMS: 10000,
        maxPoolSize: 20,
        // Indexes are created explicitly via ensureIndexes() after connecting:
        // Mongoose's background autoIndex is silently skipped when a
        // non-primary readPreference is set on the connection.
        autoIndex: false,
      });
      return mongoose.connection;
    } catch (err) {
      if (attempt >= retries) throw err;
      logger?.warn({ err, attempt }, 'mongo connect failed, retrying');
      await new Promise((r) => setTimeout(r, retryDelayMs * attempt));
    }
  }
}

/**
 * Create schema indexes (no-op for ones that already exist). Failures are
 * logged, not fatal: the API still works, just slower, and `npm run migrate`
 * can be used to fix conflicting legacy indexes.
 */
async function ensureIndexes(models, logger) {
  for (const model of models) {
    try {
      await model.createIndexes();
      logger?.info({ model: model.modelName }, 'indexes ensured');
    } catch (err) {
      logger?.error({ err, model: model.modelName }, 'index creation failed');
    }
  }
}

function isDbReady() {
  return mongoose.connection.readyState === 1;
}

async function disconnectMongo() {
  await mongoose.disconnect();
}

module.exports = { connectMongo, disconnectMongo, ensureIndexes, isDbReady };
