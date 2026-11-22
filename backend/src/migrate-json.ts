/**
 * One-off: copy the old JSON database (backend/data/db.json) into MongoDB.
 *
 *   npm run migrate:json                       reads ./data/db.json
 *   npm run migrate:json -- path/to/db.json
 *
 * Ids are kept, so nothing the old data points at breaks. It is safe to run twice: records are
 * matched by id and overwritten, never duplicated. If Cloudinary is configured, photos that were
 * uploaded to this machine are sent to Cloudinary and the cars are updated to the new addresses.
 */
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config/index.js';
import { BookingModel, CarModel, connectDb, disconnectDb, DriverModel, PaymentModel, TrailModel, UserModel } from './models.js';
import { LOCAL_PREFIX, saveImage, sniff, UPLOAD_DIR } from './services/storage.js';
import { round2 } from './utils/dates.js';

type Row = Record<string, unknown> & { id: string };
interface Old {
  users?: Row[];
  cars?: (Row & { imageUrl?: string; images?: string[] })[];
  bookings?: Row[];
  payments?: Row[];
  drivers?: Row[];
  trail?: (Row & { at: string })[];
}

const file = path.resolve(process.argv[2] ?? './data/db.json');
if (!fs.existsSync(file)) {
  console.error(`Cannot find ${file}`);
  process.exit(1);
}
const old = JSON.parse(fs.readFileSync(file, 'utf8')) as Old;

/** Re-host a photo that lives in the old local uploads folder. External links are left alone. */
const moved = new Map<string, string>();
async function rehost(url: string): Promise<string> {
  if (!config.cloudinary.enabled || !url.startsWith(LOCAL_PREFIX)) return url;
  const known = moved.get(url);
  if (known) return known;
  const local = path.join(UPLOAD_DIR, path.basename(url));
  const dir = path.join(path.dirname(file), 'uploads', path.basename(url));
  const src = fs.existsSync(local) ? local : fs.existsSync(dir) ? dir : null;
  if (!src) return url;
  const buf = fs.readFileSync(src);
  const ext = sniff(buf);
  if (!ext) return url;
  const next = await saveImage(buf, ext, 'cars');
  moved.set(url, next);
  return next;
}

const withId = ({ id, ...rest }: Row) => ({ _id: id, ...rest });
async function upsertAll<T extends { _id: string }>(model: { bulkWrite: (ops: never[]) => Promise<unknown> }, rows: T[]) {
  if (rows.length === 0) return;
  await model.bulkWrite(rows.map((r) => ({ replaceOne: { filter: { _id: r._id }, replacement: r, upsert: true } })) as never[]);
}

await connectDb();

await upsertAll(UserModel, (old.users ?? []).map((u) => ({ phone: '', ...withId(u) })));

const cars = [];
for (const c of old.cars ?? []) {
  const imageUrl = await rehost(c.imageUrl ?? '');
  const images = await Promise.all((c.images ?? []).map(rehost));
  cars.push({ deposit: 0, ratingAvg: 0, ratingCount: 0, blocks: [], ...withId(c), imageUrl, images });
}
await upsertAll(CarModel, cars);

await upsertAll(
  BookingModel,
  (old.bookings ?? []).map((b) => {
    const days = Number(b.days) || 1;
    const total = Number(b.totalPrice) || 0;
    const driverFee = Number(b.driverFee) || 0;
    const driverRate = b.withDriver ? driverFee / days : 0;
    return {
      withDriver: false,
      driverFee: 0,
      driverId: null,
      promoCode: '',
      discount: 0,
      deposit: 0,
      depositRelease: null,
      lateFee: 0,
      lateDays: 0,
      returnedOn: null,
      extensionRequest: null,
      reminderSent: true,
      overdueNotified: true,
      // old bookings did not store the daily rate, so work it back from the total
      rate: round2(total / days - driverRate),
      driverRate,
      ...withId(b),
    };
  }),
);
await upsertAll(PaymentModel, (old.payments ?? []).map((p) => ({ kind: 'rental', ...withId(p) })));
await upsertAll(DriverModel, (old.drivers ?? []).map(withId));
if (old.trail?.length) {
  // old trail points had no id of their own; give them one and let MongoDB expire them a week after they were recorded
  await TrailModel.insertMany(old.trail.filter((t) => Date.parse(t.at) > Date.now() - 7 * 86_400_000).map((t) => ({ ...t, expireAt: new Date(Date.parse(t.at) + 7 * 86_400_000) })));
}

console.log(
  `[migrate] ${old.users?.length ?? 0} users, ${cars.length} cars, ${old.bookings?.length ?? 0} bookings, ${old.payments?.length ?? 0} payments, ${old.drivers?.length ?? 0} drivers copied` +
    (moved.size ? `, ${moved.size} photos moved to Cloudinary` : ''),
);
await disconnectDb();
