import { useState } from 'react';
import type { Car } from '../types';

// When an admin has uploaded several photos those are the views. A car with a single photo
// falls back to different framings (zoomed crops) of that one picture.
const CROPS = [
  { label: 'Full view', pos: '50% 50%', scale: 1 },
  { label: 'Front', pos: '12% 60%', scale: 1.9 },
  { label: 'Rear', pos: '88% 60%', scale: 1.9 },
  { label: 'Detail', pos: '50% 62%', scale: 2.6 },
];

interface View {
  label: string;
  src: string;
  pos: string;
  scale: number;
}

export function CarGallery({ car }: { car: Pick<Car, 'imageUrl' | 'images' | 'make' | 'model'> }) {
  const [i, setI] = useState(0);
  const [bad, setBad] = useState<Set<string>>(new Set());

  const photos = [car.imageUrl, ...(car.images ?? [])].filter((p) => p && !bad.has(p));
  const views: View[] =
    photos.length > 1
      ? photos.map((src, n) => ({ label: n === 0 ? 'Cover' : `Photo ${n + 1}`, src, pos: '50% 50%', scale: 1 }))
      : photos[0]
        ? CROPS.map((c) => ({ ...c, src: photos[0]! }))
        : [];

  if (views.length === 0) {
    return (
      <div className="gallery-main photo-empty" style={{ display: 'grid' }}>
        {car.make} {car.model}
      </div>
    );
  }

  const idx = Math.min(i, views.length - 1);
  const v = views[idx]!;
  const alt = `${car.make} ${car.model}`;
  const go = (d: number) => setI((idx + d + views.length) % views.length);
  const markBad = (src: string) => setBad((cur) => new Set(cur).add(src));

  return (
    <div>
      <div className="gallery-main">
        <img
          key={v.src}
          className="gal-img"
          src={v.src}
          alt={`${alt} - ${v.label}`}
          referrerPolicy="no-referrer"
          style={{ objectPosition: v.pos, transform: `scale(${v.scale})`, transformOrigin: v.pos }}
          onError={() => markBad(v.src)}
        />
        <span className="gallery-label">{v.label}</span>
        <button type="button" className="gallery-nav prev" onClick={() => go(-1)} aria-label="Previous view">
          ‹
        </button>
        <button type="button" className="gallery-nav next" onClick={() => go(1)} aria-label="Next view">
          ›
        </button>
      </div>
      <div className="gallery-thumbs" style={{ gridTemplateColumns: `repeat(${Math.min(views.length, 5)}, minmax(0, 1fr))` }}>
        {views.map((view, n) => (
          <button
            key={view.label}
            type="button"
            className={`gallery-thumb${n === idx ? ' active' : ''}`}
            onClick={() => setI(n)}
            aria-label={`Show ${view.label}`}
            aria-pressed={n === idx}
          >
            <img src={view.src} alt="" referrerPolicy="no-referrer" style={{ objectPosition: view.pos, transform: `scale(${view.scale})`, transformOrigin: view.pos }} onError={() => markBad(view.src)} />
          </button>
        ))}
      </div>
    </div>
  );
}
