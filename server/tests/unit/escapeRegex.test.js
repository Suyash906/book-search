'use strict';

const { escapeRegex } = require('../../src/lib/escapeRegex');

describe('escapeRegex', () => {
  it.each(['(', '.*', 'a+b', '[x]', '^$', 'a|b', '\\', '{2}', '?', 'C++ (2nd ed.)', '(a+)+$'])(
    'matches %p literally',
    (input) => {
      const re = new RegExp(`^${escapeRegex(input)}$`);
      expect(re.test(input)).toBe(true);
    },
  );

  it('does not let metacharacters act as wildcards', () => {
    const re = new RegExp(`^${escapeRegex('.*')}`);
    expect(re.test('anything')).toBe(false);
    expect(re.test('.*abc')).toBe(true);
  });

  it('leaves plain text unchanged', () => {
    expect(escapeRegex('harry potter 3')).toBe('harry potter 3');
  });
});
