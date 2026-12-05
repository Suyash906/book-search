'use strict';

const { Book } = require('../models/book');
const { errors } = require('../lib/errors');
const { toBookDto } = require('./bookDto');

function isDuplicateKeyError(err) {
  return err && (err.code === 11000 || err.code === 11001);
}

function createBookWriteService({ model = Book } = {}) {
  async function createBook({ bookName, authorName, isbn }) {
    const data = { bookName, authorName };
    if (isbn) data.isbn = isbn;
    try {
      const doc = await model.create(data);
      return toBookDto(doc, { includeIsbn: true });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw errors.conflict('A book with this ISBN already exists');
      }
      throw err;
    }
  }

  return { createBook };
}

module.exports = { createBookWriteService, isDuplicateKeyError };
