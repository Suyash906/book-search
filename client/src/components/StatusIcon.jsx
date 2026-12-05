/**
 * Decorative icons for the hint and empty-state panels. Static outlines
 * (no rotation) so they are never mistaken for a loading spinner.
 */
export default function StatusIcon({ variant }) {
  return (
    <svg
      className="panel__icon"
      data-variant={variant}
      viewBox="0 0 24 24"
      width="48"
      height="48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5 21 21" />
      {variant === 'empty' && <path d="M8.25 8.25l4.5 4.5M12.75 8.25l-4.5 4.5" />}
    </svg>
  );
}
