// Thin client for the book-search HTTP API (v1).
// Base URL comes from VITE_API_URL; empty means same origin ("/api/..."),
// which the Vite dev server and the nginx container both proxy to the server.

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

export const DEFAULT_LIMIT = 12;
export const MAX_QUERY_LENGTH = 100;

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'UNKNOWN' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function buildBooksUrl({ q, limit = DEFAULT_LIMIT, cursor } = {}) {
  const params = [`q=${encodeURIComponent(q)}`, `limit=${encodeURIComponent(limit)}`];
  if (cursor) params.push(`cursor=${encodeURIComponent(cursor)}`);
  return `${API_BASE}/api/v1/books?${params.join('&')}`;
}

async function readErrorBody(res) {
  try {
    const body = await res.json();
    return body && typeof body === 'object' ? body.error : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Search books by title prefix.
 * Resolves to { items: [{ id, bookName, authorName }], nextCursor: string | null }.
 * Rejects with ApiError on HTTP/network errors, or with the native AbortError when aborted.
 */
export async function searchBooks({ q, limit = DEFAULT_LIMIT, cursor, signal } = {}) {
  let res;
  try {
    res = await fetch(buildBooksUrl({ q, limit, cursor }), {
      signal,
      headers: { Accept: 'application/json' },
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError('Could not reach the server. Check your connection and try again.', {
      code: 'NETWORK_ERROR',
    });
  }

  if (!res.ok) {
    const error = await readErrorBody(res);
    throw new ApiError(error?.message || `Request failed (HTTP ${res.status}).`, {
      status: res.status,
      code: error?.code || 'HTTP_ERROR',
    });
  }

  let data;
  try {
    data = await res.json();
  } catch {
    throw new ApiError('The server returned an invalid response.', {
      status: res.status,
      code: 'BAD_RESPONSE',
    });
  }
  if (!data || !Array.isArray(data.items)) {
    throw new ApiError('The server returned an unexpected response.', {
      status: res.status,
      code: 'BAD_RESPONSE',
    });
  }
  return { items: data.items, nextCursor: data.nextCursor ?? null };
}
