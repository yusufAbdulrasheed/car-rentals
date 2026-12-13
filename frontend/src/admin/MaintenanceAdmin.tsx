import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api';
import Icon from '../components/Icon';
import type { Car, Maintenance } from '../types';
import { fmtDate, money, todayLocal } from '../utils';
import { Empty, Modal, Pill, downloadCsv, useToast } from './ui';

const TYPES: { value: Maintenance['type']; label: string; tone: 'green' | 'red' | 'amber' | 'blue' | 'gray' }[] = [
  { value: 'routine', label: 'Routine service', tone: 'green' },
  { value: 'repair', label: 'Repair', tone: 'red' },
  { value: 'inspection', label: 'Inspection', tone: 'blue' },
  { value: 'tires', label: 'Tyres', tone: 'amber' },
  { value: 'other', label: 'Other', tone: 'gray' },
];

const typeOf = (t: Maintenance['type']) => TYPES.find((x) => x.value === t) ?? TYPES[TYPES.length - 1]!;

export default function MaintenanceAdmin() {
  const toast = useToast();
  const [items, setItems] = useState<Maintenance[] | null>(null);
  const [cars, setCars] = useState<Car[]>([]);
  const [error, setError] = useState('');
  const [carFilter, setCarFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [deleting, setDeleting] = useState<Maintenance | null>(null);

  const load = useCallback(() => {
    api
      .maintenance()
      .then((r) => setItems(r.items))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load maintenance records'));
    api
      .listCars({ includeUnavailable: true, limit: 50, sort: 'newest' })
      .then((r) => setCars(r.items))
      .catch(() => {});
  }, []);
  useEffect(load, [load]);

  const carName = (id: string) => {
    const c = cars.find((x) => x.id === id);
    return c ? `${c.make} ${c.model}` : 'Unknown car';
  };

  const filtered = useMemo(
    () => (items ?? []).filter((m) => (!carFilter || m.carId === carFilter) && (!typeFilter || m.type === typeFilter)),
    [items, carFilter, typeFilter],
  );

  const stats = useMemo(() => {
    const list = items ?? [];
    const month = todayLocal().slice(0, 7);
    const due = cars.filter((c) => c.nextServiceOdometer != null && c.odometer >= c.nextServiceOdometer);
    return {
      spent: list.reduce((s, m) => s + (m.cost || 0), 0),
      thisMonth: list.filter((m) => m.date.startsWith(month)).length,
      due,
      latest: list[0]?.date ?? '',
    };
  }, [items, cars]);

  const remove = async () => {
    if (!deleting) return;
    try {
      await api.deleteMaintenance(deleting.id);
      toast('Record removed');
      setDeleting(null);
      setItems((cur) => cur?.filter((m) => m.id !== deleting!.id) ?? null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not remove the record');
      setDeleting(null);
    }
  };

  const exportCsv = () =>
    downloadCsv('maintenance.csv', [
      ['Car', 'Date', 'Type', 'Odometer (km)', 'Cost', 'Performed by', 'Description'],
      ...filtered.map((m) => [carName(m.carId), m.date, typeOf(m.type).label, m.odometer || '', m.cost || '', m.performedBy, m.description]),
    ]);

  return (
    <>
      <div className="a-stats a-stats-3">
        <div className="a-card a-stat a-stat-hero">
          <span className="a-stat-icon">
            <Icon name="wallet" size={20} />
          </span>
          <p>Total maintenance spend</p>
          <strong>{money(stats.spent)}</strong>
          <small>
            {items ? `${items.length} record${items.length === 1 ? '' : 's'}${stats.latest ? ` · most recent ${fmtDate(stats.latest)}` : ''}` : 'Loading…'}
          </small>
        </div>
        <div className="a-card a-stat">
          <span className="a-stat-icon">
            <Icon name="wrench" size={20} />
          </span>
          <p>Due for service</p>
          <strong>{stats.due.length}</strong>
          <small>
            {stats.due.length
              ? stats.due.slice(0, 2).map((c) => `${c.make} ${c.model}`).join(', ') + (stats.due.length > 2 ? ` +${stats.due.length - 2} more` : '')
              : 'Every car is within its service interval'}
          </small>
        </div>
        <div className="a-card a-stat">
          <span className="a-stat-icon">
            <Icon name="calendar" size={20} />
          </span>
          <p>Logged this month</p>
          <strong>{stats.thisMonth}</strong>
          <small>A routine service resets the reminder 5,000 km ahead</small>
        </div>
      </div>

      <div className="a-toolbar">
        <p className="a-muted">
          Workshop visits, repairs and inspections for the whole fleet. Log a visit from a car's page under Cars — the wrench button opens its
          service history.
        </p>
        <span className="a-row-actions">
          <select className="a-select" value={carFilter} onChange={(e) => setCarFilter(e.target.value)} aria-label="Filter by car">
            <option value="">All cars</option>
            {cars.map((c) => (
              <option key={c.id} value={c.id}>
                {c.make} {c.model}
              </option>
            ))}
          </select>
          <select className="a-select" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filter by type">
            <option value="">All types</option>
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          <button className="a-btn a-btn-ghost" onClick={exportCsv} disabled={!filtered.length}>
            Export CSV
          </button>
          <Link to="/admin/cars" className="a-btn">
            <Icon name="plus" size={16} /> Log maintenance
          </Link>
        </span>
      </div>
      {error && <p className="a-alert">{error}</p>}
      {!items && !error && <p className="a-muted">Loading…</p>}
      {items && (
        <section className="a-card a-flush">
          {filtered.length === 0 ? (
            <Empty
              title="No maintenance records"
              text={carFilter || typeFilter ? 'Nothing matches these filters yet.' : 'Log a service, repair or inspection from a car page and it will show up here.'}
              action={
                <Link to="/admin/cars" className="a-btn">
                  Go to Cars
                </Link>
              }
            />
          ) : (
            <div className="a-table-wrap">
              <table className="a-table">
                <thead>
                  <tr>
                    <th>Car</th>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Detail</th>
                    <th className="num">Odometer</th>
                    <th className="num">Cost</th>
                    <th className="end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((m) => {
                    const t = typeOf(m.type);
                    return (
                      <tr key={m.id}>
                        <td data-label="Car">
                          <strong>{carName(m.carId)}</strong>
                        </td>
                        <td data-label="Date">{fmtDate(m.date)}</td>
                        <td data-label="Type">
                          <Pill tone={t.tone}>{t.label}</Pill>
                        </td>
                        <td data-label="Detail">
                          {m.description || '—'}
                          <small>{m.performedBy}</small>
                        </td>
                        <td data-label="Odometer" className="num">
                          {m.odometer ? `${m.odometer.toLocaleString()} km` : '—'}
                        </td>
                        <td data-label="Cost" className="num">
                          {money(m.cost)}
                        </td>
                        <td data-label="Actions" className="end">
                          <span className="a-row-actions">
                            <button className="a-icon-btn danger" aria-label={`Delete ${t.label.toLowerCase()} record for ${carName(m.carId)}`} onClick={() => setDeleting(m)}>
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

      {deleting && (
        <Modal title="Remove this record?" onClose={() => setDeleting(null)}>
          <div className="a-form">
            <p>
              This deletes the {typeOf(deleting.type).label.toLowerCase()} logged for the {carName(deleting.carId)} on {fmtDate(deleting.date)} (
              {money(deleting.cost)}). The car's odometer reading is not changed.
            </p>
            <div className="a-actions">
              <button className="a-btn a-btn-ghost" onClick={() => setDeleting(null)}>
                Keep it
              </button>
              <button className="a-btn a-btn-danger" onClick={remove}>
                Remove record
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
