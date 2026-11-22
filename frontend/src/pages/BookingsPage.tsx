import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, ApiError } from '../api';
import { CarImage } from '../components/CarCard';
import { InspectionList } from '../components/Inspections';
import { StarInput, Stars } from '../components/Stars';
import StatusBadge from '../components/StatusBadge';
import type { Booking, Inspection } from '../types';
import { addDays, fmtDate, money } from '../utils';

export default function BookingsPage() {
  const justBooked = (useLocation().state as { justBooked?: boolean } | null)?.justBooked;
  const [items, setItems] = useState<Booking[] | null>(null);
  const [reviewed, setReviewed] = useState<Map<string, number>>(new Map());
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [open, setOpen] = useState('');

  useEffect(() => {
    Promise.all([api.myBookings(), api.myReviewedIds().catch(() => ({ items: [] }))])
      .then(([r, rv]) => {
        setItems(r.items);
        setReviewed(new Map(rv.items.map((x) => [x.bookingId, x.rating])));
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load bookings'));
  }, []);

  const replace = (b: Booking) => setItems((cur) => cur?.map((x) => (x.id === b.id ? b : x)) ?? null);

  const cancel = async (b: Booking) => {
    if (!window.confirm(`Cancel your booking for the ${b.car?.make} ${b.car?.model}?`)) return;
    setBusyId(b.id);
    setError('');
    try {
      const { booking } = await api.cancelBooking(b.id);
      replace(booking);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not cancel booking');
    } finally {
      setBusyId('');
    }
  };

  return (
    <>
      <div className="page-head">
        <h1>My bookings</h1>
      </div>
      {justBooked && <p className="alert success">Your booking has been received and is awaiting confirmation.</p>}
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {!items && !error && <p className="muted">Loading…</p>}
      {items?.length === 0 && (
        <div className="empty card">
          <h3>No bookings yet</h3>
          <p className="muted">
            <Link to="/cars">Browse cars</Link> and book your first trip.
          </p>
        </div>
      )}
      <div className="list">
        {items?.map((b) => {
          const isOpen = open === b.id;
          const balance = Math.max(0, b.due - b.paid);
          return (
            <article key={b.id} className="card booking">
              {b.car && <CarImage car={b.car} className="booking-img" />}
              <div className="booking-info">
                <div className="row between">
                  <h3>{b.car ? `${b.car.make} ${b.car.model}` : 'Car removed'}</h3>
                  <StatusBadge status={b.status} />
                </div>
                <p className="muted booking-dates">
                  {fmtDate(b.startDate)} to {fmtDate(b.endDate)} · {b.days} day{b.days > 1 ? 's' : ''}
                </p>
                {b.overdueDays > 0 && <p className="alert error small">This rental is {b.overdueDays} day{b.overdueDays > 1 ? 's' : ''} overdue. Late days are charged extra. Please return the car or request an extension.</p>}
                {b.extensionRequest && (
                  <p className="alert small">
                    Extension to {fmtDate(b.extensionRequest.newEndDate)} requested. We will confirm shortly.
                  </p>
                )}
                {b.withDriver && (
                  <p className="booking-driver">
                    {b.driver ? (
                      <>
                        Driver: <strong>{b.driver.name}</strong> · <a href={`tel:${b.driver.phone.replace(/\s/g, '')}`}>{b.driver.phone}</a>
                      </>
                    ) : (
                      'Driver requested. We will assign one before your trip.'
                    )}
                  </p>
                )}
                <div className="row between end">
                  <strong className="booking-total">
                    {money(b.due)}
                    {b.status !== 'cancelled' && <small className={`booking-pay ${b.paymentStatus}`}>{b.paymentStatus === 'paid' ? 'Paid in full' : b.paid > 0 ? `${money(b.paid)} paid · ${money(balance)} to pay` : 'Payment due'}</small>}
                  </strong>
                  <span className="row">
                    <button className="btn btn-outline btn-sm" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? '' : b.id)}>
                      {isOpen ? 'Hide details' : 'Details'}
                    </button>
                    {(b.status === 'pending' || b.status === 'confirmed') && (
                      <button className="btn btn-danger btn-sm" disabled={busyId === b.id} onClick={() => cancel(b)}>
                        {busyId === b.id ? 'Cancelling…' : 'Cancel booking'}
                      </button>
                    )}
                  </span>
                </div>
                {isOpen && <Details b={b} reviewed={reviewed.get(b.id)} onChanged={replace} onReviewed={(rating) => setReviewed((m) => new Map(m).set(b.id, rating))} />}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

function Details({ b, reviewed, onChanged, onReviewed }: { b: Booking; reviewed: number | undefined; onChanged: (b: Booking) => void; onReviewed: (rating: number) => void }) {
  const [insp, setInsp] = useState<Inspection[] | null>(null);
  useEffect(() => {
    if (b.status === 'pending' || b.status === 'cancelled') return;
    api
      .inspections(b.id)
      .then((r) => setInsp(r.items))
      .catch(() => setInsp([]));
  }, [b.id, b.status]);

  const canExtend = (b.status === 'confirmed' || b.status === 'active') && !b.extensionRequest;

  return (
    <div className="booking-details">
      <dl className="bill">
        <div>
          <dt>
            Car · {money(b.rate)} × {b.days} day{b.days > 1 ? 's' : ''}
          </dt>
          <dd>{money(b.rate * b.days)}</dd>
        </div>
        {b.driverFee > 0 && (
          <div>
            <dt>Driver</dt>
            <dd>{money(b.driverFee)}</dd>
          </div>
        )}
        {b.discount > 0 && (
          <div className="good">
            <dt>Promo {b.promoCode}</dt>
            <dd>−{money(b.discount)}</dd>
          </div>
        )}
        {b.lateFee > 0 && (
          <div className="bad">
            <dt>
              Late fee · {b.lateDays} day{b.lateDays > 1 ? 's' : ''} late
            </dt>
            <dd>{money(b.lateFee)}</dd>
          </div>
        )}
        <div className="total">
          <dt>Total</dt>
          <dd>{money(b.due)}</dd>
        </div>
        {b.deposit > 0 && (
          <div className="dep">
            <dt>Security deposit (refundable)</dt>
            <dd>
              {b.depositStatus === 'released' && b.depositRelease
                ? `${money(b.depositRelease.refunded)} returned${b.depositRelease.deducted > 0 ? `, ${money(b.depositRelease.deducted)} kept (${b.depositRelease.reason})` : ''}`
                : b.depositStatus === 'held'
                  ? `${money(b.depositHeld)} held`
                  : `${money(b.deposit)} due before pick-up`}
            </dd>
          </div>
        )}
      </dl>

      {canExtend && <ExtensionForm b={b} onChanged={onChanged} />}

      {insp && insp.length > 0 && (
        <section>
          <h4>Condition reports</h4>
          <InspectionList items={insp} />
        </section>
      )}

      {b.status === 'completed' && (reviewed ? <p className="review-done">You rated this rental <Stars value={reviewed} size={14} />. Thank you!</p> : <ReviewForm b={b} onDone={onReviewed} />)}
    </div>
  );
}

function ExtensionForm({ b, onChanged }: { b: Booking; onChanged: (b: Booking) => void }) {
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const extra = date ? Math.round((Date.parse(date) - Date.parse(b.endDate)) / 86_400_000) : 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { booking } = await api.requestExtension(b.id, { newEndDate: date, note });
      onChanged(booking);
    } catch (err) {
      setError(err instanceof ApiError ? err.full : 'Could not send the request');
      setBusy(false);
    }
  };

  return (
    <form className="ext-form" onSubmit={submit}>
      <h4>Need the car for longer?</h4>
      <div className="ext-row">
        <label>
          New return date
          <input type="date" required min={addDays(b.endDate, 1)} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label>
          Reason <span className="muted">(optional)</span>
          <input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button className="btn btn-sm" disabled={busy || !date}>
          {busy ? 'Sending…' : 'Request extension'}
        </button>
      </div>
      {extra > 0 && <p className="muted small">About {money(extra * (b.rate + b.driverRate))} for {extra} more day{extra > 1 ? 's' : ''}, if approved.</p>}
      {error && <p className="alert error small">{error}</p>}
    </form>
  );
}

function ReviewForm({ b, onDone }: { b: Booking; onDone: (rating: number) => void }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!rating) {
      setError('Choose a star rating first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.createReview(b.id, { rating, comment });
      onDone(rating);
    } catch (err) {
      setError(err instanceof ApiError ? err.full : 'Could not save your review');
      setBusy(false);
    }
  };

  return (
    <form className="review-form" onSubmit={submit}>
      <h4>How was your {b.car?.make} {b.car?.model}?</h4>
      <StarInput value={rating} onChange={setRating} />
      <textarea rows={3} maxLength={500} placeholder="Tell other renters what to expect (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
      {error && <p className="alert error small">{error}</p>}
      <button className="btn btn-sm" disabled={busy}>
        {busy ? 'Sending…' : 'Post review'}
      </button>
    </form>
  );
}
