'use strict';

const mongoose = require('mongoose');
const { normalizeName } = require('../lib/normalize');

const bookSchema = new mongoose.Schema(
  {
    bookName: { type: String, required: true, trim: true, maxlength: 300 },
    // Normalized (NFKC + trim + lowercase) copy of bookName. Backs the
    // case-insensitive, index-friendly anchored prefix search.
    bookNameLower: { type: String, required: true },
    authorName: { type: String, required: true, trim: true, maxlength: 200 },
    isbn: { type: String, trim: true, maxlength: 20 },
  },
  { timestamps: true, versionKey: false },
);

// Keyset pagination + prefix search: equality/range on bookNameLower, tiebreak on _id.
bookSchema.index({ bookNameLower: 1, _id: 1 });
// Optional, but unique when present.
bookSchema.index({ isbn: 1 }, { unique: true, sparse: true });

/** Return a shallow copy of a plain book object with bookNameLower populated. */
function withLowercase(doc) {
  if (doc && typeof doc.bookName === 'string') {
    return { ...doc, bookNameLower: normalizeName(doc.bookName) };
  }
  return doc;
}

bookSchema.pre('validate', function setLowercase(next) {
  if (typeof this.bookName === 'string' && (this.isModified('bookName') || !this.bookNameLower)) {
    this.bookNameLower = normalizeName(this.bookName);
  }
  next();
});

// insertMany (including { lean: true }, which skips document middleware).
bookSchema.pre('insertMany', function setLowercaseMany(next, docs) {
  if (Array.isArray(docs)) {
    for (let i = 0; i < docs.length; i += 1) {
      const d = docs[i];
      if (d && typeof d.bookName === 'string') d.bookNameLower = normalizeName(d.bookName);
    }
  }
  next();
});

// Query-based updates that change bookName must keep bookNameLower in sync.
function syncLowercaseOnUpdate(next) {
  const update = this.getUpdate();
  if (update && !Array.isArray(update)) {
    const name = update.$set?.bookName ?? update.bookName;
    if (typeof name === 'string') {
      update.$set = { ...(update.$set || {}), bookNameLower: normalizeName(name) };
      this.setUpdate(update);
    }
  }
  next();
}
bookSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate'], syncLowercaseOnUpdate);

bookSchema.statics.withLowercase = withLowercase;

const Book = mongoose.models.Book || mongoose.model('Book', bookSchema);

module.exports = { Book, bookSchema, withLowercase };
