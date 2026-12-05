'use strict';

/**
 * Canonical form used for case-insensitive prefix search. The same function
 * must be used when writing `bookNameLower` and when normalizing the query,
 * otherwise index lookups will miss.
 */
function normalizeName(value) {
  return String(value).normalize('NFKC').trim().toLowerCase();
}

module.exports = { normalizeName };
