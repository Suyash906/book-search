'use strict';

const { loadConfig } = require('../../src/config/env');

describe('loadConfig', () => {
  it('fails fast when MONGO_URI is missing', () => {
    expect(() => loadConfig({})).toThrow(/MONGO_URI/);
  });

  it('rejects a non-mongodb URI', () => {
    expect(() => loadConfig({ MONGO_URI: 'http://x' })).toThrow(/MONGO_URI/);
  });

  it('rejects a wildcard or malformed CORS origin', () => {
    for (const CORS_ORIGINS of ['*', 'http://a.com,*', 'a.com', 'http://a.com/']) {
      expect(() => loadConfig({ MONGO_URI: 'mongodb://localhost/db', CORS_ORIGINS })).toThrow(/CORS_ORIGINS/);
    }
  });

  it('applies defaults', () => {
    const c = loadConfig({ MONGO_URI: 'mongodb://localhost/db' });
    expect(c).toMatchObject({
      port: 3002,
      corsOrigins: ['http://localhost:5173'],
      cacheTtlSeconds: 60,
      mongoReadPreference: 'secondaryPreferred',
      logLevel: 'info',
      rateLimitWindowMs: 60000,
      rateLimitMax: 120,
      trustProxy: 1,
      apiKey: undefined,
      redisUrl: undefined,
    });
  });

  it('parses lists and validates enums/numbers', () => {
    const c = loadConfig({ MONGO_URI: 'mongodb://h/db', CORS_ORIGINS: 'https://a.com, https://b.com', API_KEY: '' });
    expect(c.corsOrigins).toEqual(['https://a.com', 'https://b.com']);
    expect(c.apiKey).toBeUndefined();
    expect(() => loadConfig({ MONGO_URI: 'mongodb://h/db', MONGO_READ_PREFERENCE: 'bogus' })).toThrow();
    expect(() => loadConfig({ MONGO_URI: 'mongodb://h/db', PORT: 'abc' })).toThrow(/PORT/);
  });
});
