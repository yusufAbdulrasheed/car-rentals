import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api';
import Icon from '../components/Icon';
import type { Driver } from '../types';
import { cap, fmtDate, todayLocal } from '../utils';
import { Avatar, Empty, Modal, Pill, useToast } from './ui';

export const ago = (iso: string) => {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
};

const soon = (date: string) => date < new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);

export default function DriversAdmin() {
  const toast = useToast();
  const [items, setItems] = useState<Driver[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Driver | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Driver | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const load = useCallback(() => {
    api
      .drivers()
      .then((r) => setItems(r.items))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load drivers'));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 15_000); // keeps the online dots honest
    return () => clearInterval(t);
  }, [load]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (items ?? []).filter((d) => !needle || `${d.name} ${d.email} ${d.phone} ${d.licenseNumber}`.toLowerCase().includes(needle));
  }, [items, q]);

  const toggleActive = async (d: Driver) => {
    setError('');
    try {
      await api.updateDriver(d.id, { active: !d.active });
      toast(d.active ? `${d.name} deactivated` : `${d.name} is active again`);
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Update failed');
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteError('');
    try {
      await api.deleteDriver(deleting.id);
      toast(`${deleting.name} removed`);
      setDeleting(null);
      load();
    } catch (e) {
      setDeleteError(e instanceof ApiError ? e.message : 'Delete failed');
    }
  };

  const online = items?.filter((d) => d.online).length ?? 0;

  return (
    <>
      <div className="a-toolbar">
        <div className="a-tools-left">
          <label className="a-search">
            <Icon name="search" size={16} />
            <input type="search" placeholder="Search name, phone or licence" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search drivers" />
          </label>
          {items && (
            <span className="a-muted">
              {online} of {items.length} online now
            </span>
          )}
        </div>
        <button className="a-btn" onClick={() => setEditing('new')}>
          <Icon name="plus" size={16} /> Add driver
        </button>
      </div>

      {error && <p className="a-alert">{error}</p>}
      {!items && !error && <p className="a-muted">Loading…</p>}
      {items && shown.length === 0 && (
        <section className="a-card">
          <Empty
            title={items.length === 0 ? 'No drivers yet' : 'Nobody matches'}
            text={items.length === 0 ? 'Add your drivers here. Each one gets a login so their phone can share its location while they work.' : undefined}
            action={
              items.length === 0 ? (
                <button className="a-btn" onClick={() => setEditing('new')}>
                  <Icon name="plus" size={16} /> Add driver
                </button>
              ) : undefined
            }
          />
        </section>
      )}

      <div className="a-drivers">
        {shown.map((d) => (
          <article key={d.id} className={`a-card a-driver${d.active ? '' : ' off'}`}>
            <header>
              <span className="a-avatar-wrap">
                <Avatar name={d.name} size={48} />
                <i className={`a-dot ${d.online ? 'on' : ''}`} title={d.online ? 'Online' : 'Offline'} />
              </span>
              <div>
                <h3>{d.name}</h3>
                <small>{d.online ? 'Online now' : d.location ? `Last seen ${ago(d.location.at)}` : 'Has not shared a location yet'}</small>
              </div>
              {!d.active && <Pill tone="gray">Inactive</Pill>}
            </header>

            <dl>
              <div>
                <dt>Phone</dt>
                <dd>
                  <a href={`tel:${d.phone.replace(/\s/g, '')}`}>{d.phone}</a>
                </dd>
              </div>
              <div>
                <dt>Licence</dt>
                <dd>
                  {d.licenseNumber}
                  <small className={soon(d.licenseExpiry) ? 'warn' : ''}>
                    {d.licenseExpiry < todayLocal() ? 'Expired ' : 'Expires '}
                    {fmtDate(d.licenseExpiry)}
                  </small>
                </dd>
              </div>
              <div>
                <dt>Trips</dt>
                <dd>
                  {d.trips} done
                  <small>{d.upcoming} open</small>
                </dd>
              </div>
            </dl>

            <div className="a-job">
              {d.current ? (
                <>
                  <Pill tone={d.current.status === 'active' ? 'blue' : 'amber'}>{d.current.status === 'active' ? 'On a trip' : 'Next job'}</Pill>
                  <span>
                    <strong>{d.current.car}</strong> for {d.current.customer}
                    <small>
                      {fmtDate(d.current.startDate)} – {fmtDate(d.current.endDate)}
                    </small>
                  </span>
                </>
              ) : (
                <span className="a-muted">{cap('free')} right now, no open bookings</span>
              )}
            </div>

            <footer>
              {d.location ? (
                <Link to={`/admin/live?driver=${d.id}`} className="a-btn a-btn-sm a-btn-ghost">
                  <Icon name="pin" size={14} /> Track
                </Link>
              ) : (
                <span />
              )}
              <span className="a-row-actions">
                <button className="a-icon-btn" aria-label={`Edit ${d.name}`} onClick={() => setEditing(d)}>
                  <Icon name="edit" size={16} />
                </button>
                <button
                  className="a-icon-btn danger"
                  aria-label={`Remove ${d.name}`}
                  onClick={() => {
                    setDeleteError('');
                    setDeleting(d);
                  }}
                >
                  <Icon name="trash" size={16} />
                </button>
              </span>
            </footer>
          </article>
        ))}
      </div>

      {editing && (
        <DriverForm
          driver={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onToggle={editing !== 'new' ? () => void toggleActive(editing).then(() => setEditing(null)) : undefined}
          onSaved={(msg) => {
            setEditing(null);
            toast(msg);
            load();
          }}
        />
      )}

      {deleting && (
        <Modal title={`Remove ${deleting.name}?`} onClose={() => setDeleting(null)}>
          <div className="a-form">
            <p>Their login and location history will be deleted. Finished bookings keep their record but lose the driver's name. This cannot be undone.</p>
            {deleteError && <p className="a-alert">{deleteError}</p>}
            <div className="a-actions">
              <button className="a-btn a-btn-ghost" onClick={() => setDeleting(null)}>
                Keep driver
              </button>
              <button className="a-btn a-btn-danger" onClick={confirmDelete}>
                Remove driver
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function DriverForm({ driver, onClose, onSaved, onToggle }: { driver?: Driver; onClose: () => void; onSaved: (msg: string) => void; onToggle?: () => void }) {
  const [f, setF] = useState({
    name: driver?.name ?? '',
    email: driver?.email ?? '',
    password: '',
    phone: driver?.phone ?? '',
    licenseNumber: driver?.licenseNumber ?? '',
    licenseExpiry: driver?.licenseExpiry ?? '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((c) => ({ ...c, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (driver) {
        await api.updateDriver(driver.id, { name: f.name, phone: f.phone, licenseNumber: f.licenseNumber, licenseExpiry: f.licenseExpiry });
        onSaved(`${f.name} updated`);
      } else {
        await api.createDriver(f);
        onSaved(`${f.name} added. They can now sign in on their phone.`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.full : 'Save failed');
      setBusy(false);
    }
  };

  return (
    <Modal title={driver ? 'Edit driver' : 'Add a driver'} onClose={onClose}>
      <form className="a-form" onSubmit={submit}>
        <label>
          Full name
          <input required minLength={2} maxLength={60} value={f.name} onChange={(e) => set('name', e.target.value)} autoFocus />
        </label>
        <label>
          Phone number
          <input required type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+234 803 000 0000" />
        </label>
        <div className="a-two">
          <label>
            Licence number
            <input required minLength={4} maxLength={30} value={f.licenseNumber} onChange={(e) => set('licenseNumber', e.target.value)} />
          </label>
          <label>
            Licence expires
            <input required type="date" value={f.licenseExpiry} onChange={(e) => set('licenseExpiry', e.target.value)} />
          </label>
        </div>
        {!driver && (
          <>
            <label>
              Login email
              <input required type="email" value={f.email} onChange={(e) => set('email', e.target.value)} autoComplete="off" />
            </label>
            <label>
              Temporary password
              <input required type="text" minLength={8} value={f.password} onChange={(e) => set('password', e.target.value)} autoComplete="off" />
              <small>At least 8 characters with a letter and a number. Give it to the driver; they sign in on the normal Sign in page.</small>
            </label>
          </>
        )}
        {error && <p className="a-alert">{error}</p>}
        <div className="a-actions">
          {driver && onToggle && (
            <button type="button" className="a-btn a-btn-ghost" style={{ marginRight: 'auto' }} onClick={onToggle}>
              {driver.active ? 'Deactivate' : 'Reactivate'}
            </button>
          )}
          <button type="button" className="a-btn a-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="a-btn" disabled={busy}>
            {busy ? 'Saving…' : driver ? 'Save changes' : 'Add driver'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
