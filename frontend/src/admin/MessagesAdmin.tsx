import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import type { MessageLog } from '../types';
import { Empty, Pill } from './ui';

const EVENT: Record<string, string> = {
  booking_created: 'New booking',
  booking_confirmed: 'Booking confirmed',
  booking_cancelled: 'Booking cancelled',
  trip_started: 'Rental started',
  trip_completed: 'Rental finished',
  driver_assigned: 'Driver assigned',
  payment_received: 'Payment received',
  extension_requested: 'Extension requested',
  extension_approved: 'Extension approved',
  extension_declined: 'Extension declined',
  pickup_reminder: 'Pick-up reminder',
  overdue: 'Overdue car',
  deposit_released: 'Deposit settled',
};

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Everything the system emailed or texted, so staff can see what a customer was told. */
export default function MessagesAdmin() {
  const [items, setItems] = useState<MessageLog[] | null>(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState('');

  useEffect(() => {
    api
      .messages()
      .then((r) => setItems(r.items))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load messages'));
  }, []);

  const notSent = items?.filter((m) => m.status === 'logged').length ?? 0;
  const failed = items?.filter((m) => m.status === 'failed').length ?? 0;

  return (
    <>
      {notSent > 0 && (
        <p className="a-notice">
          {notSent} message{notSent > 1 ? 's were' : ' was'} only logged, not delivered, because email or SMS is not set up on the server. Add the SMTP and Twilio settings to the server's <code>.env</code> to send them for real.
        </p>
      )}
      {failed > 0 && <p className="a-alert">{failed} message{failed > 1 ? 's' : ''} failed to send. Open them to see why.</p>}
      {error && <p className="a-alert">{error}</p>}
      {!items && !error && <p className="a-muted">Loading…</p>}
      {items && (
        <section className="a-card a-flush">
          {items.length === 0 ? (
            <Empty title="No messages yet" text="Booking confirmations, driver assignments, reminders and alerts will be listed here." />
          ) : (
            <div className="a-table-wrap">
              <table className="a-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Event</th>
                    <th>To</th>
                    <th>Channel</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((m) => (
                    <FragmentRow key={m.id} m={m} open={openId === m.id} onToggle={() => setOpenId(openId === m.id ? '' : m.id)} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  );
}

function FragmentRow({ m, open, onToggle }: { m: MessageLog; open: boolean; onToggle: () => void }) {
  return (
    <>
      <tr className="a-click" onClick={onToggle} aria-expanded={open}>
        <td data-label="When" className="a-nowrap">
          {when(m.createdAt)}
        </td>
        <td data-label="Event">
          <strong>{EVENT[m.event] ?? m.event}</strong>
          {m.subject && <small>{m.subject}</small>}
        </td>
        <td data-label="To">{m.to}</td>
        <td data-label="Channel">
          <Pill tone={m.channel === 'sms' ? 'amber' : 'blue'}>{m.channel === 'sms' ? 'SMS' : 'Email'}</Pill>
        </td>
        <td data-label="Status">
          <Pill tone={m.status === 'sent' ? 'green' : m.status === 'failed' ? 'red' : 'gray'}>{m.status === 'sent' ? 'Sent' : m.status === 'failed' ? 'Failed' : 'Logged only'}</Pill>
        </td>
      </tr>
      {open && (
        <tr className="a-msg-body">
          <td colSpan={5}>
            <pre>{m.body}</pre>
            {m.error && <p className="a-alert">{m.error}</p>}
          </td>
        </tr>
      )}
    </>
  );
}
