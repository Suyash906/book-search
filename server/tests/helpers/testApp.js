'use strict';

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { loadConfig } = require('../../src/config/env');
const { createApp } = require('../../src/app');
const { createMemoryCache } = require('../../src/services/cache');
const { Book } = require('../../src/models/book');

const TEST_API_KEY = 'test-api-key-0123456789';

async function startDb() {
  const mongod = await MongoMemoryServer.create();
  // Mirror production: non-primary read preference + explicit index creation.
  await mongoose.connect(mongod.getUri(), { readPreference: 'secondaryPreferred', autoIndex: false });
  await Book.createIndexes();
  return {
    mongod,
    async stop() {
      await mongoose.disconnect();
      await mongod.stop();
    },
  };
}

function buildApp(envOverrides = {}, deps = {}) {
  const config = loadConfig({
    NODE_ENV: 'test',
    MONGO_URI: 'mongodb://127.0.0.1:27017/unused',
    API_KEY: TEST_API_KEY,
    RATE_LIMIT_MAX: '100000',
    CACHE_TTL_SECONDS: '0',
    ...envOverrides,
  });
  const app = createApp({ config, ...deps });
  return { app, config };
}

module.exports = { startDb, buildApp, TEST_API_KEY, Book, createMemoryCache };
