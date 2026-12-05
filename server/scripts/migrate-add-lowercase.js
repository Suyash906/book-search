'use strict';

/**
 * Idempotent, batched backfill of `bookNameLower` for existing books, followed
 * by an index sync (creates { bookNameLower: 1, _id: 1 } and the sparse unique
 * isbn index, and drops indexes no longer in the schema such as the legacy
 * unique `bookName_1`).
 *
 *   npm run migrate
 *   npm run migrate -- --batch-size=500 --no-sync-indexes
 *
 * Safe to re-run: only documents missing bookNameLower are touched.
 * Requires MONGO_URI (from the environment or server/.env).
 */

require('dotenv').config({ quiet: true });

const mongoose = require('mongoose');
const { Book } = require('../src/models/book');
const { normalizeName } = require('../src/lib/normalize');

async function backfillLowercase({ model = Book, batchSize = 1000, log = console.log } = {}) {
  const missing = { $or: [{ bookNameLower: { $exists: false } }, { bookNameLower: null }] };
  let lastId = null;
  let updated = 0;
  for (;;) {
    const filter = lastId ? { $and: [missing, { _id: { $gt: lastId } }] } : missing;
    const batch = await model
      .find(filter, { _id: 1, bookName: 1 })
      .sort({ _id: 1 })
      .limit(batchSize)
      .lean()
      .read('primary');
    if (batch.length === 0) break;

    const ops = batch
      .filter((d) => typeof d.bookName === 'string')
      .map((d) => ({
        updateOne: {
          filter: { _id: d._id, $or: [{ bookNameLower: { $exists: false } }, { bookNameLower: null }] },
          update: { $set: { bookNameLower: normalizeName(d.bookName) } },
        },
      }));
    if (ops.length) {
      const res = await model.collection.bulkWrite(ops, { ordered: false });
      updated += res.modifiedCount;
    }
    lastId = batch[batch.length - 1]._id;
    log(`backfilled ${updated} so far`);
  }
  return updated;
}

async function main() {
  const args = process.argv.slice(2);
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI is required');
  const batchArg = args.find((a) => a.startsWith('--batch-size='));
  const batchSize = Number(batchArg ? batchArg.split('=')[1] : process.env.MIGRATE_BATCH_SIZE || 1000);
  if (!Number.isInteger(batchSize) || batchSize <= 0) throw new Error('batch-size must be a positive integer');

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, autoIndex: false });
  try {
    const n = await backfillLowercase({ batchSize });
    console.log(`backfill complete: ${n} documents updated`);
    if (!args.includes('--no-sync-indexes')) {
      const dropped = await Book.syncIndexes();
      console.log(`indexes synced${dropped.length ? `; dropped: ${dropped.join(', ')}` : ''}`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { backfillLowercase };
