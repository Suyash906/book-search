import { describe, expect, it } from 'vitest';
import { coverHue, coverInitial } from './coverHue.js';

describe('coverHue', () => {
  it('is deterministic and within 0–359', () => {
    for (const key of ['', '1', 'abc', '64f0c0ffee', 'Ünïcødé 📚']) {
      const hue = coverHue(key);
      expect(hue).toBe(coverHue(key));
      expect(Number.isInteger(hue)).toBe(true);
      expect(hue).toBeGreaterThanOrEqual(0);
      expect(hue).toBeLessThan(360);
    }
    expect(coverHue('a')).not.toBe(coverHue('b'));
  });

  it('picks the first letter or digit of a title as the monogram', () => {
    expect(coverInitial('dune')).toBe('D');
    expect(coverInitial('  "1984"')).toBe('1');
    expect(coverInitial('...')).toBe('?');
    expect(coverInitial(undefined)).toBe('?');
  });
});
