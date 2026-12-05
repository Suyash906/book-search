import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_LIMIT, searchBooks } from '../api/books.js';

/**
 * Fetches one page of results for (q, cursor). Every change of inputs aborts
 * the in-flight request, and results of aborted requests are discarded, so a
 * slow stale response can never overwrite a newer one.
 *
 * status: 'idle' (no query) | 'loading' | 'success' | 'error'
 * While loading, the previous page's items are still returned so the UI can
 * keep them visible (dimmed) instead of flashing an empty list.
 */
export function useBookSearch({ q, cursor, limit = DEFAULT_LIMIT }) {
  const [attempt, setAttempt] = useState(0);
  // Outcome of the most recently completed request, tagged with its key.
  const [result, setResult] = useState(null);
  const requestKey = JSON.stringify([q, cursor ?? null, limit, attempt]);

  useEffect(() => {
    if (!q) return undefined;
    const controller = new AbortController();
    searchBooks({ q, cursor, limit, signal: controller.signal }).then(
      (data) => {
        if (controller.signal.aborted) return;
        setResult({ key: requestKey, status: 'success', items: data.items, nextCursor: data.nextCursor, error: null });
      },
      (error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return;
        setResult({ key: requestKey, status: 'error', items: [], nextCursor: null, error });
      },
    );
    return () => controller.abort();
  }, [q, cursor, limit, requestKey]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  if (!q) return { status: 'idle', items: [], nextCursor: null, error: null, retry };
  if (!result || result.key !== requestKey) {
    return { status: 'loading', items: result?.items ?? [], nextCursor: result?.nextCursor ?? null, error: null, retry };
  }
  return { status: result.status, items: result.items, nextCursor: result.nextCursor, error: result.error, retry };
}
