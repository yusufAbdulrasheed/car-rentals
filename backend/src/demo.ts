/**
 * Optional: fills the database with sample customers, drivers, bookings, payments, reviews, promo codes
 * and inspections so every admin screen has something to show. Never run it on a real database.
 *
 *   npm run demo        add the sample data (only into a database with no bookings yet)
 *   npm run simulate    with the API running, make the demo drivers move around Lagos live
 */
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from './config/index.js';
import { BookingModel, CarModel, connectDb, disconnectDb, DriverModel, InspectionModel, PaymentModel, PromoModel, ReviewModel, UserModel } from './models.js';
import { seedIfEmpty } from './seed.js';
import { lateCharge } from './services/pricing.js';
import type { Booking, BookingStatus, Car, Driver, Payment, User } from './types.js';
import { addDays as addDaysStr, round2 } from './utils/dates.js';

await connectDb();
await seedIfEmpty();

if ((await BookingModel.estimatedDocumentCount()) > 0 || (await UserModel.countDocuments({ role: { $ne: 'admin' } })) > 0) {
  console.log('[demo] This database already has customers or bookings. Not adding sample data.');
  await disconnectDb();
  process.exit(0);
}

// small deterministic generator so the sample data is the same every time
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;

const cars = await CarModel.find().lean<Car[]>();
const hash = await bcrypt.hash('Password1', 10);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 864e5);
const today = new Date();
const todayStr = iso(today);

