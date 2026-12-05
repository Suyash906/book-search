'use strict';

/**
 * Book search service.
 *
 * All search logic lives behind this module's `searchBooks` function so the
 * implementation can later be swapped for MongoDB Atlas Search ($search with
 * an autocomplete/edgeGram index) without touching routes or controllers, as
 * long as the { items, nextCursor } contract is preserved.
 *
 * Current implementation: anchored, regex-escaped, case-sensitive prefix
 * regex on the pre-normalized `bookNameLower` field. Because the pattern is
 * anchored (^) and the field is already lowercased, MongoDB turns it into a
 * tight index range scan on { bookNameLower: 1, _id: 1 }. Pagination is
 * keyset-based on (bookNameLower, _id); no total count is computed.
 */

const { Book } = require('../models/book');
const { escapeRegex } = require('../lib/escapeRegex');
const { normalizeName } = require('../lib/normalize');
const { encodeCursor } = require('../lib/cursor');
const { toBookDto } = require('./bookDto');

const CACHE_KEY_VERSION = 'v1';

function cacheKey({ q, limit, cursorRaw }) {
  return `books:${CACHE_KEY_VERSION}:${JSON.stringify([normalizeName(q), limit, cursorRaw || ''])}`;
}

function createBookSearchService({ model = Book, cache, logger } = {}) {
  async function queryDb({ q, limit, cursor }) {
    const prefix = normalizeName(q);
    const conditions = [{ bookNameLower: { $regex: `^${escapeRegex(prefix)}` } }];
    if (cursor) {
      conditions.push({
        $or: [{ bookNameLower: { $gt: cursor.k } }, { bookNameLower: cursor.k, _id: { $gt: cursor.id } }],
      });
    }
    const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

    const docs = await model
      .find(filter, { bookName: 1, authorName: 1, bookNameLower: 1 })
      .sort({ bookNameLower: 1, _id: 1 })
      .limit(limit + 1)
      .lean()
      .exec();

    const hasMore = docs.length > limit;
    const page = hasMore ? docs.slice(0, limit) : docs;
    const last = page[page.length - 1];
    return {
      items: page.map((d) => toBookDto(d)),
      nextCursor: hasMore && last ? encodeCursor({ k: last.bookNameLower, id: last._id }) : null,
    };
  }

  /**
   * @param {{ q: string, limit: number, cursor?: {k: string, id: any}, cursorRaw?: string }} params
   * @returns {Promise<{ items: Array<{id: string, bookName: string, authorName: string}>, nextCursor: string|null }>}
   */
  async function searchBooks(params) {
    const key = cacheKey(params);
    if (cache) {
      const hit = await cache.get(key);
      if (hit) {
        logger?.debug({ key }, 'search cache hit');
        return hit;
      }
    }
    const result = await queryDb(params);
    if (cache) await cache.set(key, result);
    return result;
  }

  return { searchBooks, cacheKey };
}

module.exports = { createBookSearchService, cacheKey };
