'use strict';

const { z } = require('zod');
const { decodeCursor } = require('../lib/cursor');

const DEFAULT_LIMIT = 12;
const MIN_LIMIT = 1;
const MAX_LIMIT = 50;

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

const searchQuerySchema = z.object({
  q: z
    .string({ error: (iss) => (iss.input === undefined ? 'q is required' : 'q must be a single string') })
    .trim()
    .min(1, 'q must not be empty')
    .max(100, 'q must be at most 100 characters'),
  // Must be an integer; out-of-range values are clamped to [1, 50].
  limit: z
    .string({ error: 'limit must be a single integer' })
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v.trim() === '') return DEFAULT_LIMIT;
      if (!/^-?\d{1,9}$/.test(v.trim())) {
        ctx.addIssue({ code: 'custom', message: 'limit must be an integer' });
        return z.NEVER;
      }
      return clamp(Number.parseInt(v, 10), MIN_LIMIT, MAX_LIMIT);
    }),
  cursor: z
    .string({ error: 'cursor must be a single string' })
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v === '') return undefined;
      try {
        return { raw: v, decoded: decodeCursor(v) };
      } catch {
        ctx.addIssue({ code: 'custom', message: 'Invalid cursor' });
        return z.NEVER;
      }
    }),
});

const ISBN_RE = /^(?:\d{9}[\dX]|\d{13})$/;

const createBookSchema = z.object(
  {
    bookName: z
      .string({ error: (iss) => (iss.input === undefined ? 'bookName is required' : 'bookName must be a string') })
      .trim()
      .min(1, 'bookName must not be empty')
      .max(300, 'bookName must be at most 300 characters'),
    authorName: z
      .string({ error: (iss) => (iss.input === undefined ? 'authorName is required' : 'authorName must be a string') })
      .trim()
      .min(1, 'authorName must not be empty')
      .max(200, 'authorName must be at most 200 characters'),
    isbn: z
      .string({ error: 'isbn must be a string' })
      .max(20, 'isbn must be at most 20 characters')
      .transform((v) => v.replace(/[\s-]/g, '').toUpperCase())
      .refine((v) => ISBN_RE.test(v), 'isbn must be a valid ISBN-10 or ISBN-13')
      .optional(),
  },
  { error: 'Request body must be a JSON object' },
);

module.exports = { searchQuerySchema, createBookSchema, DEFAULT_LIMIT, MIN_LIMIT, MAX_LIMIT };
