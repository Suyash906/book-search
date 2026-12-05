'use strict';

const { Types } = require('mongoose');
const { encodeCursor, decodeCursor } = require('../../src/lib/cursor');

describe('cursor encode/decode', () => {
  it('round-trips key and id', () => {
    const id = new Types.ObjectId();
    const c = encodeCursor({ k: 'harry potter', id });
    expect(c).toMatch(/^[A-Za-z0-9_-]+$/);
    const d = decodeCursor(c);
    expect(d.k).toBe('harry potter');
    expect(d.id.equals(id)).toBe(true);
  });

  it('round-trips unicode keys', () => {
    const id = new Types.ObjectId();
    expect(decodeCursor(encodeCursor({ k: 'café ✓', id })).k).toBe('café ✓');
  });

  const bad = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  it.each([
    ['empty', ''],
    ['non-base64url chars', 'abc+/='],
    ['not json', Buffer.from('nope').toString('base64url')],
    ['json null', bad(null)],
    ['missing id', bad({ k: 'a' })],
    ['bad id', bad({ k: 'a', id: 'zzz' })],
    ['non-string key', bad({ k: 1, id: '0123456789abcdef01234567' })],
    ['too long', 'a'.repeat(600)],
    ['non-string', 42],
  ])('rejects %s', (_name, input) => {
    expect(() => decodeCursor(input)).toThrow(expect.objectContaining({ status: 400, code: 'VALIDATION_ERROR' }));
  });
});
