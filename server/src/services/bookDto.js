'use strict';

/** Map a stored book (lean object or document) to the public API shape. */
function toBookDto(doc, { includeIsbn = false } = {}) {
  const dto = {
    id: String(doc._id),
    bookName: doc.bookName,
    authorName: doc.authorName,
  };
  if (includeIsbn && doc.isbn) dto.isbn = doc.isbn;
  return dto;
}

module.exports = { toBookDto };
