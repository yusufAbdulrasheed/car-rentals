import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import Icon from '../components/Icon';
import { CATEGORIES, FUELS, TRANSMISSIONS, type Car, type CarInput } from '../types';
import { cap, money, todayLocal } from '../utils';
import ServiceModal from './ServiceModal';
import { Empty, Modal, Pill, Thumb, useToast } from './ui';

const MAX_PHOTOS = 9; // one cover + eight extra angles
const MAX_BYTES = 5 * 1024 * 1024;

const blank = (): CarInput => ({
  make: '',
  model: '',
  year: new Date().getFullYear(),
  category: 'economy',
  transmission: 'automatic',
  fuel: 'petrol',
  seats: 5,
  pricePerDay: 50000,
  deposit: 50000,
  imageUrl: '',
  images: [],
  description: '',
  available: true,
});

export default function CarsAdmin() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [cars, setCars] = useState<Car[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [editing, setEditing] = useState<{ id?: string; data: CarInput } | null>(null);
  const [deleting, setDeleting] = useState<Car | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [servicing, setServicing] = useState<Car | null>(null);

  const load = useCallback(() => {
    api
      .listCars({ includeUnavailable: true, limit: 50, sort: 'newest' })
      .then((r) => setCars(r.items))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load cars'));
  }, []);
  useEffect(load, [load]);

  // /admin/cars?new=1 (the sidebar shortcut) opens the empty form
  useEffect(() => {
    if (params.get('new')) {
      setEditing({ data: blank() });
      setParams({}, { replace: true });
    }
  }, [params, setParams]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (cars ?? []).filter((c) => (!cat || c.category === cat) && (!needle || `${c.make} ${c.model} ${c.year}`.toLowerCase().includes(needle)));
  }, [cars, q, cat]);

  const toggle = async (c: Car) => {
    setCars((cur) => cur?.map((x) => (x.id === c.id ? { ...x, available: !x.available } : x)) ?? null);
    try {
      await api.updateCar(c.id, { available: !c.available });
      toast(c.available ? `${c.make} ${c.model} is now hidden from the site` : `${c.make} ${c.model} is now listed`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Update failed');
      load();
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteError('');
    try {
      await api.deleteCar(deleting.id);
      toast(`${deleting.make} ${deleting.model} deleted`);
      setDeleting(null);
      load();
    } catch (e) {
      setDeleteError(e instanceof ApiError ? e.message : 'Delete failed');
    }
  };

  return (
    <>
      <div className="a-toolbar">
        <div className="a-tools-left">
          <label className="a-search">
            <Icon name="search" size={16} />
            <input type="search" placeholder="Search make or model" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search cars" />
          </label>
          <select className="a-select" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by type">
            <option value="">All types</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {cap(c)}
              </option>
            ))}
          </select>
        </div>
        <button className="a-btn" onClick={() => setEditing({ data: blank() })}>
          <Icon name="plus" size={16} /> Add car
        </button>
      </div>

      {error && <p className="a-alert">{error}</p>}
      {!cars && !error && <p className="a-muted">Loading…</p>}
      {cars && shown.length === 0 && (
        <section className="a-card">
          <Empty
            title={cars.length === 0 ? 'No cars yet' : 'No cars match'}
            text={cars.length === 0 ? 'Add your first car and it will appear on the website straight away.' : 'Try a different search or type.'}
            action={
              cars.length === 0 ? (
                <button className="a-btn" onClick={() => setEditing({ data: blank() })}>
                  <Icon name="plus" size={16} /> Add car
                </button>
              ) : undefined
            }
          />
        </section>
      )}
      <div className="a-cars">
        {shown.map((c) => (
          <article key={c.id} className={`a-card a-car${c.available ? '' : ' off'}`}>
            <div className="a-car-media">
              <Thumb src={c.imageUrl} alt={`${c.make} ${c.model}`} />
              {c.images.length > 0 && (
                <span className="a-car-count">
                  <Icon name="image" size={13} /> {c.images.length + 1}
                </span>
              )}
              {!c.available && <span className="a-car-hidden">Hidden</span>}
              {c.blocks.some((b) => b.startDate <= todayLocal() && b.endDate > todayLocal()) && <span className="a-car-hidden workshop">In the workshop</span>}
            </div>
            <div className="a-car-body">
              <div className="a-car-title">
                <h3>
                  {c.make} {c.model}
                </h3>
                <Pill tone="blue">{cap(c.category)}</Pill>
              </div>
              <p className="a-car-spec">
                {c.year} · {c.seats} seats · {cap(c.transmission)} · {cap(c.fuel)}
              </p>
              <p className="a-car-price">
                {money(c.pricePerDay)} <small>/ day</small>
              </p>
              <p className="a-car-spec" style={{ margin: '6px 0 0' }}>
                {c.deposit > 0 ? `${money(c.deposit)} deposit` : 'No deposit'}
                {c.ratingCount > 0 && ` · ★ ${c.ratingAvg.toFixed(1)} (${c.ratingCount})`}
              </p>
            </div>
            <div className="a-car-foot">
              <label className="a-switch" title={c.available ? 'Listed on the website' : 'Hidden from the website'}>
                <input type="checkbox" checked={c.available} onChange={() => toggle(c)} />
                <i />
                <span>{c.available ? 'Listed' : 'Hidden'}</span>
              </label>
              <span className="a-row-actions">
                <button className="a-icon-btn" aria-label={`Service dates for ${c.make} ${c.model}`} title="Service dates" onClick={() => setServicing(c)}>
                  <Icon name="wrench" size={16} />
                </button>
                <button className="a-icon-btn" aria-label={`Edit ${c.make} ${c.model}`} onClick={() => setEditing({ id: c.id, data: toInput(c) })}>
                  <Icon name="edit" size={16} />
                </button>
                <button
                  className="a-icon-btn danger"
                  aria-label={`Delete ${c.make} ${c.model}`}
                  onClick={() => {
                    setDeleteError('');
                    setDeleting(c);
                  }}
                >
                  <Icon name="trash" size={16} />
                </button>
              </span>
            </div>
          </article>
        ))}
      </div>

      {editing && (
        <CarEditor
          key={editing.id ?? 'new'}
          id={editing.id}
          initial={editing.data}
          onClose={() => setEditing(null)}
          onSaved={(name) => {
            setEditing(null);
            toast(editing.id ? `${name} updated` : `${name} added and live on the site`);
            load();
          }}
        />
      )}

      {servicing && (
        <ServiceModal
          key={servicing.id}
          car={cars?.find((x) => x.id === servicing.id) ?? servicing}
          onClose={() => setServicing(null)}
          onChanged={(nc) => setCars((cur) => cur?.map((x) => (x.id === nc.id ? nc : x)) ?? null)}
        />
      )}

      {deleting && (
        <Modal title={`Delete ${deleting.make} ${deleting.model}?`} onClose={() => setDeleting(null)}>
          <div className="a-form">
            <p>It will be removed from the website and its uploaded photos will be deleted. Past bookings keep their dates and totals. This cannot be undone.</p>
            {deleteError && <p className="a-alert">{deleteError}</p>}
            <div className="a-actions">
              <button className="a-btn a-btn-ghost" onClick={() => setDeleting(null)}>
                Keep car
              </button>
              <button className="a-btn a-btn-danger" onClick={confirmDelete}>
                Delete car
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function toInput(c: Car): CarInput {
  const { id: _id, blocks: _blocks, ratingAvg: _a, ratingCount: _n, ...rest } = c;
  return { ...rest, images: [...c.images] };
}

function CarEditor({ id, initial, onClose, onSaved }: { id?: string; initial: CarInput; onClose: () => void; onSaved: (name: string) => void }) {
  const [f, setF] = useState<CarInput>(initial);
  // cover first, then the extra angles, as one ordered list
  const [photos, setPhotos] = useState<string[]>(() => [initial.imageUrl, ...initial.images].filter(Boolean));
  const [uploading, setUploading] = useState(0);
  const [urlDraft, setUrlDraft] = useState('');
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof CarInput>(k: K, v: CarInput[K]) => setF((cur) => ({ ...cur, [k]: v }));

  const addFiles = async (list: FileList | File[]) => {
    setPhotoError('');
    const files = Array.from(list);
    const room = MAX_PHOTOS - photos.length;
    if (files.length > room) setPhotoError(`A car can have up to ${MAX_PHOTOS} photos.`);
    for (const file of files.slice(0, Math.max(room, 0))) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setPhotoError(`${file.name} is not a JPEG, PNG or WebP image.`);
        continue;
      }
      if (file.size > MAX_BYTES) {
        setPhotoError(`${file.name} is larger than 5 MB.`);
        continue;
      }
      setUploading((n) => n + 1);
      try {
        const url = await api.uploadImage(file);
        setPhotos((cur) => [...cur, url]);
      } catch (e) {
        setPhotoError(e instanceof ApiError ? e.message : 'Upload failed');
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    if (e.dataTransfer.files.length) void addFiles(e.dataTransfer.files);
  };

  const addUrl = () => {
    const u = urlDraft.trim();
    if (!u) return;
    if (!/^https?:\/\/\S+$/.test(u)) {
      setPhotoError('Paste a full link starting with http:// or https://');
      return;
    }
    if (photos.length >= MAX_PHOTOS) {
      setPhotoError(`A car can have up to ${MAX_PHOTOS} photos.`);
      return;
    }
    setPhotoError('');
    setPhotos((cur) => [...cur, u]);
    setUrlDraft('');
  };

  const makeCover = (i: number) => setPhotos((cur) => [cur[i]!, ...cur.filter((_, n) => n !== i)]);
  const remove = (i: number) => setPhotos((cur) => cur.filter((_, n) => n !== i));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (uploading) return;
    setBusy(true);
    setError('');
    const body: CarInput = { ...f, imageUrl: photos[0] ?? '', images: photos.slice(1) };
    try {
      if (id) await api.updateCar(id, body);
      else await api.createCar(body);
      onSaved(`${f.make} ${f.model}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.full : 'Save failed');
      setBusy(false);
    }
  };

  return (
    <Modal title={id ? 'Edit car' : 'Add a car'} onClose={onClose} side>
      <form className="a-form a-editor" onSubmit={submit}>
        <section>
          <h3 className="a-h3">Photos</h3>
          <p className="a-hint">The first photo is the cover on the catalogue. Add other angles (front, side, rear, interior) and customers can flip through them on the car page.</p>
          <div className="a-photos">
            {photos.map((p, i) => (
              <figure key={p} className={i === 0 ? 'cover' : ''}>
                <Thumb src={p} alt={`Photo ${i + 1}`} />
                {i === 0 && <span className="a-cover-tag">Cover</span>}
                <figcaption>
                  {i > 0 && (
                    <button type="button" onClick={() => makeCover(i)}>
                      Make cover
                    </button>
                  )}
                  <button type="button" onClick={() => remove(i)} aria-label={`Remove photo ${i + 1}`}>
                    <Icon name="x" size={14} />
                  </button>
                </figcaption>
              </figure>
            ))}
            {Array.from({ length: uploading }, (_, i) => (
              <figure key={`u${i}`} className="loading" aria-label="Uploading">
                <span className="a-spin" />
              </figure>
            ))}
            {photos.length + uploading < MAX_PHOTOS && (
              <button
                type="button"
                className={`a-drop${drag ? ' over' : ''}`}
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDrag(true);
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={onDrop}
              >
                <Icon name="image" size={22} />
                <strong>Add photos</strong>
                <small>Drop or browse. JPEG, PNG, WebP up to 5 MB</small>
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => e.target.files && void addFiles(e.target.files).then(() => (e.target.value = ''))} />
          <div className="a-url">
            <input type="url" placeholder="…or paste an image link" value={urlDraft} onChange={(e) => setUrlDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addUrl())} aria-label="Image link" />
            <button type="button" className="a-btn a-btn-ghost a-btn-sm" onClick={addUrl}>
              Add link
            </button>
          </div>
          {photoError && <p className="a-alert">{photoError}</p>}
        </section>

        <section className="a-fields">
          <h3 className="a-h3 span">Details</h3>
          <label>
            Make
            <input required value={f.make} onChange={(e) => set('make', e.target.value)} maxLength={40} placeholder="Toyota" />
          </label>
          <label>
            Model
            <input required value={f.model} onChange={(e) => set('model', e.target.value)} maxLength={40} placeholder="Corolla" />
          </label>
          <label>
            Year
            <input type="number" required min={1990} max={new Date().getFullYear() + 1} value={f.year} onChange={(e) => set('year', Number(e.target.value))} />
          </label>
          <label>
            Price per day (₦)
            <input type="number" required min={1} step="any" value={f.pricePerDay} onChange={(e) => set('pricePerDay', Number(e.target.value))} />
          </label>
          <label>
            Security deposit (₦)
            <input type="number" min={0} step="any" value={f.deposit} onChange={(e) => set('deposit', Number(e.target.value))} />
            <small>Refundable. Taken before pick-up. 0 for none.</small>
          </label>
          <label>
            Type
            <select value={f.category} onChange={(e) => set('category', e.target.value as Car['category'])}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {cap(c)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Seats
            <input type="number" required min={1} max={15} value={f.seats} onChange={(e) => set('seats', Number(e.target.value))} />
          </label>
          <label>
            Transmission
            <select value={f.transmission} onChange={(e) => set('transmission', e.target.value as Car['transmission'])}>
              {TRANSMISSIONS.map((c) => (
                <option key={c} value={c}>
                  {cap(c)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Fuel
            <select value={f.fuel} onChange={(e) => set('fuel', e.target.value as Car['fuel'])}>
              {FUELS.map((c) => (
                <option key={c} value={c}>
                  {cap(c)}
                </option>
              ))}
            </select>
          </label>
          <label className="span">
            Description
            <textarea rows={4} maxLength={1000} value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="What makes this car a good pick? Comfort, boot space, fuel economy…" />
            <small className="a-count-hint">{f.description.length} / 1000</small>
          </label>
          <label className="a-switch span">
            <input type="checkbox" checked={f.available} onChange={(e) => set('available', e.target.checked)} />
            <i />
            <span>{f.available ? 'Listed: customers can see and book this car' : 'Hidden: customers cannot see this car'}</span>
          </label>
        </section>

        {error && <p className="a-alert">{error}</p>}
        <div className="a-actions sticky">
          <button type="button" className="a-btn a-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="a-btn" disabled={busy || uploading > 0}>
            {busy ? 'Saving…' : uploading ? 'Uploading…' : id ? 'Save changes' : 'Add car'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
