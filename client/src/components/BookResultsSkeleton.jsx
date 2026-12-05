import './BookResults.css';

/** Placeholder cards shown while the first page of results loads. Purely decorative. */
export default function BookResultsSkeleton({ count = 8 }) {
  return (
    <ul className="book-grid" aria-hidden="true" data-testid="results-skeleton">
      {Array.from({ length: count }, (_, i) => (
        <li className="book-grid__item" key={i}>
          <div className="book-card book-card--skeleton">
            <div className="book-card__cover skeleton" />
            <div className="book-card__body">
              <div className="skeleton skeleton--line" />
              <div className="skeleton skeleton--line skeleton--short" />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
