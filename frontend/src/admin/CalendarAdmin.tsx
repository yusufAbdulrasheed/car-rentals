import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import Icon from '../components/Icon';
import type { CalendarCar } from '../types';
import { addDays, todayLocal } from '../utils';
import { Thumb } from './ui';

const SPAN = 28;
const dayIndex = (from: string, d: string) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const STATUS_LABEL = { pending: 'Pending', confirmed: 'Confirmed', active: 'On the road', completed: 'Completed' } as const;

/** One row per car, one column per day. Click a booking to manage it. */
export default function CalendarAdmin() {
  const navigate = useNavigate();
  const today = todayLocal();
  const [from, setFrom] = useState(addDays(today, -3));
  const [cars, setCars] = useState<CalendarCar[] | null>(null);
  const [error, setError] = useState('');
  const to = addDays(from, SPAN);

  useEffect(() => {
    let stale = false;
    setError('');
    api
      .calendar(from, to)
      .then((r) => !stale && setCars(r.cars))
      .catch((e) => !stale && setError(e instanceof ApiError ? e.message : 'Could not load the calendar'));
    return () => {
      stale = true;
    };
  }, [from, to]);

  const days = useMemo(() => Array.from({ length: SPAN }, (_, i) => addDays(from, i)), [from]);
  const months = useMemo(() => {
    // month labels spanning their days across the header
    const out: { label: string; start: number; span: number }[] = [];
    days.forEach((d, i) => {
      const label = new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      const last = out[out.length - 1];
      if (last && last.label === label) last.span += 1;
      else out.push({ label, start: i, span: 1 });
    });
    return out;
  }, [days]);
  const todayCol = dayIndex(from, today);

  return (
    <>
      <div className="a-toolbar">
        <div className="a-tools-left">
          <button className="a-btn a-btn-ghost" onClick={() => setFrom(addDays(from, -7))} aria-label="Back one week">
            ‹ Week
          </button>
          <button className="a-btn a-btn-ghost" onClick={() => setFrom(addDays(today, -3))}>
            Today
          </button>
          <button className="a-btn a-btn-ghost" onClick={() => setFrom(addDays(from, 7))} aria-label="Forward one week">
            Week ›
          </button>
          <input className="a-select" type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} aria-label="Start date" />
        </div>
        <ul className="a-key" aria-label="Key">
          <li>
            <i className="s-pending" /> Pending
          </li>
          <li>
            <i className="s-confirmed" /> Confirmed
          </li>
          <li>
            <i className="s-active" /> On the road
          </li>
          <li>
            <i className="s-completed" /> Completed
          </li>
          <li>
            <i className="s-block" /> In the workshop
          </li>
        </ul>
      </div>

      {error && <p className="a-alert">{error}</p>}
      {!cars && !error && <p className="a-muted">Loading…</p>}
      {cars && (
        <section className="a-card a-flush a-cal-card">
          <div className="a-cal" style={{ ['--days' as string]: SPAN }}>
            <div className="a-cal-head">
              <div className="a-cal-corner" />
              <div className="a-cal-months">
                {months.map((m) => (
                  <span key={m.label} style={{ gridColumn: `${m.start + 1} / span ${m.span}` }}>
                    {m.label}
                  </span>
                ))}
              </div>
              <div className="a-cal-days">
                {days.map((d, i) => {
                  const dt = new Date(`${d}T00:00:00Z`);
                  const weekend = dt.getUTCDay() === 0 || dt.getUTCDay() === 6;
                  return (
                    <span key={d} className={`${i === todayCol ? 'today' : ''}${weekend ? ' we' : ''}`}>
                      <small>{dt.toLocaleDateString('en-GB', { weekday: 'narrow', timeZone: 'UTC' })}</small>
                      {dt.getUTCDate()}
                    </span>
                  );
                })}
              </div>
            </div>

            {cars.map((c) => (
              <div key={c.id} className={`a-cal-row${c.available ? '' : ' off'}`}>
                <div className="a-cal-car">
                  <Thumb src={c.imageUrl} alt="" />
                  <span>
                    <strong>
                      {c.make} {c.model}
                    </strong>
                    {!c.available && <small>Hidden from the site</small>}
                  </span>
                </div>
                <div className="a-cal-track">
                  {todayCol >= 0 && todayCol < SPAN && <i className="a-cal-today" style={{ gridColumn: todayCol + 1 }} />}
                  {c.blocks.map((m) => {
                    const s = Math.max(0, dayIndex(from, m.startDate));
                    const e = Math.min(SPAN, dayIndex(from, m.endDate));
                    return e > s ? (
                      <span key={m.id} className="a-bar-b s-block" style={{ gridColumn: `${s + 1} / ${e + 1}` }} title={`In the workshop: ${m.reason}`}>
                        <Icon name="wrench" size={12} /> {m.reason}
                      </span>
                    ) : null;
                  })}
                  {c.bookings.map((b) => {
                    const s = Math.max(0, dayIndex(from, b.startDate));
                    const e = Math.min(SPAN, dayIndex(from, b.endDate));
                    return e > s ? (
                      <button
                        key={b.id}
                        className={`a-bar-b s-${b.status}`}
                        style={{ gridColumn: `${s + 1} / ${e + 1}` }}
                        title={`${b.customer} · ${b.startDate} to ${b.endDate} · ${STATUS_LABEL[b.status as keyof typeof STATUS_LABEL]}${b.withDriver ? ' · with driver' : ''}`}
                        onClick={() => navigate(`/admin/bookings?open=${b.id}`)}
                      >
                        {b.withDriver && <Icon name="wheel" size={12} />} {b.customer}
                      </button>
                    ) : null;
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
