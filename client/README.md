# Book Search – client

React 18 single-page app (built with Vite) for searching the book catalogue by
title. It talks to the API in `../server` (`GET /api/v1/books`).

## Requirements

- Node.js 20+
- The API running locally on `http://localhost:3002` for development

## Scripts

| Command           | What it does                                                       |
| ----------------- | ------------------------------------------------------------------ |
| `npm run dev`     | Dev server on http://localhost:5173; proxies `/api` to `:3002`      |
| `npm run build`   | Production build into `dist/`                                       |
| `npm run preview` | Serve the production build locally (also proxies `/api`)            |
| `npm test`        | Run unit/component tests once (Vitest + React Testing Library)      |
| `npm run lint`    | ESLint (flat config, React + React Hooks rules)                     |

## Configuration

Copy `.env.example` to `.env` if you need to change anything:

- `VITE_API_URL` – base URL of the API, no trailing slash. Empty (default)
  means same origin: requests go to `/api/...`, which the Vite dev/preview
  server and the production nginx container proxy to the API. This value is
  baked in at build time. A cross-origin API must allow this origin in its
  `CORS_ORIGINS`.
- `API_PROXY_TARGET` (dev/preview only, not exposed to the browser) – where the
  Vite proxy forwards `/api`; defaults to `http://localhost:3002`.

## Behaviour

- Input is trimmed and debounced (300 ms); in-flight requests are aborted when
  the query or page changes, so stale responses never replace newer ones.
- Results use cursor (keyset) pagination: Next follows `nextCursor`, Previous
  pops a stack of cursors.
- The query and page are kept in the URL (`?q=…&page=…&cursor=…`), so refresh,
  sharing and the back/forward buttons work. When a page > 1 is opened from a
  shared link, Previous may restart at page 1 because earlier cursors are not
  known.
- Loading, error (with retry), empty and initial states are announced via an
  `aria-live` status region.

## Layout

```
src/
  api/books.js              API client (URL building, error parsing)
  hooks/useBookSearch.js    fetch + abort + status for one page of results
  hooks/useDebouncedValue.js
  hooks/useSearchUrlState.js query/page/cursor stack <-> URL
  components/               SearchForm, BookResults(+Skeleton), Pagination (+ co-located .css)
  styles/tokens.css         design tokens (colour, spacing, radii, shadows, fonts, layout)
  styles/base.css           reset, typography, buttons, .visually-hidden, reduced motion
  utils/coverHue.js         deterministic hue/monogram for the generated book covers
  App.jsx, App.css, main.jsx
```

## Styling

No CSS framework: plain CSS files built on CSS Grid and Flexbox (~10 kB, ~3 kB
gzipped). Each component imports its own stylesheet; shared values live as
custom properties in `src/styles/tokens.css`.

- **Tokens**: palette chosen for WCAG AA contrast, with a dark theme via
  `prefers-color-scheme`. Fonts are the system stack, and there are no external
  fonts, images or CDNs, so the nginx CSP (`default-src 'self'`) is respected.
- **Layout**: the page shell is a 3-column grid (fluid `clamp()` gutters, content
  capped at `--content-max`), with header / main / footer areas. The search bar is
  sticky with a translucent blurred backdrop. Results use
  `repeat(auto-fill, minmax(min(100%, 14rem), 1fr))`.
- **Cards**: the decorative cover is a gradient whose hue is set per book through
  the `--cover-hue` custom property. A container query switches a card to a
  horizontal layout when it is wide (single-column phone layout).
- **Responsive**: mobile-first, fluid type via `clamp()`. Below 22.5rem (360px) the
  Clear and pagination buttons stack full-width. Interactive controls are at least
  44px tall. Animations are disabled under `prefers-reduced-motion`.
- **States**: skeleton cards (`aria-hidden`) while the first page loads; hint and
  empty states render the `aria-live` status as a centred panel; errors are a
  `role="alert"` panel with Retry.
