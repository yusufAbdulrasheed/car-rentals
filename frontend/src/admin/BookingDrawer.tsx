import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { InspectionForm, InspectionList } from '../components/Inspections';
import type { Booking, BookingStatus, Inspection } from '../types';
import { addDays, cap, fmtDate, money } from '../utils';
import AssignDriverModal from './AssignDriverModal';
import PaymentModal from './PaymentModal';
import { Avatar, Modal, Pill, PAY_LABEL, PAY_TONE, STATUS_TONE, useToast } from './ui';

const ADVANCE: Partial<Record<BookingStatus, { to: BookingStatus; label: string }>> = {
  pending: { to: 'confirmed', label: 'Confirm booking' },
  confirmed: { to: 'active', label: 'Hand over the car' },
  active: { to: 'completed', label: 'Mark as returned' },
};

export default function BookingDrawer({ booking: b, onClose, onChanged, onStatus }: { booking: Booking; onClose: () => void; onChanged: () => void; onStatus: (b: Booking, s: BookingStatus) => Promise<void> }) {
  const toast = useToast();
  const [paying, setPaying] = useState<'rental' | 'deposit' | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [insp, setInsp] = useState<Inspection[] | null>(null);
  const [addingReport, setAddingReport] = useState(false);
  const [error, setError] = useState('');
  const [lateX, setLateX] = useState(1.5);

  useEffect(() => {
    api
      .config()
      .then((c) => setLateX(c.lateFeeMultiplier))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (b.status === 'pending' || b.status === 'cancelled') {
      setInsp([]);
      return;
    }
    api
      .inspections(b.id)
      .then((r) => setInsp(r.items))
      .catch(() => setInsp([]));
  }, [b.id, b.status]);

  const balance = Math.max(0, Math.round((b.due - b.paid) * 100) / 100);
  const open = b.status !== 'cancelled' && b.status !== 'completed';
  const next = ADVANCE[b.status];

  return (
    <Modal title="Booking" onClose={onClose} side>
      <div className="a-form a-drawer">
        {error && <p className="a-alert">{error}</p>}

        <section className="a-d-head">
          <Avatar name={b.user?.name ?? '?'} size={46} />
          <div>
            <strong>{b.user?.name}</strong>
            <small>
              {b.user?.email}
              {b.user?.phone && (
                <>
                  {' · '}
                  <a href={`tel:${b.user.phone.replace(/\s/g, '')}`}>{b.user.phone}</a>
                </>
              )}
            </small>
          </div>
          <Pill tone={STATUS_TONE[b.status]}>{cap(b.status)}</Pill>
        </section>

        <dl className="a-summary">
          <div>
            <dt>Car</dt>
            <dd>{b.car ? `${b.car.make} ${b.car.model}` : '—'}</dd>
          </div>
          <div>
            <dt>Dates</dt>
            <dd>
              {fmtDate(b.startDate)} – {fmtDate(b.endDate)}
              <small>
                {b.days} day{b.days > 1 ? 's' : ''}
                {b.returnedOn && ` · returned ${fmtDate(b.returnedOn)}`}
              </small>
            </dd>
          </div>
        </dl>

        {b.overdueDays > 0 && (
          <p className="a-alert">
            This car is {b.overdueDays} day{b.overdueDays > 1 ? 's' : ''} past its return date. A late fee will be added when it comes back ({money(b.overdueDays * b.rate * lateX)} so far).
          </p>
        )}

        {(next || open) && (
          <div className="a-actions" style={{ justifyContent: 'flex-start' }}>
            {next && (
              <button
                className="a-btn"
                onClick={async () => {
                  setError('');
                  try {
                    await onStatus(b, next.to);
                  } catch (e) {
                    setError(e instanceof ApiError ? e.message : 'Update failed');
                  }
                }}
              >
                {next.label}
              </button>
            )}
            {open && (
              <button className="a-btn a-btn-text-danger" onClick={() => setCancelling(true)}>
                Cancel booking
              </button>
            )}
          </div>
        )}

        {/* ---- extension ---- */}
        {b.extensionRequest && open && <ExtensionRequest b={b} onDone={onChanged} />}

        {/* ---- money ---- */}
        <section>
          <h3 className="a-h3">
            Money <Pill tone={PAY_TONE[b.paymentStatus]}>{PAY_LABEL[b.paymentStatus]}</Pill>
          </h3>
          <dl className="a-bill">
            <div>
              <dt>
                Car · {money(b.rate)} × {b.days}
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
                <dt>Late fee · {b.lateDays} day(s)</dt>
                <dd>{money(b.lateFee)}</dd>
              </div>
            )}
            <div className="total">
              <dt>Total owed</dt>
              <dd>{money(b.due)}</dd>
            </div>
            <div>
              <dt>Received</dt>
              <dd>{money(b.paid)}</dd>
            </div>
            <div className="total">
              <dt>Balance</dt>
              <dd>{money(balance)}</dd>
            </div>
          </dl>
          {b.status !== 'cancelled' && balance > 0 && (
            <button className="a-btn a-btn-sm" onClick={() => setPaying('rental')}>
              Record payment
            </button>
          )}
        </section>

        {/* ---- deposit ---- */}
        {b.deposit > 0 && (
          <section>
            <h3 className="a-h3">
              Security deposit{' '}
              <Pill tone={b.depositStatus === 'held' ? 'blue' : b.depositStatus === 'released' ? 'green' : 'amber'}>
                {b.depositStatus === 'held' ? 'Held' : b.depositStatus === 'released' ? 'Settled' : b.depositStatus === 'pending' ? 'Not paid' : '—'}
              </Pill>
            </h3>
            <p className="a-muted">
              {money(b.deposit)} required · {money(b.depositHeld)} held
            </p>
            {b.depositStatus === 'released' && b.depositRelease && (
              <p>
                Returned <strong>{money(b.depositRelease.refunded)}</strong>
                {b.depositRelease.deducted > 0 && (
                  <>
                    , kept <strong>{money(b.depositRelease.deducted)}</strong> ({b.depositRelease.reason})
                  </>
                )}
                .
              </p>
            )}
            {b.depositStatus === 'pending' && b.status !== 'cancelled' && (
              <button className="a-btn a-btn-sm" onClick={() => setPaying('deposit')}>
                Record deposit
              </button>
            )}
            {b.depositStatus === 'held' && (b.status === 'completed' || b.status === 'cancelled') && <SettleDeposit b={b} insp={insp ?? []} onDone={onChanged} />}
            {b.depositStatus === 'held' && b.status !== 'completed' && b.status !== 'cancelled' && <p className="a-hint">You can settle it once the car is back.</p>}
          </section>
        )}

        {/* ---- driver ---- */}
        <section>
          <h3 className="a-h3">Driver</h3>
          <div className="a-d-row">
            {b.driver ? (
              <span>
                <strong>{b.driver.name}</strong>
                <small>
                  <a href={`tel:${b.driver.phone.replace(/\s/g, '')}`}>{b.driver.phone}</a>
                </small>
              </span>
            ) : (
              <span className="a-muted">{b.withDriver ? 'The customer asked for a driver. None assigned yet.' : 'No driver assigned.'}</span>
            )}
            {open && (
              <button className="a-btn a-btn-sm a-btn-ghost" onClick={() => setAssigning(true)}>
                {b.driver ? 'Change' : 'Assign driver'}
              </button>
            )}
          </div>
        </section>

        {/* ---- extend directly ---- */}
        {(b.status === 'confirmed' || b.status === 'active') && <DirectExtend b={b} onDone={onChanged} />}

        {/* ---- condition reports ---- */}
        {b.status !== 'pending' && b.status !== 'cancelled' && (
          <section>
            <h3 className="a-h3">Condition reports</h3>
            {insp === null ? <p className="a-muted">Loading…</p> : <InspectionList items={insp} />}
            {!addingReport ? (
              <button className="a-btn a-btn-sm a-btn-ghost" onClick={() => setAddingReport(true)}>
                {insp && insp.length > 0 ? 'Add or update a report' : 'Record the car’s condition'}
              </button>
            ) : (
              <InspectionForm
                bookingId={b.id}
                existing={insp ?? []}
                canCharge
                started={b.status === 'active' || b.status === 'completed'}
                onSaved={(i) => {
                  setInsp((cur) => [...(cur ?? []).filter((x) => x.kind !== i.kind), i]);
                  setAddingReport(false);
                  toast('Report saved');
                }}
              />
            )}
          </section>
        )}
      </div>

      {paying && (
        <PaymentModal
          booking={b}
          kind={paying}
          onClose={() => setPaying(null)}
          onSaved={() => {
            setPaying(null);
            onChanged();
          }}
        />
      )}
      {assigning && (
        <AssignDriverModal
          booking={b}
          onClose={() => setAssigning(false)}
          onSaved={() => {
            setAssigning(false);
            onChanged();
          }}
        />
      )}
      {cancelling && (
        <Modal title="Cancel this booking?" onClose={() => setCancelling(false)}>
          <div className="a-form">
            <p>
              {b.user?.name}'s booking for the {b.car?.make} {b.car?.model} will be cancelled and the dates freed up.
              {b.paid > 0 && ` ${money(b.paid)} has already been paid. Refund it from the Payments page if needed.`}
              {b.depositHeld > 0 && ' Their deposit is still held. Settle it here afterwards.'}
            </p>
            <div className="a-actions">
              <button className="a-btn a-btn-ghost" onClick={() => setCancelling(false)}>
                Keep booking
              </button>
              <button
                className="a-btn a-btn-danger"
                onClick={async () => {
                  setCancelling(false);
                  try {
                    await onStatus(b, 'cancelled');
                  } catch (e) {
                    setError(e instanceof ApiError ? e.message : 'Update failed');
                  }
                }}
              >
                Cancel booking
              </button>
            </div>
          </div>
        </Modal>
      )}
    </Modal>
  );
}

