'use strict';

const request = require('supertest');
const { startDb, buildApp, Book, createMemoryCache } = require('../helpers/testApp');

let db;
beforeAll(async () => {
  db = await startDb();
});
afterAll(async () => {
  await db.stop();
});
beforeEach(async () => {
  await Book.deleteMany({});
});

const seed = (names) => Book.insertMany(names.map((bookName) => ({ bookName, authorName: 'Author' })));

describe('GET /api/v1/books', () => {
  const { app } = buildApp({ CACHE_TTL_SECONDS: '30' }, { cache: createMemoryCache({ ttlSeconds: 0.001 }) });

  it('returns case-insensitive prefix matches in the contract shape', async () => {
    await seed(['Harry Potter', 'harry and the hendersons', 'HARRIET', 'The Harry Book', 'Dune']);
    const res = await request(app).get('/api/v1/books').query({ q: 'HaRrY' }).expect(200);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.headers['cache-control']).toBe('public, max-age=30');
    expect(res.body.nextCursor).toBeNull();
    expect(res.body.items.map((i) => i.bookName)).toEqual(['harry and the hendersons', 'Harry Potter']);
    for (const item of res.body.items) {
      expect(Object.keys(item).sort()).toEqual(['authorName', 'bookName', 'id']);
      expect(item.id).toMatch(/^[a-f0-9]{24}$/);
    }
  });

  it('is a prefix match, not a substring match', async () => {
    await seed(['The Harry Book']);
    const res = await request(app).get('/api/v1/books').query({ q: 'harry' }).expect(200);
    expect(res.body.items).toEqual([]);
  });

  it('trims q', async () => {
    await seed(['Dune']);
    const res = await request(app).get('/api/v1/books').query({ q: '  dun  ' }).expect(200);
    expect(res.body.items).toHaveLength(1);
  });

  it.each([
    ['(', ['(Parenthetical) Tales']],
    ['.*', ['.* regex primer']],
    ['c++', ['C++ Primer']],
    ['[a', ['[a]rray Book']],
    ['a|b', []],
    ['(a+)+$', []],
  ])('treats regex metacharacters in %p literally', async (q, expected) => {
    await seed(['(Parenthetical) Tales', '.* regex primer', 'C++ Primer', '[a]rray Book', 'Anything', 'b book']);
    const res = await request(app).get('/api/v1/books').query({ q }).expect(200);
    expect(res.body.items.map((i) => i.bookName)).toEqual(expected);
  });

  it('pages through results with a keyset cursor, no duplicates or gaps', async () => {
    // Include duplicate names to exercise the _id tiebreaker.
    const names = [];
    for (let i = 0; i < 23; i += 1) names.push(`Book ${String(i % 10).padStart(2, '0')}`);
    names.push('Other');
    await seed(names);

    const seen = [];
    let cursor;
    let pages = 0;
    do {
      const res = await request(app)
        .get('/api/v1/books')
        .query({ q: 'book', limit: 5, ...(cursor ? { cursor } : {}) })
        .expect(200);
      pages += 1;
      expect(res.body.items.length).toBeLessThanOrEqual(5);
      seen.push(...res.body.items);
      cursor = res.body.nextCursor;
    } while (cursor && pages < 20);

    expect(pages).toBe(5);
    expect(seen).toHaveLength(23);
    expect(new Set(seen.map((i) => i.id)).size).toBe(23);
    const keys = seen.map((i) => i.bookName.toLowerCase());
    expect(keys).toEqual([...keys].sort());
  });

  it('returns nextCursor null when the last page is exactly full', async () => {
    await seed(['A1', 'A2', 'A3', 'A4']);
    const first = await request(app).get('/api/v1/books').query({ q: 'a', limit: 2 }).expect(200);
    expect(first.body.nextCursor).toEqual(expect.any(String));
    const second = await request(app)
      .get('/api/v1/books')
      .query({ q: 'a', limit: 2, cursor: first.body.nextCursor })
      .expect(200);
    expect(second.body.items.map((i) => i.bookName)).toEqual(['A3', 'A4']);
    expect(second.body.nextCursor).toBeNull();
  });

  it('defaults limit to 12 and clamps out-of-range limits to 1..50', async () => {
    await seed(Array.from({ length: 60 }, (_, i) => `Item ${i}`));
    const def = await request(app).get('/api/v1/books').query({ q: 'item' }).expect(200);
    expect(def.body.items).toHaveLength(12);
    const big = await request(app).get('/api/v1/books').query({ q: 'item', limit: 1000 }).expect(200);
    expect(big.body.items).toHaveLength(50);
    const zero = await request(app).get('/api/v1/books').query({ q: 'item', limit: 0 }).expect(200);
    expect(zero.body.items).toHaveLength(1);
    const neg = await request(app).get('/api/v1/books').query({ q: 'item', limit: -5 }).expect(200);
    expect(neg.body.items).toHaveLength(1);
  });

  it.each([
    ['missing q', {}],
    ['empty q', { q: '' }],
    ['whitespace q', { q: '   ' }],
    ['q too long', { q: 'x'.repeat(101) }],
    ['non-integer limit', { q: 'a', limit: 'ten' }],
    ['fractional limit', { q: 'a', limit: '2.5' }],
    ['garbage cursor', { q: 'a', cursor: 'not a cursor!' }],
    ['undecodable cursor', { q: 'a', cursor: 'Zm9v' }],
  ])('rejects %s with 400 VALIDATION_ERROR', async (_name, query) => {
    const res = await request(app).get('/api/v1/books').query(query).expect(400);
    expect(res.body).toEqual({ error: { code: 'VALIDATION_ERROR', message: expect.any(String) } });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('rejects repeated q parameters', async () => {
    const res = await request(app).get('/api/v1/books?q=a&q=b').expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('does not use mongo operators passed via query string', async () => {
    await seed(['Dune']);
    const res = await request(app).get('/api/v1/books?q[$ne]=x').expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('query plan', () => {
  it('uses the { bookNameLower, _id } index (no collection scan, no in-memory sort)', async () => {
    await seed(Array.from({ length: 200 }, (_, i) => `Plan ${i}`));
    const { escapeRegex } = require('../../src/lib/escapeRegex');
    const explain = await Book.find({ bookNameLower: { $regex: `^${escapeRegex('plan 1(')}` } })
      .sort({ bookNameLower: 1, _id: 1 })
      .limit(13)
      .explain('executionStats');
    const plan = JSON.stringify(explain.queryPlanner.winningPlan);
    expect(plan).toContain('bookNameLower_1__id_1');
    expect(plan).not.toContain('COLLSCAN');
    expect(plan).not.toMatch(/"stage":"SORT"/);
    expect(explain.executionStats.totalDocsExamined).toBe(0);
  });
});

describe('search caching', () => {
  it('serves repeated identical queries from cache', async () => {
    const cache = createMemoryCache({ ttlSeconds: 60 });
    const { app } = buildApp({ CACHE_TTL_SECONDS: '60' }, { cache });
    await seed(['Cached Book']);
    const first = await request(app).get('/api/v1/books').query({ q: 'cached' }).expect(200);
    await Book.deleteMany({});
    // Normalized key: different case / whitespace hits the same entry.
    const second = await request(app).get('/api/v1/books').query({ q: '  CACHED ' }).expect(200);
    expect(second.body).toEqual(first.body);
  });

  it('keeps serving from the database when the cache fails', async () => {
    const broken = {
      kind: 'broken',
      get: jest.fn().mockRejectedValue(new Error('redis down')),
      set: jest.fn().mockRejectedValue(new Error('redis down')),
      close: async () => {},
    };
    const { app } = buildApp({ CACHE_TTL_SECONDS: '60' }, { cache: broken });
    await seed(['Resilient']);
    const res = await request(app).get('/api/v1/books').query({ q: 'res' }).expect(200);
    expect(res.body.items).toHaveLength(1);
    expect(broken.get).toHaveBeenCalled();
    expect(broken.set).toHaveBeenCalled();
  });
});
