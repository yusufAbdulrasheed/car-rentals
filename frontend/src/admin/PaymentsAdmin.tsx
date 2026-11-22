import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api';
import Icon from '../components/Icon';
import type { Booking, Payment } from '../types';
import { cap, fmtDate, money } from '../utils';
import PaymentModal from './PaymentModal';
import { Avatar, downloadCsv, Empty, Modal, Pill, useToast } from './ui';

const METHOD: Record<Payment['method'], string> = { card: 'Card', transfer: 'Bank transfer', cash: 'Cash' };
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function PaymentsAdmin() {
  const toast = useToast();
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [paying, setPaying] = useState<Booking | null>(null);
  const [refunding, setRefunding] = useState<Payment | null>(null);

  const load = useCallback(() => {
    Promise.all([api.payments(), api.allBookings()])
      .then(([p, b]) => {
        setPayments(p.items);
        setBookings(b.items);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load payments'));
  }, []);
  useEffect(load, [load]);

  const awaiting = useMemo(() => bookings.filter((b) => b.status !== 'cancelled' && b.paid < b.due), [bookings]);
  // a security deposit is the customer's money until it is kept, so it is shown on its own
  const earned = payments?.filter((p) => p.kind !== 'deposit') ?? [];
  const collected = earned.filter((p) => p.status === 'paid').reduce((s, p) => s + p.amount, 0);
  const refunded = earned.filter((p) => p.status === 'refunded').reduce((s, p) => s + p.amount, 0);
  const heldNow = payments?.filter((p) => p.kind === 'deposit' && p.status === 'paid').reduce((s, p) => s + p.amount, 0) ?? 0;
  const due = awaiting.reduce((s, b) => s + (b.due - b.paid), 0);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (payments ?? []).filter((p) => !needle || `${p.reference} ${p.user?.name} ${p.user?.email} ${p.car?.make} ${p.car?.model}`.toLowerCase().includes(needle));
  }, [payments, q]);

  const refund = async (p: Payment) => {
    setRefunding(null);
    try {
      await api.refundPayment(p.id);
      toast('Payment marked as refunded');
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Refund failed');
    }
  };

  const exportCsv = () =>
    downloadCsv('payments.csv', [
      ['Reference', 'Date', 'Customer', 'Car', 'Method', 'Amount (NGN)', 'Status', 'Note'],
      ...shown.map((p) => [p.reference, p.createdAt.slice(0, 10), p.user?.name ?? '', p.car ? `${p.car.make} ${p.car.model}` : '', p.method, p.amount, p.status, p.note]),
    ]);

  return (
    <>
      {error && <p className="a-alert">{error}</p>}
      <div className="a-stats a-stats-3">
        <div className="a-card a-stat a-stat-hero">
          <span className="a-stat-icon">
            <Icon name="wallet" size={20} />
          </span>
          <p>Collected</p>
          <strong>{money(collected)}</strong>
          <small>{earned.filter((p) => p.status === 'paid').length} payments{heldNow > 0 ? ` · ${money(heldNow)} deposits held on top` : ''}</small>
        </div>
        <div className="a-card a-stat">
          <span className="a-stat-icon">
            <Icon name="tag" size={20} />
          </span>
          <p>Waiting to be paid</p>
          <strong>{money(due)}</strong>
          <small>
            {awaiting.length} open booking{awaiting.length === 1 ? '' : 's'}
          </small>
        </div>
        <div className="a-card a-stat">
          <span className="a-stat-icon">
            <Icon name="undo" size={20} />
          </span>
          <p>Refunded</p>
          <strong>{money(refunded)}</strong>
          <small>not counted in revenue</small>
        </div>
      </div>

      {awaiting.length > 0 && (
        <section className="a-card">
          <div className="a-card-head">
            <div>
              <h2>Waiting for payment</h2>
              <p>Bookings with a balance still to collect</p>
            </div>
          </div>
          <ul className="a-due">
            {awaiting.slice(0, 6).map((b) => (
              <li key={b.id}>
                <Avatar name={b.user?.name ?? '?'} size={36} />
                <span>
                  <strong>{b.user?.name}</strong>
                  <small>
                    {b.car?.make} {b.car?.model} · {fmtDate(b.startDate)}
                  </small>
                </span>
                <b>{money(b.due - b.paid)}</b>
                <button className="a-btn a-btn-sm" onClick={() => setPaying(b)}>
                  Record payment
                </button>
              </li>
            ))}
          </ul>
          {awaiting.length > 6 && <p className="a-muted a-note">and {awaiting.length - 6} more on the Bookings page</p>}
        </section>
      )}

      <div className="a-toolbar">
        <h2 className="a-h2">Payment history</h2>
        <div className="a-tools-right">
          <label className="a-search">
            <Icon name="search" size={16} />
            <input type="search" placeholder="Search reference or customer" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search payments" />
          </label>
          <button className="a-btn a-btn-ghost" onClick={exportCsv} disabled={shown.length === 0}>
            <Icon name="download" size={16} /> Export
          </button>
        </div>
      </div>
      {!payments && !error && <p className="a-muted">Loading…</p>}
      {payments && (
        <section className="a-card a-flush">
          {shown.length === 0 ? (
            <Empty title={payments.length === 0 ? 'No payments recorded' : 'Nothing matches'} text={payments.length === 0 ? 'Use "Record payment" on a booking when money comes in.' : undefined} />
          ) : (
            <div className="a-table-wrap">
              <table className="a-table">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Customer</th>
                    <th>Car</th>
                    <th>Method</th>
                    <th className="num">Amount</th>
                    <th>Status</th>
                    <th className="end">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((p) => (
                    <tr key={p.id}>
                      <td data-label="Reference">
                        <strong className="a-mono">{p.reference}</strong>
                        <small>{when(p.createdAt)}</small>
                      </td>
                      <td data-label="Customer">
                        <strong>{p.user?.name ?? '—'}</strong>
                        <small>{p.user?.email}</small>
                      </td>
                      <td data-label="Car">{p.car ? `${p.car.make} ${p.car.model}` : '—'}</td>
                      <td data-label="Method">
                        {METHOD[p.method]}
                        {p.note && <small>{p.note}</small>}
                      </td>
                      <td data-label="Amount" className="num">
                        {money(p.amount)}
                      </td>
                      <td data-label="Status">
                        <Pill tone={p.status === 'paid' ? 'green' : 'gray'}>{cap(p.status)}</Pill>
                        {p.kind !== 'rental' && <small>{p.kind === 'deposit' ? 'Deposit' : 'Kept from deposit'}</small>}
                      </td>
                      <td data-label="Action" className="end">
                        {p.status === 'paid' ? (
                          <button className="a-btn a-btn-sm a-btn-ghost" onClick={() => setRefunding(p)}>
                            Refund
                          </button>
                        ) : (
                          <span className="a-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {paying && (
        <PaymentModal
          booking={paying}
          onClose={() => setPaying(null)}
          onSaved={() => {
            setPaying(null);
            load();
          }}
        />
      )}
      {refunding && (
        <Modal title="Refund this payment?" onClose={() => setRefunding(null)}>
          <div className="a-form">
            <p>
              {money(refunding.amount)} from {refunding.user?.name} ({refunding.reference}) will be marked as refunded and taken out of your revenue. This only updates your records. Send the money back to the customer yourself.
            </p>
            <div className="a-actions">
              <button className="a-btn a-btn-ghost" onClick={() => setRefunding(null)}>
                Keep payment
              </button>
              <button className="a-btn a-btn-danger" onClick={() => void refund(refunding)}>
                Mark as refunded
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
