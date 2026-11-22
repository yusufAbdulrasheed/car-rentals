import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import CarCard, { CarImage } from '../components/CarCard';
import Icon, { type IconName } from '../components/Icon';
import { useAuth } from '../context/AuthContext';
import { HERO_IMAGE } from '../images';
import { CATEGORIES, FUELS, TRANSMISSIONS, type Car } from '../types';
import { addDays, cap, money, money0, PRICE_STEPS, SEAT_STEPS, todayLocal } from '../utils';

const DURATIONS = [
  { key: 'daily', label: 'Daily', days: 1 },
  { key: 'weekly', label: 'Weekly', days: 7 },
  { key: 'monthly', label: 'Monthly', days: 30 },
] as const;

const PACKAGES = [
  { name: 'Weekend', days: 2, blurb: 'Short trips and getaways' },
  { name: 'Weekly', days: 7, blurb: 'Business trips and longer stays' },
  { name: 'Monthly', days: 30, blurb: 'Extended stays and relocations' },
] as const;

const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'calendar', title: 'Choose your dates', text: 'Enter pick-up and return dates. Cars that are already booked are hidden.' },
  { icon: 'car', title: 'Pick a car', text: 'Compare type, seats, fuel and daily price.' },
  { icon: 'check', title: 'Book online', text: 'The total is shown before you confirm. Your booking appears in your account.' },
  { icon: 'key', title: 'Pick up and drive', text: 'Collect the car on your pick-up date and return it on the date you chose.' },
];

const REASONS = [
  'Live availability: a car is never booked twice for the same dates',
  'The total price is shown before you book',
  'Rentals from 1 to 90 days',
  'View and cancel your bookings online',
  'Economy cars through to SUVs and vans',
];