function ExtensionRequest({ b, onDone }: { b: Booking; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const r = b.extensionRequest!;
  const extra = Math.round((Date.parse(r.newEndDate) - Date.parse(b.endDate)) / 86_400_000);

  const decide = async (approve: boolean) => {
    setBusy(true);
    setError('');
    try {
      await api.decideExtension(b.id, approve, reason);
      toast(approve ? 'Extension approved' : 'Extension declined');
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not update');
      setBusy(false);
    }
  };

  return (
    <section className="a-ext">
      <h3 className="a-h3">Extension requested</h3>
      <p>
        {b.user?.name} wants the car until <strong>{fmtDate(r.newEndDate)}</strong> ({extra} more day{extra > 1 ? 's' : ''}, about {money(extra * (b.rate + b.driverRate))}).
      </p>
      {r.note && <p className="a-muted">“{r.note}”</p>}
      {error && <p className="a-alert">{error}</p>}
      <input className="a-ext-reason" placeholder="Reason, if declining (optional)" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason for declining" />
      <div className="a-actions" style={{ justifyContent: 'flex-start' }}>
        <button className="a-btn a-btn-sm" disabled={busy} onClick={() => decide(true)}>
          Approve
        </button>
        <button className="a-btn a-btn-sm a-btn-ghost" disabled={busy} onClick={() => decide(false)}>
          Decline
        </button>
      </div>
    </section>
  );
}

function DirectExtend({ b, onDone }: { b: Booking; onDone: () => void }) {
  const toast = useToast();
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.extendBooking(b.id, date);
      toast('Booking extended');
      setDate('');
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.full : 'Could not extend');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h3 className="a-h3">Extend the rental</h3>
      <form className="a-d-row" onSubmit={submit}>
        <input type="date" required min={addDays(b.endDate, 1)} value={date} onChange={(e) => setDate(e.target.value)} aria-label="New return date" />
        <button className="a-btn a-btn-sm a-btn-ghost" disabled={busy || !date}>
          {busy ? 'Checking…' : 'Extend'}
        </button>
      </form>
      {error && <p className="a-alert">{error}</p>}
    </section>
  );
}

