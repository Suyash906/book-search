'use strict';

const { Types } = require('mongoose');
const { errors } = require('./errors');

const MAX_CURSOR_LENGTH = 512;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

/**
 * Opaque keyset cursor: base64url(JSON{ k: <bookNameLower>, id: <ObjectId hex> }).
 * It identifies the last item of the previous page; the next page starts
 * strictly after (k, id) in (bookNameLower asc, _id asc) order.
 */
function encodeCursor({ k, id }) {
  return Buffer.from(JSON.stringify({ k, id: String(id) }), 'utf8').toString('base64url');
}

function decodeCursor(cursor) {
  const invalid = () => errors.validation('Invalid cursor');
  if (typeof cursor !== 'string' || cursor.length === 0 || cursor.length > MAX_CURSOR_LENGTH) {
    throw invalid();
  }
  if (!BASE64URL_RE.test(cursor)) throw invalid();

  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw invalid();
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    typeof parsed.k !== 'string' ||
    typeof parsed.id !== 'string' ||
    !/^[a-f0-9]{24}$/i.test(parsed.id) ||
    !Types.ObjectId.isValid(parsed.id)
  ) {
    throw invalid();
  }
  return { k: parsed.k, id: new Types.ObjectId(parsed.id) };
}

module.exports = { encodeCursor, decodeCursor, MAX_CURSOR_LENGTH };
