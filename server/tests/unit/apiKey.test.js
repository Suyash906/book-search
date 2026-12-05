'use strict';

describe('safeEqual (API key compare)', () => {
  const { safeEqual } = require('../../src/middleware/apiKey');
  it('matches only identical strings, including on length and prefix differences', () => {
    expect(safeEqual('secret-key', 'secret-key')).toBe(true);
    expect(safeEqual('secret-key', 'secret-kez')).toBe(false);
    expect(safeEqual('secret', 'secret-key')).toBe(false);
    expect(safeEqual('secret-key\u0000', 'secret-key')).toBe(false);
    expect(safeEqual('x', '')).toBe(false);
  });
});
