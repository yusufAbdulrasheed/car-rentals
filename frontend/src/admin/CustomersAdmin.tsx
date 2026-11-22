import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api';
import Icon from '../components/Icon';
import type { Customer } from '../types';
import { money } from '../utils';
import { Avatar, downloadCsv, Empty } from './ui';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default function CustomersAdmin() {
  const [items, setItems] = useState<Customer[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    api
      .customers()
      .then((r) => setItems(r.items))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load customers'));
  }, []);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (items ?? []).filter((c) => !needle || `${c.name} ${c.email}`.toLowerCase().includes(needle));
  }, [items, q]);

  return (
    <>
      <div className="a-toolbar">
        <label className="a-search">
          <Icon name="search" size={16} />
          <input type="search" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
        </label>
        <button
          className="a-btn a-btn-ghost"
          disabled={shown.length === 0}
          onClick={() =>
            downloadCsv('customers.csv', [
              ['Name', 'Email', 'Joined', 'Bookings', 'Paid (NGN)'],
              ...shown.map((c) => [c.name, c.email, c.joined.slice(0, 10), c.bookings, c.spent]),
            ])
          }
        >
          <Icon name="download" size={16} /> Export
        </button>
      </div>
      {error && <p className="a-alert">{error}</p>}
      {!items && !error && <p className="a-muted">Loading…</p>}
      {items && (
        <section className="a-card a-flush">
          {shown.length === 0 ? (
            <Empty title={items.length === 0 ? 'No customers yet' : 'Nobody matches'} text={items.length === 0 ? 'People who create an account on the site will be listed here.' : undefined} />
          ) : (
            <div className="a-table-wrap">
              <table className="a-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Joined</th>
                    <th className="num">Bookings</th>
                    <th className="num">Paid so far</th>
                    <th>Last booking</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((c) => (
                    <tr key={c.id}>
                      <td data-label="Customer">
                        <span className="a-who">
                          <Avatar name={c.name} size={34} />
                          <span>
                            <strong>{c.name}</strong>
                            <small>{c.email}</small>
                          </span>
                        </span>
                      </td>
                      <td data-label="Joined">{day(c.joined)}</td>
                      <td data-label="Bookings" className="num">
                        {c.bookings}
                      </td>
                      <td data-label="Paid so far" className="num">
                        {money(c.spent)}
                      </td>
                      <td data-label="Last booking">{c.lastBooking ? day(c.lastBooking) : <span className="a-muted">Never</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  );
}
