import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_QUERY_LENGTH } from '../api/books.js';

// Search state lives in the URL (?q=&page=&cursor=) so refresh, sharing and
// back/forward work. `cursors` is a stack: cursors[i] is the cursor that loads
// page i + 1 (page 1 has no cursor, i.e. null). The full stack is kept in
// history.state so Prev works after a refresh or back/forward; for a shared
// link only the current page's cursor is known and intermediate entries are
// `undefined` (Prev to an unknown page falls back to page 1).

const STATE_KEY = 'bookSearch';

export function normalizeQuery(value) {
  return String(value ?? '').trim().slice(0, MAX_QUERY_LENGTH);
}

function readFromLocation() {
  const params = new URLSearchParams(window.location.search);
  const q = normalizeQuery(params.get('q'));
  const page = Number.parseInt(params.get('page') ?? '', 10);
  const cursor = params.get('cursor');

  if (!q || !(page > 1) || !cursor) return { q, cursors: [null] };

  const saved = window.history.state?.[STATE_KEY];
  if (
    saved &&
    saved.q === q &&
    Array.isArray(saved.cursors) &&
    saved.cursors.length === page &&
    saved.cursors[page - 1] === cursor
  ) {
    return { q, cursors: saved.cursors.map((c, i) => (i === 0 ? null : c ?? undefined)) };
  }
  const cursors = new Array(page).fill(undefined);
  cursors[0] = null;
  cursors[page - 1] = cursor;
  return { q, cursors };
}

function writeToHistory(state, mode) {
  const params = new URLSearchParams(window.location.search);
  const page = state.cursors.length;
  const cursor = state.cursors[page - 1];
  if (state.q) params.set('q', state.q);
  else params.delete('q');
  if (page > 1 && cursor) {
    params.set('page', String(page));
    params.set('cursor', cursor);
  } else {
    params.delete('page');
    params.delete('cursor');
  }
  const search = params.toString();
  const url = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
  // JSON-safe copy (undefined -> null is fine: entries > 0 that are null are treated as unknown).
  const historyState = { ...(window.history.state ?? {}), [STATE_KEY]: { q: state.q, cursors: state.cursors.map((c) => c ?? null) } };
  if (mode === 'push') window.history.pushState(historyState, '', url);
  else window.history.replaceState(historyState, '', url);
}

export function useSearchUrlState() {
  const [state, setState] = useState(readFromLocation);
  // How the next state change should be written to history: 'push' | 'replace' | null (came from history).
  const historyMode = useRef('replace');

  useEffect(() => {
    if (historyMode.current) writeToHistory(state, historyMode.current);
    historyMode.current = null;
  }, [state]);

  useEffect(() => {
    const onPopState = () => {
      historyMode.current = null;
      setState(readFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const setQuery = useCallback((value) => {
    const q = normalizeQuery(value);
    setState((prev) => {
      if (prev.q === q) return prev;
      historyMode.current = 'replace';
      return { q, cursors: [null] };
    });
  }, []);

  const goNext = useCallback((nextCursor) => {
    if (!nextCursor) return;
    historyMode.current = 'push';
    setState((prev) => ({ ...prev, cursors: [...prev.cursors, nextCursor] }));
  }, []);

  const goPrev = useCallback(() => {
    historyMode.current = 'push';
    setState((prev) => {
      if (prev.cursors.length <= 1) return prev;
      const cursors = prev.cursors.slice(0, -1);
      // Intermediate cursor unknown (opened from a shared link): restart at page 1.
      if (cursors.length > 1 && !cursors[cursors.length - 1]) return { ...prev, cursors: [null] };
      return { ...prev, cursors };
    });
  }, []);

  const page = state.cursors.length;
  return { q: state.q, page, cursor: state.cursors[page - 1] ?? null, setQuery, goNext, goPrev };
}