export default function LandingPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [cars, setCars] = useState<Car[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [mode, setMode] = useState<(typeof DURATIONS)[number]>(DURATIONS[0]);
  const [q, setQ] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [type, setType] = useState('');
  const [trans, setTrans] = useState('');
  const [fuel, setFuel] = useState('');
  const [seats, setSeats] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [matches, setMatches] = useState<number | null>(null);
  // extra filters start open on wide screens and closed on phones
  const [moreOpen, setMoreOpen] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 961px)').matches);

  useEffect(() => {
    api
      .listCars({ limit: 50 })
      .then((r) => setCars(r.items))
      .catch(() => {
        setCars([]);
        setLoadFailed(true);
      });
  }, []);

  const fleet = useMemo(
    () =>
      CATEGORIES.map((cat) => {
        const list = (cars ?? []).filter((c) => c.category === cat).sort((a, b) => a.pricePerDay - b.pricePerDay);
        const first = list[0];
        return first ? { cat, count: list.length, from: first.pricePerDay, seats: Math.max(...list.map((c) => c.seats)), car: first } : null;
      }).filter((x): x is NonNullable<typeof x> => x !== null),
    [cars],
  );

  // API returns newest first. When every car was seeded together this is just the first four.
  const newest = useMemo(() => (cars ?? []).slice(0, 4), [cars]);

  const cheapestFour = useMemo(() => [...(cars ?? [])].sort((a, b) => a.pricePerDay - b.pricePerDay).slice(0, 4), [cars]);

  // One sample car per package: cheapest of three different types, falling back to the cheapest cars overall.
  const sampleCars = useMemo(() => {
    const sorted = [...(cars ?? [])].sort((a, b) => a.pricePerDay - b.pricePerDay);
    const picks = (['economy', 'compact', 'suv'] as const).map((cat) => sorted.find((c) => c.category === cat));
    return PACKAGES.map((_, i) => picks[i] ?? sorted[i] ?? sorted[0]);
  }, [cars]);

  const showcase = useMemo(() => [...(cars ?? [])].sort((a, b) => b.pricePerDay - a.pricePerDay)[0], [cars]);

  const pickMode = (m: (typeof DURATIONS)[number]) => {
    setMode(m);
    const s = start || addDays(todayLocal(), 1);
    setStart(s);
    setEnd(addDays(s, m.days));
  };

  const validDates = !!start && !!end && end > start;
  const filters = useMemo(
    () => ({
      q: q.trim(),
      category: type,
      transmission: trans,
      fuel,
      minSeats: seats,
      maxPrice,
      ...(validDates ? { startDate: start, endDate: end } : {}),
    }),
    [q, type, trans, fuel, seats, maxPrice, validDates, start, end],
  );
  const anyFilter = Object.values(filters).some(Boolean);
  const extraCount = [type, trans, fuel, seats, maxPrice].filter(Boolean).length;

  // Live count of cars that match the current filters.
  useEffect(() => {
    let stale = false;
    const t = setTimeout(() => {
      api
        .listCars({ ...filters, limit: 1 })
        .then((r) => !stale && setMatches(r.total))
        .catch(() => !stale && setMatches(null));
    }, 300);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [filters]);

  const reset = () => {
    setQ('');
    setStart('');
    setEnd('');
    setType('');
    setTrans('');
    setFuel('');
    setSeats('');
    setMaxPrice('');
  };

  const search = (e: FormEvent) => {
    e.preventDefault();
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v) p.set(k, String(v));
    navigate(`/cars${p.toString() ? `?${p}` : ''}`);
  };

  const pkgStart = addDays(todayLocal(), 1);

  return (
    <>
      <section className="hero">
        <div className="hero-photo" style={{ backgroundImage: `url(${HERO_IMAGE})` }} role="img" aria-label="Toyota RAV4 Hybrid" />
        <div className="hero-inner">
          <h1>
            Move around
            <br />
            your city,
            <br />
            <span>your way.</span>
          </h1>
          <p>Car rental by the day, week or month. Pick your dates, choose a car and book online.</p>
          <ul className="hero-feats">
            <li>
              <span>
                <Icon name="zap" size={18} />
              </span>
              Online
              <br />
              booking
            </li>
            <li>
              <span>
                <Icon name="tag" size={18} />
              </span>
              Price shown
              <br />
              up front
            </li>
            <li>
              <span>
                <Icon name="shield" size={18} />
              </span>
              Live
              <br />
              availability
            </li>
          </ul>
        </div>
      </section>

      <section className="finder" role="search" aria-label="Search cars">
        <div className="finder-tabs" role="tablist">
          {DURATIONS.map((d) => (
            <button key={d.key} role="tab" type="button" aria-selected={mode.key === d.key} className={mode.key === d.key ? 'on' : ''} onClick={() => pickMode(d)}>
              <Icon name="calendar" size={17} /> {d.label}
            </button>
          ))}
        </div>
        <form onSubmit={search}>
          <div className="finder-main">
            <label>
              Car
              <input placeholder="Make or model" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <label>
              Pick-up date
              <input
                type="date"
                min={todayLocal()}
                value={start}
                onChange={(e) => {
                  setStart(e.target.value);
                  if (e.target.value) setEnd(addDays(e.target.value, mode.days));
                }}
              />
            </label>
            <label>
              Return date
              <input type="date" min={start ? addDays(start, 1) : todayLocal()} value={end} onChange={(e) => setEnd(e.target.value)} />
            </label>
            <button className="btn btn-accent finder-go">Search cars</button>
          </div>
          {moreOpen && (
            <div className="finder-filters">
              <label>
                Type
                <select value={type} onChange={(e) => setType(e.target.value)}>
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
                <select value={trans} onChange={(e) => setTrans(e.target.value)}>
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
                <select value={fuel} onChange={(e) => setFuel(e.target.value)}>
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
                <select value={seats} onChange={(e) => setSeats(e.target.value)}>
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
                <select value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)}>
                  <option value="">Any</option>
                  {PRICE_STEPS.map((n) => (
                    <option key={n} value={n}>
                      Up to {money0(n)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <div className="finder-meta" aria-live="polite">
            <button type="button" className="link-btn" aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)}>
              {moreOpen ? 'Hide filters' : `More filters${extraCount ? ` (${extraCount})` : ''}`}
            </button>
            <span className="finder-count">{matches === null ? '' : matches === 0 ? 'No cars match these filters' : `${matches} car${matches === 1 ? '' : 's'} available`}</span>
            {anyFilter && (
              <button type="button" className="link-btn muted" onClick={reset}>
                Reset
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="section" id="fleet">
        <div className="section-head">
          <div>
            <h2>Explore our fleet</h2>
            <p className="muted">Choose the perfect car for your trip.</p>
          </div>
          <Link to="/cars" className="text-link">
            View all cars <Icon name="arrow" size={16} />
          </Link>
        </div>
        {!cars && <p className="muted">Loading…</p>}
        {loadFailed && <p className="alert error">The fleet could not be loaded. Please try again in a moment.</p>}
        <div className="fleet">
          {fleet.map((f) => (
            <Link key={f.cat} to={`/cars?category=${f.cat}`} className="fleet-card">
              <div className="fleet-media">
                <CarImage car={f.car} className="fill" />
              </div>
              <div className="fleet-body">
                <h3>{cap(f.cat)}</h3>
                <p className="muted small">
                  {f.count} car{f.count > 1 ? 's' : ''} · up to {f.seats} seats
                </p>
                <p className="from">
                  From <strong>{money0(f.from)}</strong> / day
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {newest.length > 0 && (
        <section className="section" id="new">
          <div className="section-head">
            <div>
              <h2>Newly added</h2>
              <p className="muted">The latest cars to join the fleet.</p>
            </div>
            <Link to="/cars?sort=newest" className="text-link">
              See all cars <Icon name="arrow" size={16} />
            </Link>
          </div>
          <div className="grid">
            {newest.map((c) => (
              <CarCard key={c.id} car={c} search="" />
            ))}
          </div>
        </section>
      )}

      {cheapestFour.length > 0 && (
        <section className="section" id="rates">
          <div className="section-head">
            <div>
              <h2>Lowest daily rates</h2>
              <p className="muted">Our most affordable cars right now.</p>
            </div>
            <Link to="/cars?sort=price_asc" className="text-link">
              See all by price <Icon name="arrow" size={16} />
            </Link>
          </div>
          <div className="grid">
            {cheapestFour.map((c) => (
              <CarCard key={c.id} car={c} search="" />
            ))}
          </div>
        </section>
      )}

      <section className="section section-soft" id="how">
        <div className="section-head section-head-center">
          <div>
            <h2>How it works</h2>
            <p className="muted">Renting a car is quick and simple.</p>
          </div>
        </div>
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <span className="step-icon">
                <Icon name={s.icon} size={28} />
                <b>{i + 1}</b>
              </span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="section split" id="packages">
        <div className="why">
          <h2>Why rent with us</h2>
          <ul className="checks">
            {REASONS.map((r) => (
              <li key={r}>
                <span>
                  <Icon name="check" size={14} />
                </span>
                {r}
              </li>
            ))}
          </ul>
          {showcase && (
            <div className="why-photo">
              <CarImage car={showcase} className="fill" />
            </div>
          )}
        </div>
        <div>
          <div className="section-head section-head-tight">
            <div>
              <h2>Rental packages</h2>
              <p className="muted">Typical totals, based on the daily rate of the car shown.</p>
            </div>
          </div>
          <div className="packs">
            {PACKAGES.map((p, i) => {
              const sample = sampleCars[i];
              return (
                <Link key={p.name} className="pack" to={`/cars?startDate=${pkgStart}&endDate=${addDays(pkgStart, p.days)}&sort=price_asc`}>
                  <div className="pack-media">{sample && <CarImage car={sample} className="fill" />}</div>
                  <div className="pack-body">
                    <h3>{p.name}</h3>
                    <p className="muted small">
                      {p.days} days · {sample ? `${sample.make} ${sample.model}` : p.blurb}
                    </p>
                    <p className="from">
                      From <strong>{sample ? money(sample.pricePerDay * p.days) : '-'}</strong> total
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <section className="cta">
        <div className="cta-copy">
          <h2>Ready to hit the road?</h2>
          <p>Book your ride in minutes and enjoy the freedom of the city.</p>
          <div className="cta-actions">
            <Link to="/cars" className="btn btn-accent">
              Browse cars
            </Link>
            {!user && (
              <Link to="/register" className="btn btn-outline-light">
                Create account
              </Link>
            )}
          </div>
        </div>
        {cheapestFour[0] && (
          <div className="cta-photo">
            <CarImage car={cheapestFour[0]} className="fill" />
          </div>
        )}
      </section>
    </>
  );
}
