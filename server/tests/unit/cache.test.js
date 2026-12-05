'use strict';

const { createCache, safeCache } = require('../../src/services/cache');

describe('cache', () => {
  it('uses an in-memory LRU when REDIS_URL is unset', async () => {
    const c = createCache({ ttlSeconds: 60 });
    expect(c.kind).toBe('memory');
    await c.set('k', { a: 1 });
    expect(await c.get('k')).toEqual({ a: 1 });
  });

  it('is a no-op when ttl is 0', async () => {
    const c = createCache({ ttlSeconds: 0 });
    await c.set('k', 1);
    expect(await c.get('k')).toBeUndefined();
  });

  it('degrades gracefully when the backend throws', async () => {
    const warn = jest.fn();
    const broken = {
      kind: 'broken',
      get: async () => {
        throw new Error('down');
      },
      set: async () => {
        throw new Error('down');
      },
      close: async () => {},
    };
    const c = safeCache(broken, { warn });
    await expect(c.get('k')).resolves.toBeUndefined();
    await expect(c.set('k', 1)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
