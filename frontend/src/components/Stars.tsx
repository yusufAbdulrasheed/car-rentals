const STAR = 'M12 2.5l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.4l-5.9 3.3 1.2-6.6L2.5 9.5l6.6-.9L12 2.5z';

/** Read-only stars, with half-star precision rounded to the nearest half. */
export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  const v = Math.round(value * 2) / 2;
  return (
    <span className="stars" role="img" aria-label={`${value.toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <defs>
            <clipPath id={`half-${n}-${size}`}>
              <rect x="0" y="0" width="12" height="24" />
            </clipPath>
          </defs>
          <path d={STAR} fill="#d9dde3" />
          {v >= n && <path d={STAR} fill="#f5a623" />}
          {v === n - 0.5 && <path d={STAR} fill="#f5a623" clipPath={`url(#half-${n}-${size})`} />}
        </svg>
      ))}
    </span>
  );
}

/** Click-to-rate stars. Arrow keys also work, so it is usable without a mouse. */
export function StarInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <span className="stars stars-input" role="radiogroup" aria-label="Your rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n > 1 ? 's' : ''}`}
          onClick={() => onChange(n)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(Math.min(5, value + 1));
            if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(Math.max(1, value - 1));
          }}
        >
          <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
            <path d={STAR} fill={n <= value ? '#f5a623' : '#d9dde3'} />
          </svg>
        </button>
      ))}
    </span>
  );
}
