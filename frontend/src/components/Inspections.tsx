import { useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import type { Inspection } from '../types';
import { money } from '../utils';
import Icon from './Icon';

const MAX_PHOTOS = 12;
const MAX_BYTES = 5 * 1024 * 1024;
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** What was recorded at pick-up and return, side by side, with the photos. */
export function InspectionList({ items }: { items: Inspection[] }) {
  const pickup = items.find((i) => i.kind === 'pickup');
  const ret = items.find((i) => i.kind === 'return');
  if (items.length === 0) return <p className="insp-empty">No condition report yet.</p>;
  const km = pickup?.odometer != null && ret?.odometer != null ? ret.odometer - pickup.odometer : null;
  const fuelUsed = pickup && ret ? pickup.fuelLevel - ret.fuelLevel : null;

  return (
    <div className="insp-list">
      {[pickup, ret].map(
        (i) =>
          i && (
            <article key={i.id} className="insp-card">
              <header>
                <strong>{i.kind === 'pickup' ? 'At pick-up' : 'At return'}</strong>
                <small>
                  {when(i.createdAt)} · by {i.byRole === 'driver' ? 'driver' : 'staff'}
                </small>
              </header>
              <div className="insp-meter" title={`${i.fuelLevel}% fuel`}>
                <span>Fuel</span>
                <i>
                  <b style={{ width: `${i.fuelLevel}%` }} />
                </i>
                <em>{i.fuelLevel}%</em>
              </div>
              {i.odometer != null && <p className="insp-line">Odometer: {i.odometer.toLocaleString('en-NG')} km</p>}
              {i.notes && <p className="insp-line">{i.notes}</p>}
              {i.damages.length > 0 && (
                <ul className="insp-damage">
                  {i.damages.map((d, n) => (
                    <li key={n}>
                      {d.note}
                      {d.charge > 0 && <b> · {money(d.charge)}</b>}
                    </li>
                  ))}
                </ul>
              )}
              {i.photos.length > 0 && (
                <div className="insp-photos">
                  {i.photos.map((p) => (
                    <a key={p} href={p} target="_blank" rel="noreferrer noopener" aria-label="Open photo full size">
                      <img src={p} alt="" loading="lazy" referrerPolicy="no-referrer" />
                    </a>
                  ))}
                </div>
              )}
            </article>
          ),
      )}
      {km != null && fuelUsed != null && (
        <p className="insp-summary">
          Driven {km.toLocaleString('en-NG')} km · fuel {fuelUsed > 0 ? `down ${fuelUsed}%` : fuelUsed < 0 ? `up ${-fuelUsed}%` : 'unchanged'}
        </p>
      )}
    </div>
  );
}

/** Record the car's condition. Staff can put a charge on each damage; drivers only describe it. */
export function InspectionForm({ bookingId, existing, canCharge, started, onSaved }: { bookingId: string; existing: Inspection[]; canCharge: boolean; started: boolean; onSaved: (i: Inspection) => void }) {
  const [kind, setKind] = useState<'pickup' | 'return'>(started && existing.some((i) => i.kind === 'pickup') ? 'return' : 'pickup');
  const prior = existing.find((i) => i.kind === kind);
  const [fuel, setFuel] = useState(prior?.fuelLevel ?? 100);
  const [odo, setOdo] = useState(prior?.odometer != null ? String(prior.odometer) : '');
  const [notes, setNotes] = useState(prior?.notes ?? '');
  const [damages, setDamages] = useState<{ note: string; charge: string }[]>(prior?.damages.map((d) => ({ note: d.note, charge: String(d.charge) })) ?? []);
  const [photos, setPhotos] = useState<string[]>(prior?.photos ?? []);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const pickKind = (k: 'pickup' | 'return') => {
    setKind(k);
    const p = existing.find((i) => i.kind === k);
    setFuel(p?.fuelLevel ?? 100);
    setOdo(p?.odometer != null ? String(p.odometer) : '');
    setNotes(p?.notes ?? '');
    setDamages(p?.damages.map((d) => ({ note: d.note, charge: String(d.charge) })) ?? []);
    setPhotos(p?.photos ?? []);
    setError('');
  };

  const addFiles = async (list: FileList) => {
    setError('');
    for (const f of Array.from(list).slice(0, MAX_PHOTOS - photos.length)) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) {
        setError(`${f.name} is not a JPEG, PNG or WebP image.`);
        continue;
      }
      if (f.size > MAX_BYTES) {
        setError(`${f.name} is larger than 5 MB.`);
        continue;
      }
      setUploading((n) => n + 1);
      try {
        const url = await api.uploadImage(f, 'inspections');
        setPhotos((cur) => [...cur, url]);
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Upload failed');
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (uploading) return;
    setBusy(true);
    setError('');
    try {
      const { inspection } = await api.saveInspection(bookingId, {
        kind,
        fuelLevel: fuel,
        odometer: odo === '' ? null : Number(odo),
        notes,
        damages: damages.filter((d) => d.note.trim()).map((d) => ({ note: d.note.trim(), charge: canCharge ? Number(d.charge) || 0 : 0 })),
        photos,
      });
      onSaved(inspection);
    } catch (err) {
      setError(err instanceof ApiError ? err.full : 'Could not save the report');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="insp-form" onSubmit={submit}>
      <div className="insp-kind" role="radiogroup" aria-label="Report type">
        {(['pickup', 'return'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => pickKind(k)} disabled={k === 'return' && !started}>
            {k === 'pickup' ? 'At pick-up' : 'At return'}
            {existing.some((i) => i.kind === k) && ' ✓'}
          </button>
        ))}
      </div>

      <label>
        Fuel or battery level: <b>{fuel}%</b>
        <input type="range" min={0} max={100} step={10} value={fuel} onChange={(e) => setFuel(Number(e.target.value))} />
      </label>
      <label>
        Odometer (km)
        <input type="number" min={0} inputMode="numeric" value={odo} onChange={(e) => setOdo(e.target.value)} placeholder="optional" />
      </label>

      <fieldset>
        <legend>Damage or marks</legend>
        {damages.length === 0 && <p className="insp-empty">None recorded.</p>}
        {damages.map((d, n) => (
          <div key={n} className="insp-dmg">
            <input aria-label="Describe the damage" maxLength={200} value={d.note} placeholder="e.g. scratch on rear bumper" onChange={(e) => setDamages((c) => c.map((x, i) => (i === n ? { ...x, note: e.target.value } : x)))} />
            {canCharge && <input aria-label="Charge in naira" type="number" min={0} value={d.charge} placeholder="₦ charge" onChange={(e) => setDamages((c) => c.map((x, i) => (i === n ? { ...x, charge: e.target.value } : x)))} />}
            <button type="button" aria-label="Remove" onClick={() => setDamages((c) => c.filter((_, i) => i !== n))}>
              <Icon name="x" size={14} />
            </button>
          </div>
        ))}
        {damages.length < 20 && (
          <button type="button" className="insp-add" onClick={() => setDamages((c) => [...c, { note: '', charge: '' }])}>
            + Add damage
          </button>
        )}
      </fieldset>

      <label>
        Notes
        <textarea rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>

      <div className="insp-photos edit">
        {photos.map((p) => (
          <figure key={p}>
            <img src={p} alt="" referrerPolicy="no-referrer" />
            <button type="button" aria-label="Remove photo" onClick={() => setPhotos((c) => c.filter((x) => x !== p))}>
              <Icon name="x" size={12} />
            </button>
          </figure>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <figure key={`u${i}`} className="loading" aria-label="Uploading" />
        ))}
        {photos.length + uploading < MAX_PHOTOS && (
          <button type="button" className="insp-drop" onClick={() => file.current?.click()}>
            <Icon name="image" size={20} />
            <span>Add photos</span>
          </button>
        )}
      </div>
      {/* capture hints phones to open the camera; on a desktop it is an ordinary file picker */}
      <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden capture="environment" onChange={(e) => e.target.files && void addFiles(e.target.files).then(() => (e.target.value = ''))} />

      {error && <p className="insp-error">{error}</p>}
      <button className="insp-save" disabled={busy || uploading > 0}>
        {busy ? 'Saving…' : uploading ? 'Uploading…' : prior ? 'Update report' : 'Save report'}
      </button>
    </form>
  );
}
