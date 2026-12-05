'use strict';

const { asyncHandler } = require('../lib/asyncHandler');

function createBooksController({ searchService, writeService, cacheTtlSeconds }) {
  const search = asyncHandler(async (req, res) => {
    const { q, limit, cursor } = req.validated.query;
    const result = await searchService.searchBooks({
      q,
      limit,
      cursor: cursor?.decoded,
      cursorRaw: cursor?.raw,
    });
    res.set('Cache-Control', `public, max-age=${cacheTtlSeconds}`);
    res.status(200).json(result);
  });

  const create = asyncHandler(async (req, res) => {
    const created = await writeService.createBook(req.validated.body);
    res.set('Cache-Control', 'no-store');
    res.status(201).json(created);
  });

  return { search, create };
}

module.exports = { createBooksController };
