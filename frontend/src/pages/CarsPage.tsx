import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import CarCard from '../components/CarCard';
import { CATEGORIES, FUELS, TRANSMISSIONS, type Car, type Paged } from '../types';
import { addDays, cap, money0, PRICE_STEPS, SEAT_STEPS, todayLocal } from '../utils';

const FILTER_KEYS = ['q', 'category', 'transmission', 'fuel', 'minSeats', 'maxPrice', 'startDate', 'endDate'] as const;

export default function CarsPage() {
  const [params, setParams] = useSearchParams();
  const [result, setResult] = useState<Paged<Car> | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState(params.get('q') ?? '');
  const [open, setOpen] = useState(false); // filter bar on small screens

  const get = (k: string) => params.get(k) ?? '';
  const startDate = get('startDate');
  const endDate = get('endDate');
  // dates are only meaningful as a pair: don't send half a range
  const dateRange = startDate && endDate && endDate > startDate ? { startDate, endDate } : {};

  const set = (updates: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(updates)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in updates)) next.delete('page'); // any filter change goes back to page 1
    setParams(next, { replace: true });
  };

  // debounce the search box into the URL
  useEffect(() => {
    if (q === get('q')) return;
    const t = setTimeout(() => set({ q }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const key = params.toString();
  useEffect(() => {
    let stale = false; // ignore out-of-order responses
    setLoading(true);
    setError('');
    api
      .listCars({
        q: get('q'),
        category: get('category'),
        transmission: get('transmission'),
        fuel: get('fuel'),
        minSeats: get('minSeats'),
        maxPrice: get('maxPrice'),
        sort: get('sort') || undefined,
        page: get('page') || undefined,
        limit: 12,
        ...dateRange,
      })
      .then((r) => !stale && setResult(r))
      .catch((e) => !stale && setError(e instanceof ApiError ? e.full : 'Failed to load cars'))
      .finally(() => !stale && setLoading(false));
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const activeCount = FILTER_KEYS.filter((k) => params.has(k)).length;
  const datesQuery = dateRange.startDate ? `?startDate=${startDate}&endDate=${endDate}` : '';
  const page = Number(get('page')) || 1;

  const clear = () => {
    setQ('');
    setParams({}, { replace: true });
  };

  return (
    <>
      <div className="page-head">
        <h1>Cars</h1>
        <p className="muted">When you enter dates, only cars that are free for the whole period are shown.</p>
      </div>

      <button type="button" className="btn btn-outline filters-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? 'Hide filters' : `Filters${activeCount ? ` (${activeCount})` : ''}`}
      </button>

      <div className={`filters ${open ? 'open' : ''}`} role="search" aria-label="Filters">
        <label className="f-search">
          Search
          <input placeholder="Make or model" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label>
          Pick-up
          <input
            type="date"
            min={todayLocal()}
            value={startDate}
            onChange={(e) => set({ startDate: e.target.value, ...(endDate && e.target.value >= endDate ? { endDate: '' } : {}) })}
          />
        </label>
        <label>
          Return
          <input type="date" min={startDate ? addDays(startDate, 1) : todayLocal()} value={endDate} onChange={(e) => set({ endDate: e.target.value })} />
        </label>
        <label>
          Type
          <select value={get('category')} onChange={(e) => set({ category: e.target.value })}>
            <option value="">Any</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {cap(c)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Transmission
          <select value={get('transmission')} onChange={(e) => set({ transmission: e.target.value })}>
            <option value="">Any</option>
            {TRANSMISSIONS.map((c) => (
              <option key={c} value={c}>
                {cap(c)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Fuel
          <select value={get('fuel')} onChange={(e) => set({ fuel: e.target.value })}>
            <option value="">Any</option>
            {FUELS.map((c) => (
              <option key={c} value={c}>
                {cap(c)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Seats
          <select value={get('minSeats')} onChange={(e) => set({ minSeats: e.target.value })}>
            <option value="">Any</option>
            {SEAT_STEPS.map((n) => (
              <option key={n} value={n}>
                {n}+
              </option>
            ))}
          </select>
        </label>
        <label>
          Price per day
          <select value={get('maxPrice')} onChange={(e) => set({ maxPrice: e.target.value })}>
            <option value="">Any</option>
            {PRICE_STEPS.map((n) => (
              <option key={n} value={n}>
                Up to {money0(n)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="results-head">
        <p aria-live="polite">
          {loading ? 'Searching…' : result ? <><strong>{result.total}</strong> car{result.total === 1 ? '' : 's'} {dateRange.startDate ? 'free on your dates' : 'available'}</> : ''}
          {activeCount > 0 && (
            <button type="button" className="link-btn" onClick={clear}>
              Clear filters
            </button>
          )}
        </p>
        <label className="inline">
          Sort
          <select value={get('sort')} onChange={(e) => set({ sort: e.target.value })}>
            <option value="">Newest first</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
          </select>
        </label>
      </div>

      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}

      <div className={`grid ${loading ? 'dim' : ''}`}>
        {result?.items.map((c) => (
          <CarCard key={c.id} car={c} search={datesQuery} />
        ))}
      </div>

      {result && !loading && result.total === 0 && (
        <div className="empty">
          <h3>No cars match those filters</h3>
          <p className="muted">Try different dates or clear some filters.</p>
        </div>
      )}

      {result && result.pages > 1 && (
        <nav className="pager" aria-label="Pagination">
          <button className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => set({ page: String(page - 1) })}>
            Previous
          </button>
          <span className="muted">
            Page {result.page} of {result.pages}
          </span>
          <button className="btn btn-outline btn-sm" disabled={page >= result.pages} onClick={() => set({ page: String(page + 1) })}>
            Next
          </button>
        </nav>
      )}
    </>
  );
}