function SettleDeposit({ b, insp, onDone }: { b: Booking; insp: Inspection[]; onDone: () => void }) {
  const toast = useToast();
  // suggest keeping what the return report charged for damage
  const suggested = insp.find((i) => i.kind === 'return')?.damages.reduce((s, d) => s + d.charge, 0) ?? 0;
  const [deduction, setDeduction] = useState(String(Math.min(suggested, b.depositHeld)));
  const [reason, setReason] = useState(suggested > 0 ? (insp.find((i) => i.kind === 'return')?.damages.map((d) => d.note).join(', ') ?? '') : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const keep = Number(deduction) || 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.releaseDeposit(b.id, { deduction: keep, reason });
      toast('Deposit settled');
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.full : 'Could not settle the deposit');
      setBusy(false);
    }
  };

  return (
    <form className="a-inset a-form" onSubmit={submit}>
      <label>
        Amount to keep (₦)
        <input type="number" min={0} max={b.depositHeld} step="any" value={deduction} onChange={(e) => setDeduction(e.target.value)} />
        <small>For damage or unpaid fees. Leave 0 to return it all.</small>
      </label>
      {keep > 0 && (
        <label>
          Reason
          <input required maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. scratch on the rear bumper" />
        </label>
      )}
      <p>
        Return to customer: <strong>{money(Math.max(0, b.depositHeld - keep))}</strong>
      </p>
      {error && <p className="a-alert">{error}</p>}
      <button className="a-btn a-btn-sm" disabled={busy}>
        {busy ? 'Settling…' : 'Settle deposit'}
      </button>
    </form>
  );
}
