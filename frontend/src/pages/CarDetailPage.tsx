import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { CarGallery } from '../components/CarGallery';
import Icon, { type IconName } from '../components/Icon';
import { Stars } from '../components/Stars';
import { useAuth } from '../context/AuthContext';
import type { Car, DateRange, PublicReview, Quote } from '../types';
import { addDays, cap, daysBetween, fmtDate, money, money0, todayLocal } from '../utils';

export default function CarDetailPage() {
  const { id = '' } = useParams();
  const [search] = useSearchParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [car, setCar] = useState<Car | null>(null);
  const [booked, setBooked] = useState<DateRange[]>([]);
  const [reviews, setReviews] = useState<PublicReview[]>([]);
  const [loadError, setLoadError] = useState('');
  const [driverFee, setDriverFee] = useState(0);
  const [withDriver, setWithDriver] = useState(false);
  const [startDate, setStartDate] = useState(search.get('startDate') ?? '');
  const [endDate, setEndDate] = useState(search.get('endDate') ?? '');
  const [promoDraft, setPromoDraft] = useState('');
  const [promo, setPromo] = useState(''); // the code that has been applied
  const [promoError, setPromoError] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stale = false;
    Promise.all([api.getCar(id), api.carAvailability(id), api.config().catch(() => ({ driverFeePerDay: 0 })), api.carReviews(id).catch(() => ({ items: [] as PublicReview[] }))])
      .then(([c, a, cfg, r]) => {
        if (stale) return;
        setCar(c.car);
        setBooked(a.booked);
        setDriverFee(cfg.driverFeePerDay);
        setReviews(r.items);
      })
      .catch((e) => !stale && setLoadError(e instanceof ApiError ? e.message : 'Failed to load car'));
    return () => {
      stale = true;
    };
  }, [id]);

  const days = startDate && endDate ? daysBetween(startDate, endDate) : 0;
  const validRange = days >= 1;

  // Ask the server for the price, so what is shown is exactly what will be charged.
  useEffect(() => {
    if (!car || !validRange) {
      setQuote(null);
      return;
    }
    let stale = false;
    const t = setTimeout(() => {
      api
        .quote({ carId: car.id, startDate, endDate, withDriver, promo })
        .then((r) => {
          if (stale) return;
          setQuote(r.quote);
          setPromoError('');
        })
        .catch((e) => {
          if (stale) return;
          // a bad promo code must not hide the normal price
          if (promo) {
            setPromoError(e instanceof ApiError ? e.message : 'Could not apply that code');
            setPromo('');
          } else setQuote(null);
        });
    }, 250);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [car, validRange, startDate, endDate, withDriver, promo]);

  if (loadError)
    return (
      <div className="center pad">
        <h1>{loadError}</h1>
        <Link to="/cars">Back to all cars</Link>
      </div>
    );
  if (!car) return <p className="muted center pad">Loading…</p>;

  const clash = validRange && booked.some((b) => startDate < b.endDate && b.startDate < endDate);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/login', { state: { from: location.pathname + location.search } });
      return;
    }
    setError('');
    setBusy(true);
    try {
      await api.createBooking({ carId: car.id, startDate, endDate, withDriver, promoCode: promo });
      navigate('/bookings', { state: { justBooked: true } });
    } catch (err) {
      setError(err instanceof ApiError ? err.full : 'Booking failed. Please try again.');
      setBusy(false);
    }
  };

  const specs: [IconName, string, string][] = [
    ['car', 'Type', cap(car.category)],
    ['calendar', 'Year', String(car.year)],
    ['zap', 'Transmission', cap(car.transmission)],
    ['tag', 'Fuel', cap(car.fuel)],
    ['key', 'Seats', String(car.seats)],
  ];

  return (
    <>
      <Link to="/cars" className="back">
        ← All cars
      </Link>
      <div className="detail">
        <div className="detail-main">
          <CarGallery car={car} />
          <div className="detail-head">
            <div>
              <span className="chip">{cap(car.category)}</span>
              <h1 className="detail-title">
                {car.make} {car.model}
              </h1>
              <p className="muted">
                {car.year} · {cap(car.transmission)} · {cap(car.fuel)}
              </p>
              {car.ratingCount > 0 && (
                <p className="rating-line">
                  <Stars value={car.ratingAvg} /> <strong>{car.ratingAvg.toFixed(1)}</strong>
                  <span className="muted">
                    {' '}
                    ({car.ratingCount} review{car.ratingCount > 1 ? 's' : ''})
                  </span>
                </p>
              )}
            </div>
            <span className={`avail ${car.available ? 'on' : 'off'}`}>{car.available ? 'Available' : 'Unavailable'}</span>
          </div>
          <dl className="specs">
            {specs.map(([icon, k, v]) => (
              <div key={k}>
                <Icon name={icon} size={22} />
                <dd>{v}</dd>
                <dt>{k}</dt>
              </div>
            ))}
          </dl>
          {car.description && (
            <section className="detail-about">
              <h2>About this car</h2>
              <p className="lead">{car.description}</p>
            </section>
          )}
          {!car.available && <p className="alert error">This car is currently not available for booking.</p>}

          <section className="detail-reviews" aria-labelledby="reviews-h">
            <h2 id="reviews-h">What renters say</h2>
            {reviews.length === 0 ? (
              <p className="muted">No reviews yet. Reviews appear after a rental has finished.</p>
            ) : (
              <ul>
                {reviews.map((r) => (
                  <li key={r.id}>
                    <div>
                      <Stars value={r.rating} size={14} />
                      <strong>{r.author}</strong>
                      <small className="muted">{new Date(r.createdAt).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</small>
                    </div>
                    {r.comment && <p>{r.comment}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="book-box">
          <p className="price big">
            {money0(car.pricePerDay)}
            <small> / day</small>
          </p>
          <form onSubmit={submit} className="form">
            <div className="date-pair">
              <label>
                Pick-up
                <input
                  type="date"
                  required
                  min={todayLocal()}
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (endDate && e.target.value >= endDate) setEndDate('');
                  }}
                />
              </label>
              <label>
                Return
                <input type="date" required min={startDate ? addDays(startDate, 1) : todayLocal()} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </label>
            </div>

            {driverFee > 0 && (
              <label className="check driver-opt">
                <input type="checkbox" checked={withDriver} onChange={(e) => setWithDriver(e.target.checked)} />
                <span>
                  <strong>Add a driver</strong>
                  <small>{money(driverFee)} / day. We assign a vetted driver for the trip.</small>
                </span>
              </label>
            )}

            <div className="promo-row">
              <label>
                Promo code
                <input
                  value={promoDraft}
                  onChange={(e) => setPromoDraft(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      setPromo(promoDraft.trim());
                    }
                  }}
                  placeholder="Optional"
                  maxLength={30}
                  autoComplete="off"
                />
              </label>
              <button type="button" className="btn btn-outline btn-sm" disabled={!promoDraft.trim() || !validRange} onClick={() => setPromo(promoDraft.trim())}>
                Apply
              </button>
            </div>
            {!validRange && promoDraft && <p className="muted small">Choose your dates, then apply the code.</p>}
            {promoError && <p className="alert error small">{promoError}</p>}

            {validRange && quote ? (
              <div className="quote">
                <div>
                  <span>
                    {money(quote.rate)} × {quote.days} day{quote.days > 1 ? 's' : ''}
                  </span>
                  <span>{money(quote.base)}</span>
                </div>
                {quote.driverFee > 0 && (
                  <div>
                    <span>
                      Driver {money(quote.driverRate)} × {quote.days} day{quote.days > 1 ? 's' : ''}
                    </span>
                    <span>{money(quote.driverFee)}</span>
                  </div>
                )}
                {quote.promo && quote.discount > 0 && (
                  <div className="quote-discount">
                    <span>
                      Promo {quote.promo.code}
                      {quote.promo.type === 'percent' ? ` (${quote.promo.value}% off)` : ''}
                    </span>
                    <span>−{money(quote.discount)}</span>
                  </div>
                )}
                <div className="quote-total">
                  <span>Total</span>
                  <strong>{money(quote.total)}</strong>
                </div>
                {quote.deposit > 0 && (
                  <p className="quote-note">
                    Plus a refundable security deposit of <strong>{money(quote.deposit)}</strong>, paid before pick-up and returned after the car comes back in good condition.
                  </p>
                )}
              </div>
            ) : (
              <p className="muted small">{validRange ? 'Working out the total…' : 'Choose your dates to see the total.'}</p>
            )}
            {clash && (
              <p className="alert error" role="alert">
                This car is already booked for part of that period.
              </p>
            )}
            {error && (
              <p className="alert error" role="alert">
                {error}
              </p>
            )}
            <button className="btn btn-accent btn-block" disabled={busy || clash || !car.available || (!!user && !validRange)}>
              {busy ? 'Booking…' : user ? 'Contact Admin to Book' : 'Sign in to book'}
            </button>
          </form>

          {booked.length > 0 && (
            <div className="booked">
              <h4>Not available</h4>
              <ul>
                {booked.map((b) => (
                  <li key={b.startDate + b.endDate}>
                    {fmtDate(b.startDate)} to {fmtDate(b.endDate)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
