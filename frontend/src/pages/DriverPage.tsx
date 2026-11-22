import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import { CarImage } from '../components/CarCard';
import Icon from '../components/Icon';
import { InspectionForm, InspectionList } from '../components/Inspections';
import type { Booking, Driver, Inspection } from '../types';
import { cap, fmtDate } from '../utils';

const SEND_EVERY_MS = 8000;

const GEO_ERRORS: Record<number, string> = {
  1: 'Location permission was blocked. Allow location for this site in your browser settings, then try again.',
  2: 'Your phone could not work out its position. Check that GPS is on and you have a signal.',
  3: 'Getting your position took too long. Move somewhere with a clearer sky and try again.',
};

export default function DriverPage() {
  const [driver, setDriver] = useState<Driver | null>(null);
  const [jobs, setJobs] = useState<Booking[]>([]);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const [sharing, setSharing] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [lastSent, setLastSent] = useState<{ at: Date; accuracy: number | null } | null>(null);
  const [sendFailed, setSendFailed] = useState(false);
  const watchId = useRef<number | null>(null);
  const lastSentAt = useRef(0);
  const wakeLock = useRef<WakeLockSentinel | null>(null);

  const load = useCallback(() => {
    api
      .driverMe()
      .then((r) => {
        setDriver(r.driver);
        setJobs(r.bookings);
        setError('');
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load your trips'));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  const stop = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
    void wakeLock.current?.release().catch(() => {});
    wakeLock.current = null;
    setSharing(false);
  }, []);

  const start = () => {
    setGeoError('');
    setSendFailed(false);
    if (!('geolocation' in navigator)) {
      setGeoError('This browser cannot share a location.');
      return;
    }
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastSentAt.current < SEND_EVERY_MS) return; // phones can report far more often than we need
        lastSentAt.current = now;
        const c = pos.coords;
        api
          .sendLocation({ lat: c.latitude, lng: c.longitude, speed: c.speed ?? null, heading: c.heading ?? null, accuracy: c.accuracy ?? null })
          .then(() => {
            setLastSent({ at: new Date(), accuracy: c.accuracy ?? null });
            setSendFailed(false);
          })
          .catch((e) => {
            if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
              setGeoError(e.message);
              stop();
            } else setSendFailed(true); // a patch of bad signal: keep trying
          });
      },
      (err) => {
        setGeoError(GEO_ERRORS[err.code] ?? 'Could not read your location.');
        if (err.code === 1) stop();
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20_000 },
    );
    setSharing(true);
    // keep the screen awake so the browser keeps sending positions
    navigator.wakeLock
      ?.request('screen')
      .then((l) => (wakeLock.current = l))
      .catch(() => {});
  };

  // the screen lock is dropped when the tab is hidden; take it back when the driver returns
  useEffect(() => {
    if (!sharing) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !wakeLock.current) {
        navigator.wakeLock
          ?.request('screen')
          .then((l) => (wakeLock.current = l))
          .catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [sharing]);

  useEffect(() => stop, [stop]);

  const setStatus = async (b: Booking, status: 'active' | 'completed') => {
    setBusyId(b.id);
    setError('');
    try {
      const { booking } = await api.driverSetStatus(b.id, status);
      setJobs((cur) => cur.map((x) => (x.id === b.id ? booking : x)));
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Update failed');
    } finally {
      setBusyId('');
    }
  };

  if (!driver && !error) return <p className="muted center pad">Loading…</p>;

  const open = jobs.filter((j) => j.status !== 'completed');
  const done = jobs.filter((j) => j.status === 'completed');

  return (
    <div className="drv">
      <h1>Hi{driver ? `, ${driver.name.split(' ')[0]}` : ''}</h1>
      <p className="muted">Your trips and live location.</p>
      {error && <p className="alert error">{error}</p>}

      <section className={`drv-share${sharing ? ' on' : ''}`} aria-live="polite">
        <div>
          <strong>{sharing ? 'Sharing your location' : 'Location sharing is off'}</strong>
          <p>
            {sharing
              ? lastSent
                ? `Last sent ${lastSent.at.toLocaleTimeString('en-GB')}${lastSent.accuracy != null ? ` · accurate to about ${Math.round(lastSent.accuracy)} m` : ''}`
                : 'Waiting for your first GPS fix…'
              : 'Turn this on while you are working so the office can see where you are.'}
          </p>
          {sendFailed && sharing && <p className="drv-warn">Weak signal: could not reach the office. Still trying.</p>}
        </div>
        <button className={`btn ${sharing ? 'btn-outline' : 'btn-accent'}`} onClick={sharing ? stop : start}>
          <Icon name="pin" size={16} /> {sharing ? 'Stop sharing' : 'Share my location'}
        </button>
      </section>
      {geoError && <p className="alert error">{geoError}</p>}
      {sharing && <p className="muted small">Keep this page open and your screen on. Browsers pause location sharing when the page is closed or the phone is locked.</p>}

      <h2>Your trips</h2>
      {open.length === 0 && <p className="muted">No trips assigned to you right now. The office will assign one here.</p>}
      <div className="drv-jobs">
        {open.map((b) => (
          <article key={b.id} className="drv-job">
            <div className="drv-job-media">{b.car && <CarImage car={b.car} className="fill" />}</div>
            <div className="drv-job-body">
              <div className="drv-job-top">
                <h3>{b.car ? `${b.car.make} ${b.car.model}` : 'Car'}</h3>
                <span className={`status status-${b.status}`}>{cap(b.status)}</span>
              </div>
              <p>
                <strong>{b.user?.name}</strong>
              </p>
              <p className="muted">
                {fmtDate(b.startDate)} to {fmtDate(b.endDate)} · {b.days} day{b.days > 1 ? 's' : ''}
              </p>
              {b.status === 'pending' && <p className="muted small">Waiting for the office to confirm this booking.</p>}
              {b.status !== 'pending' && <JobReport b={b} />}
              {b.status === 'confirmed' && (
                <button className="btn btn-accent btn-block" disabled={busyId === b.id} onClick={() => setStatus(b, 'active')}>
                  {busyId === b.id ? 'Starting…' : 'Start trip (car handed over)'}
                </button>
              )}
              {b.status === 'active' && (
                <button className="btn btn-block" disabled={busyId === b.id} onClick={() => setStatus(b, 'completed')}>
                  {busyId === b.id ? 'Finishing…' : 'Finish trip (car returned)'}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>

      {done.length > 0 && (
        <>
          <h2>Recently finished</h2>
          <ul className="drv-done">
            {done.map((b) => (
              <li key={b.id}>
                <span>
                  {b.car?.make} {b.car?.model} for {b.user?.name}
                </span>
                <span className="muted">{fmtDate(b.endDate)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** The driver's own condition report for a trip: fuel, mileage, damage and photos at pick-up and return. */
function JobReport({ b }: { b: Booking }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Inspection[] | null>(null);

  useEffect(() => {
    if (!open || items) return;
    api
      .inspections(b.id)
      .then((r) => setItems(r.items))
      .catch(() => setItems([]));
  }, [open, items, b.id]);

  return (
    <div className="drv-report">
      <button type="button" className="btn btn-outline btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="image" size={14} /> {open ? 'Close condition report' : 'Condition report'}
      </button>
      {open &&
        (items === null ? (
          <p className="muted small">Loading…</p>
        ) : (
          <>
            <InspectionList items={items} />
            <InspectionForm bookingId={b.id} existing={items} canCharge={false} started={b.status === 'active' || b.status === 'completed'} onSaved={(i) => setItems((cur) => [...(cur ?? []).filter((x) => x.kind !== i.kind), i])} />
          </>
        ))}
    </div>
  );
}
