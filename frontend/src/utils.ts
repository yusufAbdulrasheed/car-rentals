/** Nigerian Naira, e.g. ₦50,000 (kobo are shown only when the amount has them). */
export const money = (n: number) =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n);

/** Today's date as YYYY-MM-DD in the user's local timezone (what a date input expects). */
export function todayLocal(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
}

export const fmtDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export const cap = (s: string) => (s === 'suv' ? 'SUV' : s.charAt(0).toUpperCase() + s.slice(1));

/** Same as money(); kept as a separate name for places that show headline prices. */
export const money0 = (n: number) => money(n);

/** Max-price filter steps, in Naira per day. */
export const PRICE_STEPS = [50_000, 100_000, 150_000, 200_000] as const;
export const SEAT_STEPS = [4, 5, 7] as const;
