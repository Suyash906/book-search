'use strict';

/**
 * Seed the books collection with synthetic data using batched insertMany.
 *
 *   npm run seed                      # 100000 books
 *   npm run seed -- --count=5000      # custom count
 *   npm run seed -- --count=5000 --drop --batch-size=2000
 *   SEED_COUNT=5000 npm run seed
 *
 * Requires MONGO_URI (from the environment or server/.env).
 */

require('dotenv').config({ quiet: true });

const mongoose = require('mongoose');
const { Book, withLowercase } = require('../src/models/book');

const ADJECTIVES = [
  'Silent', 'Hidden', 'Golden', 'Broken', 'Endless', 'Forgotten', 'Crimson', 'Distant', 'Hollow', 'Midnight',
  'Wandering', 'Burning', 'Frozen', 'Secret', 'Last', 'Little', 'Ancient', 'Electric', 'Quiet', 'Wild',
];
const NOUNS = [
  'River', 'Kingdom', 'Garden', 'Empire', 'Shadow', 'Ocean', 'Mountain', 'Library', 'Harbor', 'Forest',
  'City', 'Machine', 'Promise', 'Storm', 'Island', 'Mirror', 'Lantern', 'Orchard', 'Voyage', 'Winter',
];
const FIRST = ['Ada', 'Ben', 'Chloe', 'Dev', 'Elena', 'Farid', 'Grace', 'Hiro', 'Isla', 'Jonah', 'Kira', 'Liam'];
const LAST = ['Austen', 'Baldwin', 'Chen', 'Dumas', 'Eliot', 'Fuentes', 'Gupta', 'Hughes', 'Ishiguro', 'Joyce'];

function parseArgs(argv) {
  const out = {};
  for (const arg of argv) {
    const m = /^--([a-z-]+)(?:=(.*))?$/.exec(arg);
    if (m) out[m[1]] = m[2] === undefined ? true : m[2];
    else if (/^\d+$/.test(arg)) out.count = arg;
  }
  return out;
}

function toPositiveInt(value, name) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`${name} must be a positive integer (got "${value}")`);
  return n;
}

const pick = (arr, i) => arr[i % arr.length];

function makeBook(i) {
  // Unique title per index: adjective x noun x volume number.
  const volume = Math.floor(i / (ADJECTIVES.length * NOUNS.length)) + 1;
  const title = `${pick(ADJECTIVES, i)} ${pick(NOUNS, Math.floor(i / ADJECTIVES.length))} ${volume}`;
  const author = `${pick(FIRST, i)} ${pick(LAST, Math.floor(i / FIRST.length))}`;
  return withLowercase({ bookName: title, authorName: author, createdAt: new Date(), updatedAt: new Date() });
}

async function seed({ count, batchSize, drop, log = console.log }) {
  if (drop) {
    await Book.deleteMany({});
    log('cleared books collection');
  }
  let inserted = 0;
  for (let start = 0; start < count; start += batchSize) {
    const size = Math.min(batchSize, count - start);
    const docs = Array.from({ length: size }, (_, j) => makeBook(start + j));
    // lean: skip per-document hydration/validation for speed; bookNameLower is set explicitly above.
    await Book.insertMany(docs, { ordered: false, lean: true });
    inserted += size;
    log(`inserted ${inserted}/${count}`);
  }
  return inserted;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI is required');
  const count = toPositiveInt(args.count ?? process.env.SEED_COUNT ?? 100000, 'count');
  const batchSize = toPositiveInt(args['batch-size'] ?? process.env.SEED_BATCH_SIZE ?? 1000, 'batch-size');

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    await Book.createIndexes(); // ensure indexes exist
    const started = Date.now();
    const n = await seed({ count, batchSize, drop: Boolean(args.drop) });
    console.log(`done: ${n} books in ${((Date.now() - started) / 1000).toFixed(1)}s`);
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

module.exports = { seed, makeBook, parseArgs };
