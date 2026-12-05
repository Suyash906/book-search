'use strict';

const { LRUCache } = require('lru-cache');

/**
 * Small async cache abstraction: { kind, get(key), set(key, value), close() }.
 * - REDIS_URL set   -> Redis (ioredis), shared across instances.
 * - otherwise       -> in-process LRU with TTL.
 * - ttlSeconds == 0 -> caching disabled (no-op).
 * Cache failures never fail a request: they are logged and treated as a miss.
 */

function createNoopCache() {
  return {
    kind: 'none',
    async get() {
      return undefined;
    },
    async set() {},
    async close() {},
  };
}

function createMemoryCache({ ttlSeconds, max = 1000 }) {
  const lru = new LRUCache({ max, ttl: ttlSeconds * 1000 });
  return {
    kind: 'memory',
    async get(key) {
      return lru.get(key);
    },
    async set(key, value) {
      lru.set(key, value);
    },
    async close() {
      lru.clear();
    },
  };
}

function createRedisCache({ redisUrl, ttlSeconds, logger, prefix = 'book-search:' }) {
  // Lazily required so environments without Redis never load the client.
  const Redis = require('ioredis');
  const client = new Redis(redisUrl, {
    keyPrefix: prefix,
    lazyConnect: false,
    // Fail fast instead of queueing commands while Redis is unavailable.
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    retryStrategy: (times) => Math.min(times * 200, 5000),
  });

  let lastErrorLog = 0;
  client.on('error', (err) => {
    const now = Date.now();
    if (now - lastErrorLog > 10000) {
      lastErrorLog = now;
      logger?.warn({ err: { message: err.message, code: err.code } }, 'redis error (cache degraded)');
    }
  });
  client.on('ready', () => logger?.info('redis ready'));

  return {
    kind: 'redis',
    client,
    async get(key) {
      try {
        const raw = await client.get(key);
        return raw == null ? undefined : JSON.parse(raw);
      } catch (err) {
        logger?.warn({ err: { message: err.message }, key }, 'cache get failed');
        return undefined;
      }
    },
    async set(key, value) {
      try {
        await client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
      } catch (err) {
        logger?.warn({ err: { message: err.message }, key }, 'cache set failed');
      }
    },
    async close() {
      try {
        await client.quit();
      } catch {
        client.disconnect();
      }
    },
  };
}

function createCache({ redisUrl, ttlSeconds, logger, max } = {}) {
  if (!ttlSeconds || ttlSeconds <= 0) return createNoopCache();
  if (redisUrl) return createRedisCache({ redisUrl, ttlSeconds, logger });
  return createMemoryCache({ ttlSeconds, max });
}

/**
 * Wrap a cache so any thrown error (including from a misbehaving custom
 * implementation) degrades to a miss / no-op instead of failing the request.
 */
function safeCache(cache, logger) {
  return {
    kind: cache.kind,
    async get(key) {
      try {
        return await cache.get(key);
      } catch (err) {
        logger?.warn({ err, key }, 'cache get failed');
        return undefined;
      }
    },
    async set(key, value) {
      try {
        await cache.set(key, value);
      } catch (err) {
        logger?.warn({ err, key }, 'cache set failed');
      }
    },
    close: () => cache.close(),
  };
}

module.exports = { createCache, createMemoryCache, createNoopCache, safeCache };
