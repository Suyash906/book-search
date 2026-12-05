import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.jsx';

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function deferred() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const book = (id, bookName, authorName = 'Some Author') => ({ id, bookName, authorName });

function requestedUrl(call) {
  return new URL(call[0], 'http://localhost');
}

let fetchMock;

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('renders a labelled search input and the initial hint', () => {
    render(<App />);
    const input = screen.getByRole('searchbox', { name: /search books by title/i });
    expect(input).toHaveAttribute('type', 'search');
    expect(screen.getByRole('heading', { level: 1, name: /book search/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/start typing/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('debounces input and sends a single request with an encoded query', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ items: [], nextCursor: null }));
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByRole('searchbox'), 'harry & co');
    expect(fetchMock).not.toHaveBeenCalled();

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/books?q=harry%20%26%20co&limit=12');
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(window.location.search).toBe('?q=harry+%26+co');
  });

  it('does not search for whitespace-only input', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole('searchbox'), '   ');
    await new Promise((r) => setTimeout(r, 400));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent(/start typing/i);
  });

  it('displays results', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ items: [book('1', 'Dune', 'Frank Herbert'), book('2', 'Dune Messiah')], nextCursor: null }),
    );
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole('searchbox'), 'dune');

    expect(await screen.findByRole('heading', { name: 'Dune' })).toBeInTheDocument();
    expect(screen.getByText('Frank Herbert')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 2 books on page 1.');
    // Single page: no pagination controls.
    expect(screen.queryByRole('button', { name: /next/i })).not.toBeInTheDocument();
  });

  it('shows an explicit empty state', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ items: [], nextCursor: null }));
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole('searchbox'), 'zzz');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('No books found.'));
    const status = screen.getByRole('status');
    // A static "no results" icon, never a spinner.
    expect(status.querySelector('.spinner')).toBeNull();
    expect(status.querySelector('svg[data-variant="empty"]')).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows the API error message and retries', async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ error: { code: 'RATE_LIMITED', message: 'Too many requests, slow down.' } }, 429),
      )
      .mockResolvedValueOnce(jsonResponse({ items: [book('1', 'Emma')], nextCursor: null }));
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole('searchbox'), 'emma');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Too many requests, slow down.');

    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByRole('heading', { name: 'Emma' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows a generic message on network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole('searchbox'), 'x');
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not reach the server/i);
  });

  it('paginates with cursors: next passes the cursor, previous goes back without it', async () => {
    fetchMock.mockImplementation(async (url) => {
      const cursor = new URL(url, 'http://localhost').searchParams.get('cursor');
      return cursor === 'c2'
        ? jsonResponse({ items: [book('3', 'Page Two Book')], nextCursor: null })
        : jsonResponse({ items: [book('1', 'Page One Book')], nextCursor: 'c2' });
    });
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole('searchbox'), 'book');

    await screen.findByRole('heading', { name: 'Page One Book' });
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByRole('heading', { name: 'Page Two Book' });
    const nextCall = requestedUrl(fetchMock.mock.calls.at(-1));
    expect(nextCall.searchParams.get('cursor')).toBe('c2');
    expect(nextCall.searchParams.get('q')).toBe('book');
    expect(screen.getByText('Page 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    expect(new URLSearchParams(window.location.search).get('page')).toBe('2');

    await user.click(screen.getByRole('button', { name: 'Previous' }));
    await screen.findByRole('heading', { name: 'Page One Book' });
    expect(requestedUrl(fetchMock.mock.calls.at(-1)).searchParams.has('cursor')).toBe(false);
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(new URLSearchParams(window.location.search).get('page')).toBeNull();
  });

  it('aborts stale requests so an older response never overwrites a newer one', async () => {
    const first = deferred();
    const second = deferred();
    fetchMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const user = userEvent.setup();
    render(<App />);
    const input = screen.getByRole('searchbox');

    await user.type(input, 'a');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await user.type(input, 'b');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    expect(requestedUrl(fetchMock.mock.calls[1]).searchParams.get('q')).toBe('ab');
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);

    second.resolve(jsonResponse({ items: [book('2', 'Newer Result')], nextCursor: null }));
    await screen.findByRole('heading', { name: 'Newer Result' });
    first.resolve(jsonResponse({ items: [book('1', 'Stale Result')], nextCursor: null }));
    await new Promise((r) => setTimeout(r, 50));

    expect(screen.getByRole('heading', { name: 'Newer Result' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Stale Result' })).not.toBeInTheDocument();
  });

  it('initialises the query from the URL', async () => {
    window.history.replaceState(null, '', '/?q=dune');
    fetchMock.mockResolvedValue(jsonResponse({ items: [book('1', 'Dune')], nextCursor: null }));
    render(<App />);
    expect(screen.getByRole('searchbox')).toHaveValue('dune');
    expect(await screen.findByRole('heading', { name: 'Dune' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(document.title).toMatch(/dune/);
  });

  it('restores a later page from a shared URL and can go back to page 1', async () => {
    window.history.replaceState(null, '', '/?q=book&page=2&cursor=c2');
    fetchMock.mockImplementation(async (url) => {
      const cursor = new URL(url, 'http://localhost').searchParams.get('cursor');
      return cursor === 'c2'
        ? jsonResponse({ items: [book('3', 'Page Two Book')], nextCursor: null })
        : jsonResponse({ items: [book('1', 'Page One Book')], nextCursor: 'c2' });
    });
    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole('heading', { name: 'Page Two Book' });
    expect(requestedUrl(fetchMock.mock.calls[0]).searchParams.get('cursor')).toBe('c2');
    expect(screen.getByText('Page 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Previous' }));
    await screen.findByRole('heading', { name: 'Page One Book' });
    expect(window.location.search).toBe('?q=book');
  });

  it('shows aria-hidden skeleton cards while the first page loads', async () => {
    const pending = deferred();
    fetchMock.mockReturnValueOnce(pending.promise);
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole('searchbox'), 'dune');

    const skeleton = await screen.findByTestId('results-skeleton');
    expect(skeleton).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.getByRole('status')).toHaveTextContent('Searching…');

    pending.resolve(jsonResponse({ items: [book('1', 'Dune')], nextCursor: null }));
    await screen.findByRole('heading', { name: 'Dune' });
    expect(screen.queryByTestId('results-skeleton')).not.toBeInTheDocument();
  });

  it('gives each book a deterministic decorative cover', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ items: [book('1', 'Dune')], nextCursor: null }));
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole('searchbox'), 'dune');

    const card = (await screen.findByRole('heading', { name: 'Dune' })).closest('article');
    expect(card.style.getPropertyValue('--cover-hue')).toMatch(/^\d+$/);
    expect(card.querySelector('[aria-hidden="true"]')).toHaveTextContent('D');
  });

  it('clears the search with the Clear button', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ items: [book('1', 'Dune')], nextCursor: null }));
    const user = userEvent.setup();
    render(<App />);
    const input = screen.getByRole('searchbox');
    expect(screen.queryByRole('button', { name: /clear search/i })).not.toBeInTheDocument();

    await user.type(input, 'dune');
    await screen.findByRole('heading', { name: 'Dune' });

    await user.click(screen.getByRole('button', { name: /clear search/i }));
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(screen.queryByRole('button', { name: /clear search/i })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/start typing/i));
    expect(window.location.search).toBe('');
  });
});
