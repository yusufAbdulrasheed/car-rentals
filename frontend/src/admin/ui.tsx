import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import Icon from '../components/Icon';
import { money } from '../utils';

// ---------- toast ----------
export const ToastContext = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

// ---------- avatar ----------
const TINTS = [
  ['#dfe3ff', '#3340d6'],
  ['#d9f3e3', '#1c7a46'],
  ['#ffe9cf', '#a35a07'],
  ['#fde0e4', '#b3283c'],
  ['#e1eefb', '#215f9e'],
];

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = TINTS[h % TINTS.length]!;
  return (
    <span className="a-avatar" style={{ width: size, height: size, background: bg, color: fg, fontSize: size * 0.38 }} aria-hidden="true">
      {initials || '?'}
    </span>
  );
}

export function Thumb({ src, alt }: { src: string; alt: string }) {
  const [bad, setBad] = useState(false);
  return src && !bad ? (
    <img className="a-thumb" src={src} alt={alt} referrerPolicy="no-referrer" loading="lazy" onError={() => setBad(true)} />
  ) : (
    <span className="a-thumb a-thumb-empty">
      <Icon name="car" size={18} />
    </span>
  );
}

// ---------- pills ----------
export function Pill({ tone, children }: { tone: 'green' | 'red' | 'amber' | 'blue' | 'gray'; children: ReactNode }) {
  return <span className={`a-pill a-pill-${tone}`}>{children}</span>;
}

export const STATUS_TONE = { pending: 'amber', confirmed: 'blue', active: 'blue', completed: 'green', cancelled: 'gray' } as const;
export const PAY_TONE = { paid: 'green', partial: 'amber', unpaid: 'red', none: 'gray' } as const;
export const PAY_LABEL = { paid: 'Paid', partial: 'Part paid', unpaid: 'Unpaid', none: '—' } as const;

// ---------- modal ----------
export function Modal({ title, onClose, children, wide = false, side = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; side?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className={`a-overlay${side ? ' side' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`a-modal${wide ? ' wide' : ''}`}>
        <div className="a-modal-head">
          <h2>{title}</h2>
          <button type="button" className="a-icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="a-empty">
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

// ---------- csv ----------
export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    let s = String(v);
    // stop spreadsheet apps from running cell contents as formulas
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob(['﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- charts ----------
const compact = (n: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

export function BarChart({ data, unit }: { data: { label: string; value: number }[]; unit: 'money' | 'count' }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  // round the axis up to a tidy number so the gridlines read cleanly
  const mag = 10 ** Math.floor(Math.log10(max));
  const top = mag * ([1, 2, 2.5, 5, 10].find((s) => s * mag >= max) ?? 10);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => top * t);
  const active = hover ?? data.length - 1;
  const fmt = (n: number) => (unit === 'money' ? money(n) : String(n));
  return (
    <div className="a-bars" role="img" aria-label={`Bar chart: ${data.map((d) => `${d.label} ${fmt(d.value)}`).join(', ')}`}>
      <div className="a-bars-axis" aria-hidden="true">
        {[...ticks].reverse().map((t) => (
          <span key={t}>{unit === 'money' ? compact(t) : Math.round(t)}</span>
        ))}
      </div>
      <div className="a-bars-plot">
        <div className="a-bars-grid" aria-hidden="true">
          {ticks.map((t) => (
            <i key={t} />
          ))}
        </div>
        <div className="a-bars-cols">
          {data.map((d, i) => (
            <div key={d.label} className={`a-col${i === active ? ' on' : ''}`} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0}>
              {i === active && (
                <span className="a-tip">
                  {fmt(d.value)}
                  <small>{d.label}</small>
                </span>
              )}
              <span className="a-bar" style={{ height: `${Math.max(d.value > 0 ? 3 : 0, (d.value / top) * 100)}%` }} />
              <span className="a-col-label">{d.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Concentric open rings, one per row, each filled in proportion to its share of the largest row. */
export function Rings({ rows, size = 210 }: { rows: { label: string; value: number; color: string }[]; size?: number }) {
  const c = size / 2;
  const stroke = 10;
  const gap = 5;
  const max = Math.max(1, ...rows.map((r) => r.value));
  const SWEEP = 0.75; // three quarters of a circle, open at the bottom
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={rows.map((r) => `${r.label}: ${r.value}`).join(', ')} className="a-rings">
      {rows.map((r, i) => {
        const radius = c - stroke / 2 - 2 - i * (stroke + gap);
        if (radius <= 0) return null;
        const len = 2 * Math.PI * radius;
        const track = len * SWEEP;
        const fill = track * (r.value / max);
        return (
          <g key={r.label} transform={`rotate(135 ${c} ${c})`} fill="none" strokeWidth={stroke} strokeLinecap="round">
            <circle cx={c} cy={c} r={radius} stroke="#e4e6f2" strokeDasharray={`${track} ${len}`} />
            {r.value > 0 && <circle cx={c} cy={c} r={radius} stroke={r.color} strokeDasharray={`${Math.max(fill, 0.1)} ${len}`} />}
          </g>
        );
      })}
    </svg>
  );
}

export function Delta({ value }: { value: number }) {
  const up = value >= 0;
  return (
    <span className={`a-delta ${up ? 'up' : 'down'}`} title="Compared with last month">
      {up ? '+' : '−'}
      {Math.abs(value).toFixed(value % 1 === 0 ? 0 : 1)}%
    </span>
  );
}
