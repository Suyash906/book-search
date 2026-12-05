import { useEffect, useState } from 'react';
import SearchForm from './components/SearchForm.jsx';
import BookResults from './components/BookResults.jsx';
import BookResultsSkeleton from './components/BookResultsSkeleton.jsx';
import Pagination from './components/Pagination.jsx';
import StatusIcon from './components/StatusIcon.jsx';
import { useBookSearch } from './hooks/useBookSearch.js';
import { useDebouncedValue } from './hooks/useDebouncedValue.js';
import { normalizeQuery, useSearchUrlState } from './hooks/useSearchUrlState.js';
import './App.css';

export const SEARCH_DEBOUNCE_MS = 300;

function statusText({ q, page, status, items }) {
  if (!q) return 'Start typing a book title to search.';
  if (status === 'loading') return 'Searching…';
  if (status === 'error') return '';
  if (status === 'success' && items.length === 0) {
    return page > 1 ? 'No more books found.' : 'No books found.';
  }
  if (status === 'success') {
    return `Showing ${items.length} ${items.length === 1 ? 'book' : 'books'} on page ${page}.`;
  }
  return '';
}

export default function App() {
  const { q, page, cursor, setQuery, goNext, goPrev } = useSearchUrlState();
  const [input, setInput] = useState(q);
  const debouncedInput = useDebouncedValue(input, SEARCH_DEBOUNCE_MS);

  // When q changes from outside the input (back/forward navigation), sync the input.
  const [syncedQ, setSyncedQ] = useState(q);
  if (q !== syncedQ) {
    setSyncedQ(q);
    if (normalizeQuery(input) !== q) setInput(q);
  }

  useEffect(() => {
    setQuery(debouncedInput);
  }, [debouncedInput, setQuery]);

  const { status, items, nextCursor, error, retry } = useBookSearch({ q, cursor });
  const loading = status === 'loading';

  useEffect(() => {
    document.title = q ? `“${q}” – Book Search` : 'Book Search';
  }, [q]);

  const isEmpty = status === 'success' && items.length === 0;
  // Hint and empty states render as a centred panel; otherwise a compact meta line.
  const statusClass = !q || isEmpty ? 'status panel' : 'status';

  return (
    <div className="app">
      <header className="app__header">
        <h1 className="app__title">Book Search</h1>
        <p className="app__tagline">Find books in the catalogue by title.</p>
      </header>

      <main className="app__main">
        <SearchForm value={input} onChange={setInput} />

        <section aria-labelledby="results-heading" className="results">
          <h2 id="results-heading" className="visually-hidden">
            Results
          </h2>

          <div role="status" aria-live="polite" aria-atomic="true" className={statusClass}>
            {loading && <span className="spinner" aria-hidden="true" />}
            {!q && <StatusIcon variant="hint" />}
            {isEmpty && q && <StatusIcon variant="empty" />}
            {statusText({ q, page, status, items })}
          </div>

          {status === 'error' && (
            <div role="alert" className="panel panel--error">
              <p>{error?.message || 'Something went wrong.'}</p>
              <button type="button" className="button button--danger" onClick={retry}>
                Retry
              </button>
            </div>
          )}

          {loading && items.length === 0 && <BookResultsSkeleton />}

          {q && items.length > 0 && <BookResults books={items} loading={loading} />}

          {q && (page > 1 || nextCursor) && (
            <Pagination
              page={page}
              hasPrev={page > 1}
              hasNext={Boolean(nextCursor)}
              disabled={loading}
              onPrev={goPrev}
              onNext={() => goNext(nextCursor)}
            />
          )}
        </section>
      </main>

      <footer className="app__footer">
        <p>Results update as you type.</p>
      </footer>
    </div>
  );
}
