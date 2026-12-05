'use strict';

const request = require('supertest');
const { startDb, buildApp, Book, TEST_API_KEY } = require('../helpers/testApp');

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

describe('POST /api/v1/books', () => {
  const { app } = buildApp();
  const post = (body, key = TEST_API_KEY) => {
    const req = request(app).post('/api/v1/books');
    if (key !== null) req.set('x-api-key', key);
    return req.send(body);
  };

  it('returns 401 when the API key is missing', async () => {
    const res = await post({ bookName: 'A', authorName: 'B' }, null).expect(401);
    expect(res.body).toEqual({ error: { code: 'UNAUTHORIZED', message: expect.any(String) } });
  });

  it('returns 401 when the API key is wrong (including different length)', async () => {
    await post({ bookName: 'A', authorName: 'B' }, 'wrong').expect(401);
    await post({ bookName: 'A', authorName: 'B' }, `${TEST_API_KEY}x`).expect(401);
    expect(await Book.countDocuments()).toBe(0);
  });

  it('creates a book with 201 and the contract shape', async () => {
    const res = await post({ bookName: '  Dune ', authorName: 'Frank Herbert' }).expect(201);
    expect(res.body).toEqual({ id: expect.stringMatching(/^[a-f0-9]{24}$/), bookName: 'Dune', authorName: 'Frank Herbert' });
    expect(res.headers.location).toBeUndefined();
    const stored = await Book.findById(res.body.id).lean();
    expect(stored.bookNameLower).toBe('dune');
    expect(stored.createdAt).toBeInstanceOf(Date);
    expect(stored.updatedAt).toBeInstanceOf(Date);
  });

  it('allows duplicate book names', async () => {
    await post({ bookName: 'Same', authorName: 'One' }).expect(201);
    await post({ bookName: 'Same', authorName: 'Two' }).expect(201);
    expect(await Book.countDocuments({ bookName: 'Same' })).toBe(2);
  });

  it('accepts an optional isbn and returns 409 on duplicates', async () => {
    const res = await post({ bookName: 'A', authorName: 'B', isbn: '978-0-441-17271-9' }).expect(201);
    expect(res.body.isbn).toBe('9780441172719');
    const dup = await post({ bookName: 'C', authorName: 'D', isbn: '9780441172719' }).expect(409);
    expect(dup.body).toEqual({ error: { code: 'CONFLICT', message: expect.any(String) } });
    // Books without isbn do not collide with each other (sparse index).
    await post({ bookName: 'E', authorName: 'F' }).expect(201);
    await post({ bookName: 'G', authorName: 'H' }).expect(201);
  });

  it.each([
    ['missing bookName', { authorName: 'B' }],
    ['empty bookName', { bookName: '   ', authorName: 'B' }],
    ['missing authorName', { bookName: 'A' }],
    ['non-string bookName', { bookName: 123, authorName: 'B' }],
    ['too long bookName', { bookName: 'x'.repeat(301), authorName: 'B' }],
    ['too long authorName', { bookName: 'A', authorName: 'x'.repeat(201) }],
    ['invalid isbn', { bookName: 'A', authorName: 'B', isbn: 'abc' }],
    ['operator injection', { bookName: { $gt: '' }, authorName: 'B' }],
    ['array body', [{ bookName: 'A', authorName: 'B' }]],
  ])('rejects %s with 400', async (_name, body) => {
    const res = await post(body).expect(400);
    expect(res.body).toEqual({ error: { code: 'VALIDATION_ERROR', message: expect.any(String) } });
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await request(app)
      .post('/api/v1/books')
      .set('x-api-key', TEST_API_KEY)
      .set('Content-Type', 'application/json')
      .send('{"bookName":')
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects bodies larger than 10kb with 413', async () => {
    const res = await post({ bookName: 'A', authorName: 'B', pad: 'x'.repeat(11 * 1024) }).expect(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('returns 503 WRITES_DISABLED when API_KEY is not configured', async () => {
    const { app: noKeyApp } = buildApp({ API_KEY: '' });
    const res = await request(noKeyApp)
      .post('/api/v1/books')
      .set('x-api-key', 'anything')
      .send({ bookName: 'A', authorName: 'B' })
      .expect(503);
    expect(res.body).toEqual({ error: { code: 'WRITES_DISABLED', message: expect.any(String) } });
  });
});

describe('Book model lowercase maintenance', () => {
  it('sets bookNameLower on insertMany (hydrated and lean)', async () => {
    await Book.insertMany([{ bookName: 'ÉCOLE Book', authorName: 'A' }]);
    await Book.insertMany([{ bookName: 'Lean ONE', authorName: 'A' }], { lean: true });
    const docs = await Book.find({}, { bookNameLower: 1 }).sort({ bookNameLower: 1 }).lean();
    expect(docs.map((d) => d.bookNameLower)).toEqual(['lean one', 'école book']);
  });

  it('keeps bookNameLower in sync on updates', async () => {
    const doc = await Book.create({ bookName: 'Old', authorName: 'A' });
    await Book.updateOne({ _id: doc._id }, { $set: { bookName: 'NEW Name' } });
    expect((await Book.findById(doc._id).lean()).bookNameLower).toBe('new name');
    doc.bookName = 'Saved AGAIN';
    await doc.save();
    expect((await Book.findById(doc._id).lean()).bookNameLower).toBe('saved again');
  });
});
