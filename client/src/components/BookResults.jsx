import { coverHue, coverInitial } from '../utils/coverHue.js';
import './BookResults.css';

export default function BookResults({ books, loading }) {
  return (
    <ul className={`book-grid${loading ? ' is-loading' : ''}`} aria-busy={loading || undefined}>
      {books.map((book) => (
        <li className="book-grid__item" key={book.id}>
          <article
            className="book-card"
            style={{ '--cover-hue': coverHue(book.id ?? book.bookName) }}
          >
            <div className="book-card__cover" aria-hidden="true">
              {coverInitial(book.bookName)}
            </div>
            <div className="book-card__body">
              <h3 className="book-card__title">{book.bookName}</h3>
              <p className="book-card__author">{book.authorName}</p>
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}
