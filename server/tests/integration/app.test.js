'use strict';

const request = require('supertest');
const { startDb, buildApp, Book } = require('../helpers/testApp');
const { backfillLowercase } = require('../../scripts/migrate-add-lowercase');
const { seed } = require('../../scripts/seed');

let db;
beforeAll(async () => {
  db = await startDb();
});
afterAll(async () => {
  await db.stop();
});

describe('health and readiness', () => {
  it('GET /healthz returns ok without touching the DB', async () => {
    const { app } = buildApp({}, { isDbReady: () => false });
    const res = await request(app).get('/healthz').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('GET /readyz returns 200 when Mongo is connected', async () => {
    const { app } = buildApp();
    await request(app).get('/readyz').expect(200);
  });

  it('GET /readyz returns 503 NOT_READY when Mongo is not connected', async () => {
    const { app } = buildApp({}, { isDbReady: () => false });
    const res = await request(app).get('/readyz').expect(503);
    expect(res.body).toEqual({ error: { code: 'NOT_READY', message: expect.any(String) } });
  });
});

describe('cross-cutting behaviour', () => {
  const { app } = buildApp({ CORS_ORIGINS: 'http://allowed.test' });

  it('returns 404 NOT_FOUND with the error shape for unknown routes', async () => {
    const res = await request(app).get('/nope').expect(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: expect.any(String) } });
    await request(app).delete('/api/v1/books').expect(404);
  });

  it('propagates or generates x-request-id', async () => {
    const a = await request(app).get('/healthz').set('x-request-id', 'abc-123');
    expect(a.headers['x-request-id']).toBe('abc-123');
    const b = await request(app).get('/healthz').set('x-request-id', 'bad id with spaces');
    expect(b.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('sets security headers and no x-powered-by', async () => {
    const res = await request(app).get('/healthz');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('applies CORS only for configured origins', async () => {
    const ok = await request(app).get('/healthz').set('Origin', 'http://allowed.test');
    expect(ok.headers['access-control-allow-origin']).toBe('http://allowed.test');
    const bad = await request(app).get('/healthz').set('Origin', 'http://evil.test');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns 500 INTERNAL without leaking details on unexpected errors', async () => {
    const spy = jest.spyOn(Book, 'find').mockImplementation(() => {
      throw new Error('secret internal detail');
    });
    try {
      const res = await request(app).get('/api/v1/books').query({ q: 'x' }).expect(500);
      expect(res.body).toEqual({ error: { code: 'INTERNAL', message: 'Internal server error' } });
    } finally {
      spy.mockRestore();
    }
  });

  it('rate limits API routes with 429 RATE_LIMITED', async () => {
    const { app: limited } = buildApp({ RATE_LIMIT_MAX: '2' });
    await request(limited).get('/api/v1/books').query({ q: 'a' }).expect(200);
    await request(limited).get('/api/v1/books').query({ q: 'a' }).expect(200);
    const res = await request(limited).get('/api/v1/books').query({ q: 'a' }).expect(429);
    expect(res.body).toEqual({ error: { code: 'RATE_LIMITED', message: expect.any(String) } });
    // Health checks are not rate limited.
    await request(limited).get('/healthz').expect(200);
  });
});

describe('scripts', () => {
  beforeEach(async () => {
    await Book.deleteMany({});
  });

  it('seed inserts the requested number of books in batches with bookNameLower', async () => {
    const n = await seed({ count: 250, batchSize: 100, drop: false, log: () => {} });
    expect(n).toBe(250);
    expect(await Book.countDocuments()).toBe(250);
    expect(await Book.countDocuments({ bookNameLower: { $exists: false } })).toBe(0);
  });

  it('migration backfills bookNameLower idempotently', async () => {
    await Book.collection.insertMany(
      Array.from({ length: 25 }, (_, i) => ({ bookName: `Legacy BOOK ${i}`, authorName: 'X' })),
    );
    await Book.collection.insertOne({ bookName: 'Already', bookNameLower: 'already', authorName: 'X' });
    const first = await backfillLowercase({ model: Book, batchSize: 10, log: () => {} });
    expect(first).toBe(25);
    expect(await Book.countDocuments({ bookNameLower: { $exists: false } })).toBe(0);
    expect((await Book.findOne({ bookName: 'Legacy BOOK 3' }).lean()).bookNameLower).toBe('legacy book 3');
    const second = await backfillLowercase({ model: Book, batchSize: 10, log: () => {} });
    expect(second).toBe(0);
  });
});
