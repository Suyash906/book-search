'use strict';

/**
 * Escape every character that has special meaning in a JavaScript / PCRE
 * regular expression so user input is always matched literally.
 * This prevents regex injection and ReDoS via crafted patterns.
 */
function escapeRegex(input) {
  return String(input).replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
}

module.exports = { escapeRegex };
