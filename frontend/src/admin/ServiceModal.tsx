import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import type { Car, Maintenance } from '../types';
import { addDays, fmtDate, money, todayLocal } from '../utils';
import { Modal, useToast } from './ui';

const REASONS = ['Scheduled service', 'Repairs', 'Tyres and brakes', 'Insurance or roadworthiness check', 'Cleaning and detailing'];
const MAINT_TYPES: { value: Maintenance['type']; label: string }[] = [
  { value: 'routine', label: 'Routine service' },
  { value: 'repair', label: 'Repair' },
  { value: 'inspection', label: 'Inspection' },
  { value: 'tires', label: 'Tyres' },
  { value: 'other', label: 'Other' },
];

type Tab = 'dates' | 'records';

/** Take a car off the road for some dates, and log maintenance history. */
export default function ServiceModal({ car, onClose, onChanged }: { car: Car; onClose: () => void; onChanged: (c: Car) => void }) {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('dates');
  const [start, setStart] = useState(todayLocal());
  const [end, setEnd] = useState(addDays(todayLocal(), 2));
  const [reason, setReason] = useState(REASONS[0]!);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const today = todayLocal();
  const upcoming = car.blocks.filter((b) => b.endDate > today);

  // ---- maintenance records ----
  const [records, setRecords] = useState<Maintenance[] | null>(null);
  const [recError, setRecError] = useState('');
  const [recBusy, setRecBusy] = useState(false);
  const [mDate, setMDate] = useState(todayLocal());
  const [mType, setMType] = useState<Maintenance['type']>('routine');
  const [mOdometer, setMOdometer] = useState('');
  const [mCost, setMCost] = useState('');
  const [mDescription, setMDescription] = useState('');
  const [mPerformedBy, setMPerformedBy] = useState('In-house');

  useEffect(() => {
    if (tab !== 'records' || records) return;
    api
      .maintenance(car.id)
      .then((r) => setRecords(r.items))
      .catch(() => setRecError('Could not load maintenance records'));
  }, [tab, car.id, records]);

  const loadRecords = async () => {
    setRecError('');
    try {
      const r = await api.maintenance(car.id);
      setRecords(r.items);
    } catch {
      setRecError('Could not load maintenance records');
    }
  };

  const createRecord = async (e: FormEvent) => {
    e.preventDefault();
    setRecError('');
    setRecBusy(true);
    try {
      const payload: Omit<Maintenance, 'id' | 'createdAt'> = {
        carId: car.id,
        date: mDate,
        odometer: mOdometer ? Number(mOdometer) : 0,
        type: mType,
        description: mDescription,
        cost: mCost ? Number(mCost) : 0,
        performedBy: mPerformedBy || 'system',
      };
      await api.createMaintenance(payload);
      toast('Maintenance logged');
      setMDescription('');
      setMCost('');
      setMOdometer('');
      await loadRecords();
    } catch (err) {
      setRecError(err instanceof ApiError ? err.full : 'Could not log maintenance');
    } finally {
      setRecBusy(false);
    }
  };

  const removeRecord = async (id: string) => {
    setRecError('');
    try {
      await api.deleteMaintenance(id);
      toast('Record removed');
      await loadRecords();
    } catch (err) {
      setRecError(err instanceof ApiError ? err.full : 'Could not remove record');
    }
  };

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
    <Modal title={`${car.make} ${car.model}`} onClose={onClose}>
      <div className="a-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'dates'}
          className={tab === 'dates' ? 'active' : ''}
          onClick={() => setTab('dates')}
        >
          Service dates
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'records'}
          className={tab === 'records' ? 'active' : ''}
          onClick={() => setTab('records')}
        >
          Maintenance records
        </button>
      </div>

      {tab === 'dates' ? (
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
      ) : (
        <div className="a-form">
          {recError && <p className="a-alert" role="alert">{recError}</p>}
          {records === null ? (
            !recError ? <p className="a-muted">Loading records…</p> : null
          ) : records.length === 0 ? (
            <p className="a-muted">No maintenance logged yet for this car.</p>
          ) : (
            <ul className="a-blocks">
              {records.map((r) => (
                <li key={r.id}>
                  <span>
                    <strong>
                      {MAINT_TYPES.find((t) => t.value === r.type)?.label ?? r.type} — {fmtDate(r.date)}
                    </strong>
                    <small>
                      {r.odometer ? `${r.odometer.toLocaleString()} km · ` : ''}
                      {money(r.cost)} · {r.performedBy}
                      {r.description ? ` — ${r.description}` : ''}
                    </small>
                  </span>
                  <button className="a-btn a-btn-sm a-btn-text-danger" onClick={() => removeRecord(r.id)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form className="a-form a-inset" onSubmit={createRecord}>
            <p className="a-muted"><strong>Log maintenance</strong></p>
            <div className="a-two">
              <label>
                Date
                <input type="date" required max={today} value={mDate} onChange={(e) => setMDate(e.target.value)} />
              </label>
              <label>
                Type
                <select value={mType} onChange={(e) => setMType(e.target.value as Maintenance['type'])}>
                  {MAINT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="a-two">
              <label>
                Odometer (km)
                <input type="number" min={0} step={1} value={mOdometer} onChange={(e) => setMOdometer(e.target.value)} placeholder="e.g. 45200" inputMode="numeric" />
              </label>
              <label>
                Cost
                <input type="number" min={0} step="0.01" value={mCost} onChange={(e) => setMCost(e.target.value)} placeholder="0" inputMode="decimal" />
              </label>
            </div>
            <label>
              Description
              <input value={mDescription} onChange={(e) => setMDescription(e.target.value)} placeholder="e.g. Oil change and filter" />
            </label>
            <label>
              Performed by
              <input value={mPerformedBy} onChange={(e) => setMPerformedBy(e.target.value)} placeholder="In-house / garage name" />
            </label>
            <div className="a-actions">
              <button type="button" className="a-btn a-btn-ghost" onClick={onClose}>
                Close
              </button>
              <button className="a-btn" disabled={recBusy}>
                {recBusy ? 'Logging…' : 'Log maintenance'}
              </button>
            </div>
          </form>
        </div>
      )}
    </Modal>
  );
}
