import { useRef } from 'react';
import { MAX_QUERY_LENGTH } from '../api/books.js';
import './SearchForm.css';

export default function SearchForm({ value, onChange }) {
  const inputRef = useRef(null);

  const clear = () => {
    onChange('');
    inputRef.current?.focus();
  };

  return (
    <form role="search" className="search" onSubmit={(e) => e.preventDefault()}>
      <label htmlFor="book-query" className="search__label">
        Search books by title
      </label>
      <div className="search__row">
        <input
          ref={inputRef}
          id="book-query"
          type="search"
          name="q"
          className="search__input"
          placeholder="e.g. Harry Potter"
          autoComplete="off"
          maxLength={MAX_QUERY_LENGTH}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {value && (
          <button
            type="button"
            className="button button--ghost search__clear"
            aria-label="Clear search"
            onClick={clear}
          >
            Clear
          </button>
        )}
      </div>
    </form>
  );
}
