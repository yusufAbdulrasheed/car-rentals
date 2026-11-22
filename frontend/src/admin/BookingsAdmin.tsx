import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import Icon from '../components/Icon';
import type { Booking, BookingStatus } from '../types';
import { cap, fmtDate, money } from '../utils';
import BookingDrawer from './BookingDrawer';
import { Avatar, downloadCsv, Empty, Pill, PAY_LABEL, PAY_TONE, STATUS_TONE, Thumb, useToast } from './ui';

// The one sensible next step for each status. Everything else lives in the booking drawer.
const ADVANCE: Partial<Record<BookingStatus, { to: BookingStatus; label: string }>> = {
  pending: { to: 'confirmed', label: 'Confirm' },
  confirmed: { to: 'active', label: 'Hand over' },
  active: { to: 'completed', label: 'Mark returned' },
};

type View = 'all' | BookingStatus | 'overdue' | 'extension';
const VIEWS: { key: View; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'active', label: 'Active' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'extension', label: 'Extension requests' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
];

export default function BookingsAdmin() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<Booking[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(params.get('open') ?? '');

  const raw = params.get('status');
  const filter: View = VIEWS.some((v) => v.key === raw) ? (raw as View) : 'all';
  const setFilter = (f: string) => setParams(f === 'all' ? {} : { status: f }, { replace: true });

  const load = useCallback(() => {
    api
      .allBookings()
      .then((r) => setItems(r.items))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load bookings'));
  }, []);
  useEffect(load, [load]);

  const matches = (b: Booking, v: View) => (v === 'all' ? true : v === 'overdue' ? b.overdueDays > 0 : v === 'extension' ? !!b.extensionRequest && (b.status === 'confirmed' || b.status === 'active') : b.status === v);
  const counts = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v.key, items?.filter((b) => matches(b, v.key)).length ?? 0])) as Record<View, number>, [items]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (items ?? []).filter((b) => {
      if (!matches(b, filter)) return false;
      if (!needle) return true;
      return `${b.user?.name} ${b.user?.email} ${b.car?.make} ${b.car?.model} ${b.driver?.name ?? ''}`.toLowerCase().includes(needle);
    });
  }, [items, filter, q]);

  const change = async (b: Booking, status: BookingStatus) => {
    setError('');
    const { booking } = await api.setBookingStatus(b.id, status);
    setItems((cur) => cur?.map((x) => (x.id === b.id ? booking : x)) ?? null);
    toast(`Booking ${status === 'active' ? 'handed over' : status}`);
    load(); // the late fee, deposit and payment picture can change with the status
  };

  const quick = async (b: Booking, status: BookingStatus) => {
    try {
      await change(b, status);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Update failed');
    }
  };

  const open = items?.find((b) => b.id === openId);

  const exportCsv = () =>
    downloadCsv('bookings.csv', [
      ['Customer', 'Email', 'Phone', 'Car', 'Driver', 'Pick-up', 'Return', 'Days', 'Promo', 'Discount (NGN)', 'Late fee (NGN)', 'Total owed (NGN)', 'Paid (NGN)', 'Deposit held (NGN)', 'Payment', 'Status', 'Booked on'],
      ...shown.map((b) => [
        b.user?.name ?? '',
        b.user?.email ?? '',
        b.user?.phone ?? '',
        b.car ? `${b.car.make} ${b.car.model}` : '',
        b.driver?.name ?? '',
        b.startDate,
        b.endDate,
        b.days,
        b.promoCode,
        b.discount,
        b.lateFee,
        b.due,
        b.paid,
        b.depositHeld,
        PAY_LABEL[b.paymentStatus],
        b.status,
        b.createdAt.slice(0, 10),
      ]),
    ]);

  return (
    <>
      <div className="a-toolbar">
        <div className="a-seg scroll" role="tablist" aria-label="Filter bookings">
          {VIEWS.map((v) => (
            <button key={v.key} role="tab" aria-selected={filter === v.key} className={filter === v.key ? 'on' : ''} onClick={() => setFilter(v.key)}>
              {v.label} <span className="a-count">{counts[v.key]}</span>
            </button>
          ))}
        </div>
        <div className="a-tools-right">
          <label className="a-search">
            <Icon name="search" size={16} />
            <input type="search" placeholder="Search customer, car or driver" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search bookings" />
          </label>
          <button className="a-btn a-btn-ghost" onClick={exportCsv} disabled={shown.length === 0}>
            <Icon name="download" size={16} /> Export
          </button>
        </div>
      </div>

      {error && <p className="a-alert">{error}</p>}
      {!items && !error && <p className="a-muted">Loading…</p>}
      {items && (
        <section className="a-card a-flush">
          {shown.length === 0 ? (
            <Empty title={items.length === 0 ? 'No bookings yet' : 'Nothing matches'} text={items.length === 0 ? 'Bookings appear here as soon as customers reserve a car.' : 'Try another view or search term.'} />
          ) : (
            <div className="a-table-wrap">
              <table className="a-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Car</th>
                    <th>Dates</th>
                    <th className="num">Total</th>
                    <th>Payment</th>
                    <th>Status</th>
                    <th className="end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((b) => {
                    const next = ADVANCE[b.status];
                    return (
                      <tr key={b.id} className="a-click" onClick={() => setOpenId(b.id)}>
                        <td data-label="Customer">
                          <span className="a-who">
                            <Avatar name={b.user?.name ?? '?'} size={34} />
                            <span>
                              <strong>{b.user?.name ?? '—'}</strong>
                              <small>{b.user?.email}</small>
                            </span>
                          </span>
                        </td>
                        <td data-label="Car">
                          <span className="a-who">
                            {b.car && <Thumb src={b.car.imageUrl} alt="" />}
                            <span>
                              <strong>{b.car ? `${b.car.make} ${b.car.model}` : '—'}</strong>
                              <small>{b.car && cap(b.car.category)}</small>
                              {b.driver ? (
                                <small className="a-drv">
                                  <Icon name="wheel" size={12} /> {b.driver.name}
                                </small>
                              ) : (
                                b.withDriver &&
                                (b.status === 'pending' || b.status === 'confirmed' || b.status === 'active') && (
                                  <small className="a-drv need">
                                    <Icon name="wheel" size={12} /> Driver requested
                                  </small>
                                )
                              )}
                            </span>
                          </span>
                        </td>
                        <td data-label="Dates" className="a-nowrap">
                          {fmtDate(b.startDate)} – {fmtDate(b.endDate)}
                          <small>
                            {b.days} day{b.days > 1 ? 's' : ''}
                          </small>
                        </td>
                        <td data-label="Total" className="num">
                          {money(b.due)}
                          {b.paid > 0 && b.paid < b.due && <small>{money(b.paid)} paid</small>}
                          {b.lateFee > 0 && <small className="a-late">incl. {money(b.lateFee)} late fee</small>}
                        </td>
                        <td data-label="Payment">
                          <Pill tone={PAY_TONE[b.paymentStatus]}>{PAY_LABEL[b.paymentStatus]}</Pill>
                          {b.depositStatus === 'held' && <small>Deposit held</small>}
                          {b.depositStatus === 'pending' && b.status !== 'cancelled' && b.status !== 'pending' && <small className="a-late">Deposit due</small>}
                        </td>
                        <td data-label="Status">
                          <Pill tone={STATUS_TONE[b.status]}>{cap(b.status)}</Pill>
                          {b.overdueDays > 0 && <small className="a-late">{b.overdueDays}d overdue</small>}
                          {b.extensionRequest && (b.status === 'confirmed' || b.status === 'active') && <small className="a-drv need">Wants to extend</small>}
                        </td>
                        <td data-label="Actions" className="end" onClick={(e) => e.stopPropagation()}>
                          <span className="a-row-actions">
                            {next && (
                              <button className="a-btn a-btn-sm" onClick={() => quick(b, next.to)}>
                                {next.label}
                              </button>
                            )}
                            <button className="a-btn a-btn-sm a-btn-ghost" onClick={() => setOpenId(b.id)}>
                              Manage
                            </button>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {open && <BookingDrawer booking={open} onClose={() => setOpenId('')} onChanged={load} onStatus={change} />}
    </>
  );
}