// ---- customers ----
const NAMES = ['Adaeze Okafor', 'Tunde Bakare', 'Ngozi Eze', 'Ibrahim Musa', 'Funke Adeyemi', 'Chidi Nwosu', 'Halima Yusuf', 'Emeka Obi', 'Bisi Ogunleye', 'Segun Alade', 'Amaka Nnadi', 'Yusuf Danjuma'];
const users = (await UserModel.insertMany(
  NAMES.map((name, i) => ({
    name,
    email: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`,
    phone: `+23480355501${String(10 + i).padStart(2, '0')}`,
    passwordHash: hash,
    role: 'user',
    createdAt: new Date(Date.now() - rnd() * 200 * 864e5).toISOString(),
  })),
)).map((d) => d.toObject() as User);

// ---- drivers ----
const DRIVERS = [
  { name: 'Kunle Adebayo', phone: '+234 803 555 0142', licence: 'LAG-48213907' },
  { name: 'Sule Garba', phone: '+234 806 555 0177', licence: 'LAG-17760342' },
  { name: 'Obinna Chukwu', phone: '+234 802 555 0119', licence: 'ENU-90412265' },
  { name: 'Femi Lawal', phone: '+234 809 555 0163', licence: 'LAG-33018854' },
];
const drivers: Driver[] = [];
for (const d of DRIVERS) {
  const u = (await UserModel.create({ name: d.name, email: `${d.name.toLowerCase().split(' ')[0]}.driver@example.com`, phone: d.phone, passwordHash: hash, role: 'driver' })).toObject() as User;
  drivers.push(
    (await DriverModel.create({ userId: u._id, phone: d.phone, licenseNumber: d.licence, licenseExpiry: `${today.getFullYear() + 2}-06-30`, active: true, location: null })).toObject() as Driver,
  );
}

// ---- promo codes ----
await PromoModel.insertMany([
  { code: 'WELCOME10', type: 'percent', value: 10, minDays: 1, maxUses: 0, used: 6, validFrom: null, validTo: null, active: true },
  { code: 'WEEKEND5K', type: 'fixed', value: 5000, minDays: 2, maxUses: 50, used: 12, validFrom: null, validTo: iso(addDays(today, 60)), active: true },
  { code: 'OLDSALE', type: 'percent', value: 25, minDays: 1, maxUses: 20, used: 20, validFrom: null, validTo: iso(addDays(today, -30)), active: false },
]);

// ---- bookings ----
const bookings: Booking[] = [];
const payments: Omit<Payment, '_id'>[] = [];
const booksFor = (carId: string, s: string, e: string, driverId?: string | null) =>
  bookings.some((b) => b.status !== 'cancelled' && ((b.carId === carId) || (driverId && b.driverId === driverId)) && s < b.endDate && b.startDate < e);

function add(opts: { car: Car; user: User; start: Date; days: number; created: Date; status: BookingStatus; withDriver?: boolean; promo?: boolean; late?: number }) {
  const { car, user, start, days, created, status } = opts;
  const end = addDays(start, days);
  const s = iso(start);
  const e = iso(end);
  if (booksFor(car._id, s, e)) return null;
  const withDriver = !!opts.withDriver;
  const driverRate = withDriver ? config.driverFeePerDay : 0;
  const driver = withDriver && status !== 'cancelled' ? drivers.find((d) => !booksFor('', s, e, d._id)) : undefined;
  const discount = opts.promo ? round2(days * car.pricePerDay * 0.1) : 0;
  const late = status === 'completed' && opts.late ? lateCharge(e, addDaysStr(e, opts.late), car.pricePerDay) : { lateDays: 0, lateFee: 0 };
  const b: Booking = {
    _id: randomUUID(),
    carId: car._id,
    userId: user._id,
    startDate: s,
    endDate: e,
    days,
    rate: car.pricePerDay,
    driverRate,
    withDriver,
    driverFee: days * driverRate,
    promoCode: opts.promo ? 'WELCOME10' : '',
    discount,
    totalPrice: round2(days * (car.pricePerDay + driverRate) - discount),
    deposit: car.deposit,
    depositRelease: null,
    lateFee: late.lateFee,
    lateDays: late.lateDays,
    returnedOn: status === 'completed' ? addDaysStr(e, late.lateDays) : null,
    extensionRequest: null,
    driverId: driver?._id ?? null,
    status,
    reminderSent: status !== 'pending' && status !== 'confirmed',
    overdueNotified: false,
    createdAt: created.toISOString(),
  };
  bookings.push(b);
  return b;
}

for (let i = 0; i < 46; i++) {
  const created = addDays(today, -Math.floor(rnd() * 190));
  const start = addDays(created, 1 + Math.floor(rnd() * 6));
  const days = 1 + Math.floor(rnd() * 9);
  const end = addDays(start, days);
  let status: BookingStatus;
  if (end < today) status = rnd() < 0.12 ? 'cancelled' : 'completed';
  else if (start <= today) status = 'active';
  else status = rnd() < 0.5 ? 'pending' : 'confirmed';
  add({ car: pick(cars), user: pick(users), start, days, created, status, withDriver: rnd() < 0.35, promo: rnd() < 0.15, late: rnd() < 0.1 ? 1 + Math.floor(rnd() * 2) : 0 });
}

// A few hand-made situations so the new admin features have something to act on.
const spare = cars.filter((c) => !bookings.some((b) => b.carId === c._id && b.status !== 'cancelled' && b.endDate > todayStr));
const overdueCar = spare[0] ?? cars[0]!;
const overdue = add({ car: overdueCar, user: users[0]!, start: addDays(today, -6), days: 4, created: addDays(today, -8), status: 'active' });
const extCar = spare[1] ?? cars[1]!;
const ext = add({ car: extCar, user: users[1]!, start: addDays(today, -1), days: 3, created: addDays(today, -4), status: 'active' });
if (ext) ext.extensionRequest = { newEndDate: addDaysStr(ext.endDate, 2), note: 'Meeting ran longer than planned', requestedAt: new Date().toISOString() };
const soonCar = spare[2] ?? cars[2]!;
const tomorrow = add({ car: soonCar, user: users[2]!, start: addDays(today, 1), days: 2, created: addDays(today, -2), status: 'confirmed', withDriver: true });

// ---- payments ----
const ref = () => `PAY-${randomUUID().slice(0, 8).toUpperCase()}`;
const METHODS = ['transfer', 'card', 'cash'] as const;
for (const b of bookings) {
  const created = new Date(b.createdAt);
  const due = round2(b.totalPrice + b.lateFee);
  const share = b.status === 'completed' || b.status === 'active' ? (rnd() < 0.85 ? 1 : 0.5) : b.status === 'confirmed' ? (rnd() < 0.6 ? 0.4 : 0) : 0;
  if (share > 0) payments.push({ bookingId: b._id, userId: b.userId, kind: 'rental', amount: Math.round(due * share), method: pick(METHODS), status: 'paid', reference: ref(), note: '', createdAt: addDays(created, rnd() * 2).toISOString() });
  // security deposits for rentals that started
  if (b.deposit > 0 && (b.status === 'completed' || b.status === 'active') && rnd() < 0.8) {
    const settled = b.status === 'completed' && rnd() < 0.6;
    const keep = settled && rnd() < 0.25 ? 15000 : 0;
    payments.push({ bookingId: b._id, userId: b.userId, kind: 'deposit', amount: b.deposit, method: 'transfer', status: settled ? 'refunded' : 'paid', reference: ref(), note: '', createdAt: addDays(created, 1).toISOString() });
    if (settled) {
      b.depositRelease = { at: addDays(new Date(b.endDate), 1).toISOString(), refunded: b.deposit - keep, deducted: keep, reason: keep ? 'Scratch on the rear bumper' : '' };
      if (keep) payments.push({ bookingId: b._id, userId: b.userId, kind: 'fee', amount: keep, method: 'transfer', status: 'paid', reference: ref(), note: 'Kept from deposit: Scratch on the rear bumper', createdAt: b.depositRelease.at });
    }
  }
}
// the overdue rental is paid up; the one starting tomorrow has only paid its deposit
if (overdue) payments.push({ bookingId: overdue._id, userId: overdue.userId, kind: 'rental', amount: overdue.totalPrice, method: 'card', status: 'paid', reference: ref(), note: '', createdAt: addDays(today, -7).toISOString() });
if (tomorrow && tomorrow.deposit > 0) payments.push({ bookingId: tomorrow._id, userId: tomorrow.userId, kind: 'deposit', amount: tomorrow.deposit, method: 'transfer', status: 'paid', reference: ref(), note: '', createdAt: new Date().toISOString() });

await BookingModel.insertMany(bookings);
await PaymentModel.insertMany(payments);

// ---- reviews for a good share of the finished rentals ----
const COMMENTS = ['Clean car, smooth pick-up. Would rent again.', 'Great value and the driver was on time.', 'Car was fine but pick-up took a while.', 'Perfect for our family trip to Abuja.', 'Fuel gauge was lower than promised, otherwise good.', 'Fast, friendly, no surprises on the bill.'];
const done = bookings.filter((b) => b.status === 'completed' && rnd() < 0.6);
await ReviewModel.insertMany(done.map((b) => ({ bookingId: b._id, carId: b.carId, userId: b.userId, rating: rnd() < 0.7 ? 5 : rnd() < 0.5 ? 4 : 3, comment: pick(COMMENTS), hidden: false, createdAt: addDays(new Date(b.endDate), 1).toISOString() })));
for (const car of cars) {
  const rs = await ReviewModel.find({ carId: car._id }).lean();
  if (rs.length) await CarModel.updateOne({ _id: car._id }, { $set: { ratingAvg: Math.round((rs.reduce((s, r) => s + r.rating, 0) / rs.length) * 10) / 10, ratingCount: rs.length } });
}

// ---- inspections on rentals that have started (no photos: those come from real uploads) ----
const started = bookings.filter((b) => b.status === 'active' || b.status === 'completed').slice(0, 14);
for (const b of started) {
  await InspectionModel.create({ bookingId: b._id, kind: 'pickup', fuelLevel: 100, odometer: 20000 + Math.floor(rnd() * 40000), notes: 'Clean inside and out', damages: [], photos: [], byUserId: b.driverId ?? users[0]!._id, byRole: 'admin' });
  if (b.status === 'completed') {
    await InspectionModel.create({ bookingId: b._id, kind: 'return', fuelLevel: 50 + Math.floor(rnd() * 5) * 10, odometer: 20300 + Math.floor(rnd() * 40000), notes: '', damages: b.depositRelease?.deducted ? [{ note: 'Scratch on the rear bumper', charge: b.depositRelease.deducted }] : [], photos: [], byUserId: b.driverId ?? users[0]!._id, byRole: 'admin' });
  }
}

// ---- two cars in the workshop next week ----
for (const car of cars.slice(0, 2)) {
  const s = iso(addDays(today, 9));
  const e = iso(addDays(today, 12));
  if (!bookings.some((b) => b.carId === car._id && b.status !== 'cancelled' && s < b.endDate && b.startDate < e)) {
    await CarModel.updateOne({ _id: car._id }, { $push: { blocks: { id: randomUUID(), startDate: s, endDate: e, reason: pick(['Scheduled service', 'Brake pads and tyres', 'Air-conditioning repair']) } } });
  }
}

console.log(`[demo] added ${users.length} customers, ${drivers.length} drivers, ${bookings.length} bookings, ${payments.length} payments, ${done.length} reviews and 3 promo codes (password for everyone: Password1)`);
await disconnectDb();
