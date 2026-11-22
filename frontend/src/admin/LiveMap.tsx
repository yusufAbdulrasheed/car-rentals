import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import Icon from '../components/Icon';
import type { Driver, GeoPoint } from '../types';
import { fmtDate } from '../utils';
import { ago } from './DriversAdmin';
import { Avatar, Empty } from './ui';

const LAGOS: L.LatLngTuple = [6.5244, 3.3792];
const POLL_MS = 8000;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function pin(d: Driver, selected: boolean) {
  const state = d.online ? (d.current?.status === 'active' ? 'trip' : 'on') : 'off';
  return L.divIcon({
    className: 'a-pin-wrap',
    html: `<span class="a-pin ${state}${selected ? ' sel' : ''}">${esc(initials(d.name))}</span>`,
    iconSize: [42, 42],
    iconAnchor: [21, 21],
  });
}

export default function LiveMap() {
  const [params, setParams] = useSearchParams();
  const [drivers, setDrivers] = useState<Driver[] | null>(null);
  const [error, setError] = useState('');
  const [trail, setTrail] = useState<GeoPoint[]>([]);
  const [hours, setHours] = useState(6);
  const [follow, setFollow] = useState(true);
  const [updated, setUpdated] = useState<Date | null>(null);

  const selectedId = params.get('driver');
  const selected = drivers?.find((d) => d.id === selectedId);

  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const line = useRef<L.Polyline | null>(null);
  const fitted = useRef(false);

  const load = useCallback(() => {
    api
      .drivers()
      .then((r) => {
        setDrivers(r.items);
        setUpdated(new Date());
        setError('');
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load drivers'));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  // create the map once
  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: false }).setView(LAGOS, 11);
    L.control.zoom({ position: 'bottomright' }).addTo(m);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    map.current = m;
    const markerMap = markers.current;
    return () => {
      m.remove();
      map.current = null;
      markerMap.clear();
    };
  }, []);

  // keep markers in step with the data
  useEffect(() => {
    const m = map.current;
    if (!m || !drivers) return;
    const seen = new Set<string>();
    for (const d of drivers) {
      if (!d.location) continue;
      seen.add(d.id);
      const pos: L.LatLngTuple = [d.location.lat, d.location.lng];
      const icon = pin(d, d.id === selectedId);
      const existing = markers.current.get(d.id);
      if (existing) {
        existing.setLatLng(pos).setIcon(icon);
      } else {
        const mk = L.marker(pos, { icon, title: d.name, keyboard: true }).addTo(m);
        mk.on('click', () => setParams({ driver: d.id }, { replace: true }));
        markers.current.set(d.id, mk);
      }
    }
    for (const [id, mk] of markers.current) {
      if (!seen.has(id)) {
        mk.remove();
        markers.current.delete(id);
      }
    }
    // first time with data: show everyone
    if (!fitted.current && seen.size > 0 && !selectedId) {
      fitted.current = true;
      const pts = drivers.filter((d) => d.location).map((d) => [d.location!.lat, d.location!.lng] as L.LatLngTuple);
      m.fitBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 14 });
    }
  }, [drivers, selectedId, setParams]);

  // the selected driver's route
  useEffect(() => {
    if (!selectedId) {
      setTrail([]);
      return;
    }
    let stale = false;
    const fetchTrail = () =>
      api
        .driverTrail(selectedId, hours)
        .then((r) => !stale && setTrail(r.points))
        .catch(() => {});
    void fetchTrail();
    const t = setInterval(fetchTrail, POLL_MS * 2);
    return () => {
      stale = true;
      clearInterval(t);
    };
  }, [selectedId, hours]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    line.current?.remove();
    line.current = null;
    if (trail.length > 1) {
      line.current = L.polyline(
        trail.map((p) => [p.lat, p.lng] as L.LatLngTuple),
        { color: '#3d4cf2', weight: 4, opacity: 0.75, lineJoin: 'round' },
      ).addTo(m);
    }
  }, [trail]);

  // centre on the selected driver (and keep following while that's switched on)
  const sel = selected?.location;
  useEffect(() => {
    const m = map.current;
    if (!m || !sel || !follow) return;
    m.setView([sel.lat, sel.lng], Math.max(m.getZoom(), 14), { animate: true });
  }, [sel?.lat, sel?.lng, selectedId, follow]); // eslint-disable-line react-hooks/exhaustive-deps

  const onMap = drivers?.filter((d) => d.location) ?? [];
  const noLocation = drivers?.filter((d) => !d.location) ?? [];
  const onlineCount = drivers?.filter((d) => d.online).length ?? 0;

  return (
    <div className="a-live">
      <div className="a-card a-flush a-map-card">
        <div ref={el} className="a-map" role="application" aria-label="Map of driver locations" />
        <div className="a-map-status">
          <span className={`a-dot ${onlineCount ? 'on' : ''}`} />
          {onlineCount} online
          {updated && <small>updated {updated.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</small>}
        </div>
        {drivers && onMap.length === 0 && (
          <div className="a-map-empty">
            <Empty title="No driver has shared a location yet" text="Once a driver signs in on their phone and taps Share my location, they appear here." />
          </div>
        )}
      </div>

      <aside className="a-card a-live-side">
        <div className="a-card-head">
          <div>
            <h2>Drivers</h2>
            <p>Select one to see their route</p>
          </div>
        </div>
        {error && <p className="a-alert">{error}</p>}
        {!drivers && !error && <p className="a-muted">Loading…</p>}

        <ul className="a-live-list">
          {onMap.map((d) => (
            <li key={d.id}>
              <button className={d.id === selectedId ? 'on' : ''} onClick={() => setParams({ driver: d.id }, { replace: true })}>
                <span className="a-avatar-wrap">
                  <Avatar name={d.name} size={38} />
                  <i className={`a-dot ${d.online ? 'on' : ''}`} />
                </span>
                <span>
                  <strong>{d.name}</strong>
                  <small>
                    {d.current ? `${d.current.status === 'active' ? 'On a trip' : 'Next'}: ${d.current.car}` : 'No open booking'}
                  </small>
                  <small>{d.online ? 'Live now' : `Seen ${ago(d.location!.at)}`}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {noLocation.length > 0 && (
          <p className="a-note a-muted">
            {noLocation.length} driver{noLocation.length > 1 ? 's' : ''} not sharing yet: {noLocation.map((d) => d.name).join(', ')}
          </p>
        )}

        {selected && selected.location && (
          <div className="a-live-detail">
            <h3>{selected.name}</h3>
            <dl>
              <div>
                <dt>Phone</dt>
                <dd>
                  <a href={`tel:${selected.phone.replace(/\s/g, '')}`}>{selected.phone}</a>
                </dd>
              </div>
              <div>
                <dt>Speed</dt>
                <dd>{selected.location.speed != null ? `${Math.round(selected.location.speed * 3.6)} km/h` : '—'}</dd>
              </div>
              <div>
                <dt>Position accuracy</dt>
                <dd>{selected.location.accuracy != null ? `±${Math.round(selected.location.accuracy)} m` : '—'}</dd>
              </div>
              <div>
                <dt>Last update</dt>
                <dd>{ago(selected.location.at)}</dd>
              </div>
              {selected.current && (
                <div>
                  <dt>Booking</dt>
                  <dd>
                    {selected.current.car}
                    <small>
                      {selected.current.customer} · {fmtDate(selected.current.startDate)} – {fmtDate(selected.current.endDate)}
                    </small>
                  </dd>
                </div>
              )}
            </dl>
            <div className="a-live-controls">
              <label className="a-switch">
                <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
                <i />
                <span>Follow on map</span>
              </label>
              <label className="a-inline">
                Route
                <select className="a-select" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
                  <option value={1}>last hour</option>
                  <option value={6}>last 6 hours</option>
                  <option value={24}>last 24 hours</option>
                  <option value={72}>last 3 days</option>
                </select>
              </label>
            </div>
            <p className="a-muted a-note">
              <Icon name="nav" size={12} /> {trail.length > 1 ? `${trail.length} points on the route` : 'No route recorded in this period'}
            </p>
            <button className="a-btn a-btn-ghost a-btn-sm" onClick={() => setParams({}, { replace: true })}>
              Clear selection
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
