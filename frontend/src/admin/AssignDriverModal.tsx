import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import type { Booking, Driver } from '../types';
import { fmtDate } from '../utils';
import { Avatar, Modal, Pill, useToast } from './ui';

/** Whether this driver is clear for the booking's dates, judged from the drivers' own open jobs. */
export default function AssignDriverModal({ booking, onClose, onSaved }: { booking: Booking; onClose: () => void; onSaved: (b: Booking) => void }) {
  const toast = useToast();
  const [drivers, setDrivers] = useState<Driver[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    api
      .drivers()
      .then((r) => setDrivers(r.items.filter((d) => d.active)))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load drivers'));
  }, []);

  const pick = async (driverId: string | null) => {
    setBusy(driverId ?? 'none');
    setError('');
    try {
      const { booking: b } = await api.assignDriver(booking.id, driverId);
      toast(driverId ? `${b.driver?.name} assigned` : 'Driver removed from this booking');
      onSaved(b);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not assign the driver');
      setBusy('');
    }
  };

  return (
    <Modal title="Assign a driver" onClose={onClose}>
      <div className="a-form">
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
            <dt>Dates</dt>
            <dd>
              {fmtDate(booking.startDate)} – {fmtDate(booking.endDate)}
            </dd>
          </div>
          <div>
            <dt>Customer asked for a driver</dt>
            <dd>{booking.withDriver ? 'Yes' : 'No'}</dd>
          </div>
        </dl>

        {error && <p className="a-alert">{error}</p>}
        {!drivers && !error && <p className="a-muted">Loading drivers…</p>}
        {drivers && drivers.length === 0 && <p className="a-muted">You have no active drivers. Add one on the Drivers page first.</p>}

        <ul className="a-pick">
          {drivers?.map((d) => {
            const mine = booking.driverId === d.id;
            return (
              <li key={d.id}>
                <Avatar name={d.name} size={38} />
                <span>
                  <strong>{d.name}</strong>
                  <small>
                    {d.phone} · {d.upcoming} open job{d.upcoming === 1 ? '' : 's'}
                  </small>
                </span>
                {mine ? (
                  <Pill tone="green">Assigned</Pill>
                ) : (
                  <button className="a-btn a-btn-sm" disabled={!!busy} onClick={() => pick(d.id)}>
                    {busy === d.id ? 'Assigning…' : 'Assign'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <p className="a-hint">A driver can't be given two bookings that overlap, and their licence must still be valid on the return date.</p>

        <div className="a-actions">
          {booking.driverId && (
            <button className="a-btn a-btn-text-danger" style={{ marginRight: 'auto' }} disabled={!!busy} onClick={() => pick(null)}>
              Remove driver
            </button>
          )}
          <button className="a-btn a-btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}
