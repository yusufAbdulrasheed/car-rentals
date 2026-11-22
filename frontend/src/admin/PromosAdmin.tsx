import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import Icon from '../components/Icon';
import type { Promo } from '../types';
import { fmtDate, money, todayLocal } from '../utils';
import { Empty, Modal, Pill, useToast } from './ui';

function state(p: Promo): { tone: 'green' | 'gray' | 'amber' | 'red'; label: string } {
  const today = todayLocal();
  if (!p.active) return { tone: 'gray', label: 'Switched off' };
  if (p.validTo && today > p.validTo) return { tone: 'red', label: 'Expired' };
  if (p.validFrom && today < p.validFrom) return { tone: 'amber', label: 'Not started' };
  if (p.maxUses > 0 && p.used >= p.maxUses) return { tone: 'red', label: 'Used up' };
  return { tone: 'green', label: 'Live' };
}

export default function PromosAdmin() {
  const toast = useToast();
  const [items, setItems] = useState<Promo[] | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Promo | null>(null);

  const load = useCallback(() => {
    api
      .promos()
      .then((r) => setItems(r.items))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load promo codes'));
  }, []);
  useEffect(load, [load]);

  const toggle = async (p: Promo) => {
    setItems((cur) => cur?.map((x) => (x.id === p.id ? { ...x, active: !x.active } : x)) ?? null);
    try {
      await api.updatePromo(p.id, { active: !p.active });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Update failed');
      load();
    }
  };

  const remove = async () => {
    if (!deleting) return;
    try {
      await api.deletePromo(deleting.id);
      toast(`${deleting.code} deleted`);
      setDeleting(null);
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Delete failed');
      setDeleting(null);
    }
  };

  return (
    <>
      <div className="a-toolbar">
        <p className="a-muted">Customers type a code on the car page. A code takes money off the car rental (never the driver's fee).</p>
        <button className="a-btn" onClick={() => setAdding(true)}>
          <Icon name="plus" size={16} /> New code
        </button>
      </div>
      {error && <p className="a-alert">{error}</p>}
      {!items && !error && <p className="a-muted">Loading…</p>}
      {items && (
        <section className="a-card a-flush">
          {items.length === 0 ? (
            <Empty title="No promo codes yet" text="Create one for a campaign, a returning customer or a quiet week." action={<button className="a-btn" onClick={() => setAdding(true)}>New code</button>} />
          ) : (
            <div className="a-table-wrap">
              <table className="a-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Discount</th>
                    <th>Rules</th>
                    <th className="num">Used</th>
                    <th>Status</th>
                    <th className="end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((p) => {
                    const st = state(p);
                    return (
                      <tr key={p.id}>
                        <td data-label="Code">
                          <strong className="a-mono">{p.code}</strong>
                        </td>
                        <td data-label="Discount">{p.type === 'percent' ? `${p.value}% off` : `${money(p.value)} off`}</td>
                        <td data-label="Rules">
                          {p.minDays > 1 ? `${p.minDays}+ days` : 'Any length'}
                          <small>
                            {p.validFrom || p.validTo ? `${p.validFrom ? fmtDate(p.validFrom) : 'now'} to ${p.validTo ? fmtDate(p.validTo) : 'no end'}` : 'No dates'}
                          </small>
                        </td>
                        <td data-label="Used" className="num">
                          {p.used}
                          {p.maxUses > 0 ? ` / ${p.maxUses}` : ''}
                        </td>
                        <td data-label="Status">
                          <Pill tone={st.tone}>{st.label}</Pill>
                        </td>
                        <td data-label="Actions" className="end">
                          <span className="a-row-actions">
                            <label className="a-switch" title={p.active ? 'Switch off' : 'Switch on'}>
                              <input type="checkbox" checked={p.active} onChange={() => toggle(p)} aria-label={`${p.code} is ${p.active ? 'on' : 'off'}`} />
                              <i />
                            </label>
                            <button className="a-icon-btn danger" aria-label={`Delete ${p.code}`} onClick={() => setDeleting(p)}>
                              <Icon name="trash" size={16} />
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

      {adding && (
        <PromoForm
          onClose={() => setAdding(false)}
          onSaved={(code) => {
            setAdding(false);
            toast(`${code} created`);
            load();
          }}
        />
      )}
      {deleting && (
        <Modal title={`Delete ${deleting.code}?`} onClose={() => setDeleting(null)}>
          <div className="a-form">
            <p>Bookings that already used this code keep their discount. Customers will no longer be able to apply it.</p>
            <div className="a-actions">
              <button className="a-btn a-btn-ghost" onClick={() => setDeleting(null)}>
                Keep it
              </button>
              <button className="a-btn a-btn-danger" onClick={remove}>
                Delete code
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function PromoForm({ onClose, onSaved }: { onClose: () => void; onSaved: (code: string) => void }) {
  const [f, setF] = useState({ code: '', type: 'percent' as Promo['type'], value: '10', minDays: '1', maxUses: '0', validFrom: '', validTo: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((c) => ({ ...c, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.createPromo({ code: f.code, type: f.type, value: Number(f.value), minDays: Number(f.minDays) || 1, maxUses: Number(f.maxUses) || 0, validFrom: f.validFrom || null, validTo: f.validTo || null, active: true });
      onSaved(f.code.toUpperCase());
    } catch (err) {
      setError(err instanceof ApiError ? err.full : 'Could not create the code');
      setBusy(false);
    }
  };

  return (
    <Modal title="New promo code" onClose={onClose}>
      <form className="a-form" onSubmit={submit}>
        <label>
          Code
          <input required value={f.code} onChange={(e) => set('code', e.target.value.toUpperCase())} placeholder="WELCOME10" maxLength={20} autoFocus />
          <small>Letters, numbers, - and _. Customers are not case sensitive.</small>
        </label>
        <div className="a-two">
          <div className="a-field">
            <span>Type</span>
            <div className="a-seg wide" role="radiogroup" aria-label="Discount type">
              <button type="button" role="radio" aria-checked={f.type === 'percent'} className={f.type === 'percent' ? 'on' : ''} onClick={() => set('type', 'percent')}>
                % off
              </button>
              <button type="button" role="radio" aria-checked={f.type === 'fixed'} className={f.type === 'fixed' ? 'on' : ''} onClick={() => set('type', 'fixed')}>
                ₦ off
              </button>
            </div>
          </div>
          <label>
            {f.type === 'percent' ? 'Percent' : 'Amount (₦)'}
            <input required type="number" min={1} max={f.type === 'percent' ? 100 : undefined} step="any" value={f.value} onChange={(e) => set('value', e.target.value)} />
          </label>
        </div>
        <div className="a-two">
          <label>
            Minimum days
            <input type="number" min={1} max={90} value={f.minDays} onChange={(e) => set('minDays', e.target.value)} />
          </label>
          <label>
            Total uses
            <input type="number" min={0} value={f.maxUses} onChange={(e) => set('maxUses', e.target.value)} />
            <small>0 means unlimited.</small>
          </label>
        </div>
        <div className="a-two">
          <label>
            Valid from <span className="a-opt">(optional)</span>
            <input type="date" value={f.validFrom} onChange={(e) => set('validFrom', e.target.value)} />
          </label>
          <label>
            Valid until <span className="a-opt">(optional)</span>
            <input type="date" min={f.validFrom || undefined} value={f.validTo} onChange={(e) => set('validTo', e.target.value)} />
          </label>
        </div>
        {error && <p className="a-alert">{error}</p>}
        <div className="a-actions">
          <button type="button" className="a-btn a-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="a-btn" disabled={busy}>
            {busy ? 'Saving…' : 'Create code'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
