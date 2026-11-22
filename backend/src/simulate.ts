/**
 * Demo helper: logs in as each demo driver and sends GPS pings along a loop around Lagos, exactly
 * as a driver's phone would, so you can watch them move on the admin Live map.
 *
 *   npm run demo        (once, with the API stopped)
 *   npm run dev         (API running)
 *   npm run simulate    (in another terminal; Ctrl+C to stop)
 *
 * API_URL defaults to http://localhost:4000/api
 */
const API = process.env['API_URL'] ?? 'http://localhost:4000/api';
const EMAILS = ['kunle', 'sule', 'obinna', 'femi'].map((n) => `${n}.driver@example.com`);

// A few real Lagos landmarks to loop between: Ikeja, Victoria Island, Lekki, Yaba.
const STOPS: [number, number][] = [
  [6.6018, 3.3515],
  [6.4281, 3.4219],
  [6.4698, 3.5852],
  [6.5095, 3.3711],
];

async function login(email: string): Promise<string> {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Password1' }) });
  if (!r.ok) throw new Error(`login failed for ${email} (${r.status}). Did you run "npm run demo"?`);
  return ((await r.json()) as { token: string }).token;
}

const tokens = await Promise.all(EMAILS.map(login));
console.log(`[simulate] ${tokens.length} drivers online. Ctrl+C to stop.`);

// each driver starts at a different stop and heads for the next one
const state = tokens.map((_, i) => ({ from: i % STOPS.length, t: Math.random() }));
const STEP = 0.012; // fraction of a leg per ping

setInterval(() => {
  tokens.forEach(async (token, i) => {
    const s = state[i]!;
    s.t += STEP;
    if (s.t >= 1) {
      s.t = 0;
      s.from = (s.from + 1) % STOPS.length;
    }
    const a = STOPS[s.from]!;
    const b = STOPS[(s.from + 1) % STOPS.length]!;
    const lat = a[0] + (b[0] - a[0]) * s.t + (Math.random() - 0.5) * 0.0004;
    const lng = a[1] + (b[1] - a[1]) * s.t + (Math.random() - 0.5) * 0.0004;
    const heading = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    await fetch(`${API}/driver/location`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ lat, lng, speed: 8 + Math.random() * 6, heading: (heading + 360) % 360, accuracy: 6 }),
    }).catch(() => {});
  });
}, 5000);
