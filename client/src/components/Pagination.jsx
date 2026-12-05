import './Pagination.css';

export default function Pagination({ page, hasPrev, hasNext, onPrev, onNext, disabled }) {
  return (
    <nav aria-label="Search results pages" className="pagination">
      <button
        type="button"
        className="button button--primary"
        onClick={onPrev}
        disabled={disabled || !hasPrev}
      >
        Previous
      </button>
      <span className="pagination__page">Page {page}</span>
      <button
        type="button"
        className="button button--primary"
        onClick={onNext}
        disabled={disabled || !hasNext}
      >
        Next
      </button>
    </nav>
  );
}
