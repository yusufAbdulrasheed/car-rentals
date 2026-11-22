import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api';
import Icon from '../components/Icon';
import type { AdminStats, Booking } from '../types';
import { cap, fmtDate, money } from '../utils';
import { BarChart, Delta, Pill, PAY_LABEL, PAY_TONE, Rings, STATUS_TONE, Thumb, Avatar } from './ui';

const RING_COLORS = { pending: '#f2a33a', confirmed: '#8f98f7', active: '#3d4cf2', completed: '#2fb36b' } as const;

export default function Overview() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [recent, setRecent] = useState<Booking[]>([]);
  const [error, setError] = useState('');
  const [metric, setMetric] = useState<'revenue' | 'bookings'>('revenue');

  useEffect(() => {
    Promise.all([api.stats(), api.allBookings()])
      .then(([s, b]) => {
        setStats(s);
        setRecent(b.items.slice(0, 6));
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the dashboard'));
  }, []);

  if (error) return <p className="a-alert">{error}</p>;
  if (!stats) return <p className="a-muted">Loading…</p>;

  const t = stats.totals;
  const rings = (['pending', 'confirmed', 'active', 'completed'] as const).map((k) => ({ label: cap(k), value: stats.byStatus[k], color: RING_COLORS[k] }));
  const topMax = Math.max(1, ...stats.topCars.map((c) => c.bookings));
  const catTotal = stats.byCategory.reduce((s, c) => s + c.count, 0) || 1;

  const attention = [
    t.overdue > 0 && { to: '/admin/bookings?status=overdue', tone: 'red', text: `${t.overdue} car${t.overdue > 1 ? 's' : ''} overdue` },
    t.extensionRequests > 0 && { to: '/admin/bookings?status=extension', tone: 'amber', text: `${t.extensionRequests} extension request${t.extensionRequests > 1 ? 's' : ''}` },
    stats.byStatus.pending > 0 && { to: '/admin/bookings?status=pending', tone: 'blue', text: `${stats.byStatus.pending} booking${stats.byStatus.pending > 1 ? 's' : ''} to confirm` },
    stats.today.pickups + stats.today.returns > 0 && { to: '/admin/calendar', tone: 'blue', text: `${stats.today.pickups} pick-up${stats.today.pickups === 1 ? '' : 's'}, ${stats.today.returns} return${stats.today.returns === 1 ? '' : 's'} today` },
    t.depositsHeld > 0 && { to: '/admin/payments', tone: 'gray', text: `${money(t.depositsHeld)} in deposits held` },
  ].filter(Boolean) as { to: string; tone: 'red' | 'amber' | 'blue' | 'gray'; text: string }[];

  return (
    <div className="a-grid-overview">
      {attention.length > 0 && (
        <div className="a-attention" role="list" aria-label="Needs your attention">
          {attention.map((a) => (
            <Link key={a.text} to={a.to} role="listitem" className={`a-attn ${a.tone}`}>
              {a.text} <Icon name="arrow" size={14} />
            </Link>
          ))}
        </div>
      )}
      <div className="a-col-left">
        <div className="a-stats">
          <div className="a-card a-stat a-stat-hero">
            <span className="a-stat-icon">
              <Icon name="wallet" size={20} />
            </span>
            <Delta value={stats.change.revenue} />
            <p>Total revenue</p>
            <strong>{money(t.revenue)}</strong>
            <small>received so far{t.refunded > 0 ? `, ${money(t.refunded)} refunded` : ''}</small>
          </div>
          <div className="a-card a-stat">
            <span className="a-stat-icon">
              <Icon name="list" size={20} />
            </span>
            <Delta value={stats.change.bookings} />
            <p>Total bookings</p>
            <strong>{t.bookings}</strong>
            <small>{stats.byStatus.pending} waiting for confirmation</small>
          </div>
          <div className="a-card a-stat">
            <span className="a-stat-icon">
              <Icon name="tag" size={20} />
            </span>
            <p>Still to collect</p>
            <strong>{money(t.outstanding)}</strong>
            <small>across open bookings</small>
          </div>
          <div className="a-card a-stat">
            <span className="a-stat-icon">
              <Icon name="car" size={20} />
            </span>
            <p>Cars on the road</p>
            <strong>
              {t.onTheRoad}
              <span className="a-of"> / {t.listedCars}</span>
            </strong>
            <small>
              {t.drivers > 0 ? `${t.driversOnline} of ${t.drivers} drivers online` : t.cars - t.listedCars > 0 ? `${t.cars - t.listedCars} hidden from the site` : 'every car is listed'}
            </small>
          </div>
        </div>

        <section className="a-card a-chart-card">
          <div className="a-card-head">
            <div>
              <h2>{metric === 'revenue' ? 'Revenue' : 'New bookings'}</h2>
              <p>{metric === 'revenue' ? 'Payments received each month' : 'Bookings made each month, cancellations excluded'}</p>
            </div>
            <div className="a-seg" role="tablist">
              {(['revenue', 'bookings'] as const).map((m) => (
                <button key={m} role="tab" aria-selected={metric === m} className={metric === m ? 'on' : ''} onClick={() => setMetric(m)}>
                  {cap(m)}
                </button>
              ))}
            </div>
          </div>
          <BarChart unit={metric === 'revenue' ? 'money' : 'count'} data={stats.months.map((m) => ({ label: m.label, value: m[metric] }))} />
        </section>

        <section className="a-card">
          <div className="a-card-head">
            <div>
              <h2>Latest bookings</h2>
              <p>The most recent requests from customers</p>
            </div>
            <Link to="/admin/bookings" className="a-link">
              See all <Icon name="arrow" size={14} />
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="a-muted a-pad">No bookings yet. They will show up here as soon as a customer books a car.</p>
          ) : (
            <div className="a-table-wrap">
              <table className="a-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Car</th>
                    <th>Dates</th>
                    <th className="num">Total</th>
                    <th>Payment</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((b) => (
                    <tr key={b.id}>
                      <td data-label="Customer">
                        <span className="a-who">
                          <Avatar name={b.user?.name ?? '?'} size={32} />
                          {b.user?.name ?? '—'}
                        </span>
                      </td>
                      <td data-label="Car">{b.car ? `${b.car.make} ${b.car.model}` : '—'}</td>
                      <td data-label="Dates" className="a-nowrap">
                        {fmtDate(b.startDate)} – {fmtDate(b.endDate)}
                      </td>
                      <td data-label="Total" className="num">
                        {money(b.totalPrice)}
                      </td>
                      <td data-label="Payment">
                        <Pill tone={PAY_TONE[b.paymentStatus]}>{PAY_LABEL[b.paymentStatus]}</Pill>
                      </td>
                      <td data-label="Status">
                        <Pill tone={STATUS_TONE[b.status]}>{cap(b.status)}</Pill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <div className="a-col-right">
        <section className="a-card">
          <div className="a-card-head">
            <div>
              <h2>Booking status</h2>
              <p>
                {stats.today.pickups} pick-up{stats.today.pickups === 1 ? '' : 's'} and {stats.today.returns} return{stats.today.returns === 1 ? '' : 's'} today
              </p>
            </div>
          </div>
          <div className="a-rings-wrap">
            <Rings rows={rings} />
            <div className="a-rings-center">
              <strong>{t.bookings - stats.byStatus.cancelled}</strong>
              <span>live bookings</span>
            </div>
          </div>
          <ul className="a-legend">
            {rings.map((r) => (
              <li key={r.label}>
                <i style={{ background: r.color }} />
                <span>{r.label}</span>
                <b>{r.value}</b>
              </li>
            ))}
            <li>
              <i style={{ background: '#c3c7d9' }} />
              <span>Cancelled</span>
              <b>{stats.byStatus.cancelled}</b>
            </li>
          </ul>
        </section>

        <section className="a-card">
          <div className="a-card-head">
            <div>
              <h2>Most booked cars</h2>
              <p>By number of bookings</p>
            </div>
          </div>
          {stats.topCars.length === 0 ? (
            <p className="a-muted">Nothing to rank yet.</p>
          ) : (
            <ul className="a-rank">
              {stats.topCars.map((c) => (
                <li key={c.id}>
                  <Thumb src={c.imageUrl} alt="" />
                  <div>
                    <span>
                      <strong>
                        {c.make} {c.model}
                      </strong>
                      <b>{c.bookings}</b>
                    </span>
                    <span className="a-meter">
                      <i style={{ width: `${(c.bookings / topMax) * 100}%` }} />
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="a-card">
          <div className="a-card-head">
            <div>
              <h2>What people rent</h2>
              <p>Share of bookings by car type</p>
            </div>
          </div>
          {stats.byCategory.length === 0 ? (
            <p className="a-muted">No data yet.</p>
          ) : (
            <>
              <div className="a-share" role="img" aria-label={stats.byCategory.map((c) => `${cap(c.category)} ${c.count}`).join(', ')}>
                {stats.byCategory.map((c, i) => (
                  <i key={c.category} style={{ flexGrow: c.count, background: SHARE_COLORS[i % SHARE_COLORS.length] }} />
                ))}
              </div>
              <ul className="a-legend">
                {stats.byCategory.map((c, i) => (
                  <li key={c.category}>
                    <i style={{ background: SHARE_COLORS[i % SHARE_COLORS.length] }} />
                    <span>{cap(c.category)}</span>
                    <b>{Math.round((c.count / catTotal) * 100)}%</b>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

const SHARE_COLORS = ['#3d4cf2', '#8f98f7', '#2fb36b', '#f2a33a', '#c3c7d9'];
