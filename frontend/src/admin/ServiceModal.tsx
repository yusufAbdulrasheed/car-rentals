import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import type { Car } from '../types';
import { addDays, fmtDate, todayLocal } from '../utils';
import { Modal, useToast } from './ui';

const REASONS = ['Scheduled service', 'Repairs', 'Tyres and brakes', 'Insurance or roadworthiness check', 'Cleaning and detailing'];

/** Take a car off the road for some dates. It can't be booked for them, and nothing is hidden from the site otherwise. */
export default function ServiceModal({ car, onClose, onChanged }: { car: Car; onClose: () => void; onChanged: (c: Car) => void }) {
  const toast = useToast();
  const [start, setStart] = useState(todayLocal());
  const [end, setEnd] = useState(addDays(todayLocal(), 2));
  const [reason, setReason] = useState(REASONS[0]!);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const today = todayLocal();
  const upcoming = car.blocks.filter((b) => b.endDate > today);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { car: c } = await api.addBlock(car.id, { startDate: start, endDate: end, reason });
      toast('Service dates saved');
      onChanged(c);
    } catch (err) {
      setError(err instanceof ApiError ? err.full : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setError('');
    try {
      const { car: c } = await api.removeBlock(car.id, id);
      toast('Service dates removed');
      onChanged(c);
    } catch (err) {
      setError(err instanceof ApiError ? err.full : 'Could not remove');
    }
  };

  return (
    <Modal title={`Service: ${car.make} ${car.model}`} onClose={onClose}>
      <div className="a-form">
        {upcoming.length > 0 ? (
          <ul className="a-blocks">
            {upcoming.map((b) => (
              <li key={b.id}>
                <span>
                  <strong>{b.reason}</strong>
                  <small>
                    {fmtDate(b.startDate)} – {fmtDate(b.endDate)}
                  </small>
                </span>
                <button className="a-btn a-btn-sm a-btn-text-danger" onClick={() => remove(b.id)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="a-muted">Nothing scheduled. Add the dates this car will be in the workshop and customers won't be able to book them.</p>
        )}

        <form className="a-form a-inset" onSubmit={add}>
          <div className="a-two">
            <label>
              From
              <input type="date" required min={today} value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label>
              Back on the road
              <input type="date" required min={start ? addDays(start, 1) : today} value={end} onChange={(e) => setEnd(e.target.value)} />
            </label>
          </div>
          <label>
            Reason
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              {REASONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          {error && <p className="a-alert">{error}</p>}
          <div className="a-actions">
            <button type="button" className="a-btn a-btn-ghost" onClick={onClose}>
              Close
            </button>
            <button className="a-btn" disabled={busy}>
              {busy ? 'Saving…' : 'Add service dates'}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
