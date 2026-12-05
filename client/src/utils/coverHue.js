/** Deterministic hue (0–359) for a book's decorative cover, derived from its id/name. */
export function coverHue(key) {
  // FNV-1a, then a murmur3-style finaliser so similar ids ("id1", "id2") spread across the wheel.
  let h = 0x811c9dc5;
  for (const ch of String(key ?? '')) {
    h = Math.imul(h ^ ch.codePointAt(0), 0x01000193);
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) % 360;
}

/** First visible letter/number of a title, for the cover monogram. */
export function coverInitial(title) {
  const match = String(title ?? '').match(/[\p{L}\p{N}]/u);
  return match ? match[0].toLocaleUpperCase() : '?';
}
