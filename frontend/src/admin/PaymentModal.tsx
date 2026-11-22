import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { PAYMENT_METHODS, type Booking, type PaymentMethod } from '../types';
import { cap, money } from '../utils';
import { Modal, useToast } from './ui';

const round2 = (n: number) => Math.round(n * 100) / 100;

export default function PaymentModal({ booking, kind: startKind = 'rental', onClose, onSaved }: { booking: Booking; kind?: 'rental' | 'deposit'; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [kind, setKind] = useState<'rental' | 'deposit'>(startKind);
  const rentalDue = round2(booking.due - booking.paid);
  const depositDue = booking.depositRelease ? 0 : round2(booking.deposit - booking.depositHeld);
  const due = kind === 'deposit' ? depositDue : rentalDue;
  const [amount, setAmount] = useState(String(due));
  const [method, setMethod] = useState<PaymentMethod>('transfer');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const switchKind = (k: 'rental' | 'deposit') => {
    setKind(k);
    setAmount(String(k === 'deposit' ? depositDue : rentalDue));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.recordPayment(booking.id, { amount: Number(amount), method, note, kind });
      toast(kind === 'deposit' ? 'Deposit recorded' : 'Payment recorded');
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.full : 'Could not record the payment');
      setBusy(false);
    }
  };

  const canPickKind = rentalDue > 0 && depositDue > 0;

  return (
    <Modal title={kind === 'deposit' ? 'Record a deposit' : 'Record a payment'} onClose={onClose}>
      <form className="a-form" onSubmit={submit}>
        <dl className="a-summary">
          <div>
            <dt>Customer</dt>
            <dd>{booking.user?.name}</dd>
          </div>
          <div>
            <dt>Car</dt>
            <dd>{booking.car ? `${booking.car.make} ${booking.car.model}` : '—'}</dd>
          </div>
          <div>
            <dt>Amount owed{booking.lateFee > 0 ? ' (incl. late fee)' : ''}</dt>
            <dd>{money(booking.due)}</dd>
          </div>
          <div>
            <dt>Paid so far</dt>
            <dd>{money(booking.paid)}</dd>
          </div>
          {booking.deposit > 0 && (
            <div>
              <dt>Deposit required</dt>
              <dd>{money(booking.deposit)}</dd>
            </div>
          )}
          {booking.deposit > 0 && (
            <div>
              <dt>Deposit held</dt>
              <dd>{money(booking.depositHeld)}</dd>
            </div>
          )}
        </dl>
        {canPickKind && (
          <div className="a-field">
            <span>This payment is for</span>
            <div className="a-seg wide" role="radiogroup" aria-label="Payment type">
              <button type="button" role="radio" aria-checked={kind === 'rental'} className={kind === 'rental' ? 'on' : ''} onClick={() => switchKind('rental')}>
                The rental
              </button>
              <button type="button" role="radio" aria-checked={kind === 'deposit'} className={kind === 'deposit' ? 'on' : ''} onClick={() => switchKind('deposit')}>
                Security deposit
              </button>
            </div>
          </div>
        )}
        <label>
          Amount received (₦)
          <input type="number" required min={1} max={due} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
          <small>
            {kind === 'deposit' ? 'Deposit still due' : 'Balance due'}: {money(due)}
          </small>
        </label>
        <div className="a-field">
          <span>Paid by</span>
          <div className="a-seg wide" role="radiogroup" aria-label="Payment method">
            {PAYMENT_METHODS.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={method === m} className={method === m ? 'on' : ''} onClick={() => setMethod(m)}>
                {m === 'transfer' ? 'Bank transfer' : cap(m)}
              </button>
            ))}
          </div>
        </div>
        <label>
          Note <span className="a-opt">(optional)</span>
          <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. transfer ref from the customer's bank" />
        </label>
        {error && <p className="a-alert">{error}</p>}
        <div className="a-actions">
          <button type="button" className="a-btn a-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="a-btn" disabled={busy || due <= 0}>
            {busy ? 'Saving…' : kind === 'deposit' ? 'Save deposit' : 'Save payment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
