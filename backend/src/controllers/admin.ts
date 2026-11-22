import type { Request, Response } from 'express';
import { BookingModel, CarModel, DriverModel, NotificationModel, PaymentModel, UserModel } from '../models.js';
import { toApi, type Booking, type Car, type Driver, type Notification, type Payment, type User } from '../types.js';
import { round2, todayString } from '../utils/dates.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthKey = (iso: string) => iso.slice(0, 7); // YYYY-MM
const pct = (now: number, before: number) => (before === 0 ? (now === 0 ? 0 : 100) : Math.round(((now - before) / before) * 1000) / 10);
const ONLINE_MS = 2 * 60_000;

/** Everything the dashboard overview needs, in one request. */
export async function stats(_req: Request, res: Response) {
  const [bookings, payments, cars, customerCount, drivers] = await Promise.all([
    BookingModel.find().lean<Booking[]>(),
    PaymentModel.find().lean<Payment[]>(),
    CarModel.find().lean<Car[]>(),
    UserModel.countDocuments({ role: 'user' }),
    DriverModel.find().select('location').lean<Pick<Driver, 'location'>[]>(),
  ]);
  const today = todayString();

  // last 7 calendar months, oldest first
  const now = new Date();
  const months = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (6 - i), 1));
    return { key: d.toISOString().slice(0, 7), label: MONTHS[d.getUTCMonth()]!, bookings: 0, revenue: 0 };
  });
  for (const b of bookings) {
    const m = months.find((x) => x.key === monthKey(b.createdAt));
    if (m && b.status !== 'cancelled') m.bookings += 1;
  }
  // Revenue is money earned: rentals and kept fees. A security deposit is the customer's money until it is kept.
  const earned = payments.filter((p) => p.kind !== 'deposit');
  for (const p of earned) {
    const m = months.find((x) => x.key === monthKey(p.createdAt));
    if (m && p.status === 'paid') m.revenue += p.amount;
  }
  const cur = months[6]!;
  const prev = months[5]!;

  const paidBy = new Map<string, number>();
  for (const p of earned) if (p.status === 'paid') paidBy.set(p.bookingId, (paidBy.get(p.bookingId) ?? 0) + p.amount);

  const live = bookings.filter((b) => b.status !== 'cancelled');
  const revenue = earned.filter((p) => p.status === 'paid').reduce((s, p) => s + p.amount, 0);
  const refunded = earned.filter((p) => p.status === 'refunded').reduce((s, p) => s + p.amount, 0);
  const outstanding = live.reduce((s, b) => s + Math.max(0, b.totalPrice + b.lateFee - (paidBy.get(b._id) ?? 0)), 0);
  const depositsHeld = payments.filter((p) => p.kind === 'deposit' && p.status === 'paid').reduce((s, p) => s + p.amount, 0);

  const byStatus = { pending: 0, confirmed: 0, active: 0, completed: 0, cancelled: 0 };
  for (const b of bookings) byStatus[b.status] += 1;

  const carBy = new Map(cars.map((c) => [c._id, c]));
  const byCategory = new Map<string, number>();
  const byCar = new Map<string, { bookings: number; revenue: number }>();
  for (const b of live) {
    const car = carBy.get(b.carId);
    if (!car) continue;
    byCategory.set(car.category, (byCategory.get(car.category) ?? 0) + 1);
    const row = byCar.get(car._id) ?? { bookings: 0, revenue: 0 };
    row.bookings += 1;
    row.revenue += paidBy.get(b._id) ?? 0;
    byCar.set(car._id, row);
  }
  const topCars = [...byCar.entries()]
    .sort((a, b) => b[1].bookings - a[1].bookings || b[1].revenue - a[1].revenue)
    .slice(0, 5)
    .map(([id, v]) => {
      const c = carBy.get(id)!;
      return { id, make: c.make, model: c.model, imageUrl: c.imageUrl, ...v };
    });

  res.json({
    totals: {
      revenue: round2(revenue),
      refunded: round2(refunded),
      outstanding: round2(outstanding),
      depositsHeld: round2(depositsHeld),
      bookings: bookings.length,
      customers: customerCount,
      cars: cars.length,
      listedCars: cars.filter((c) => c.available).length,
      onTheRoad: byStatus.active,
      overdue: bookings.filter((b) => b.status === 'active' && b.endDate < today).length,
      extensionRequests: bookings.filter((b) => b.extensionRequest && (b.status === 'confirmed' || b.status === 'active')).length,
      drivers: drivers.length,
      driversOnline: drivers.filter((d) => d.location && Date.now() - Date.parse(d.location.at) < ONLINE_MS).length,
    },
    change: { bookings: pct(cur.bookings, prev.bookings), revenue: pct(cur.revenue, prev.revenue) },
    byStatus,
    months: months.map(({ key: _k, ...m }) => m),
    byCategory: [...byCategory.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count),
    topCars,
    today: {
      pickups: bookings.filter((b) => b.startDate === today && (b.status === 'pending' || b.status === 'confirmed')).length,
      returns: bookings.filter((b) => b.endDate === today && b.status === 'active').length,
    },
  });
}

export async function customers(_req: Request, res: Response) {
  const [users, bookings, payments] = await Promise.all([
    UserModel.find({ role: 'user' }).lean<User[]>(),
    BookingModel.find().select('userId createdAt').lean<Pick<Booking, 'userId' | 'createdAt'>[]>(),
    PaymentModel.find({ status: 'paid', kind: { $ne: 'deposit' } }).select('userId amount').lean<Pick<Payment, 'userId' | 'amount'>[]>(),
  ]);
  const items = users
    .map((u) => {
      const mine = bookings.filter((b) => b.userId === u._id);
      const last = mine.map((b) => b.createdAt).sort().at(-1) ?? null;
      return {
        id: u._id,
        name: u.name,
        email: u.email,
        phone: u.phone ?? '',
        joined: u.createdAt,
        bookings: mine.length,
        spent: round2(payments.filter((p) => p.userId === u._id).reduce((s, p) => s + p.amount, 0)),
        lastBooking: last,
      };
    })
    .sort((a, b) => b.spent - a.spent || b.bookings - a.bookings);
  res.json({ items });
}

/** The log of every email and SMS the system tried to send, including ones skipped because nothing is configured. */
export async function messages(_req: Request, res: Response) {
  const { limit } = res.locals['query'] as { limit: number };
  const items = await NotificationModel.find().sort({ createdAt: -1 }).limit(limit).lean<Notification[]>();
  res.json({ items: items.map(toApi) });
}

/** Cars with their bookings and service dates inside a window, for the calendar view. */
export async function calendar(_req: Request, res: Response) {
  const { from, to } = res.locals['query'] as { from: string; to: string };
  const [cars, bookings, users] = await Promise.all([
    CarModel.find().sort({ make: 1, model: 1 }).lean<Car[]>(),
    BookingModel.find({ status: { $in: ['pending', 'confirmed', 'active', 'completed'] }, startDate: { $lt: to }, endDate: { $gt: from } }).lean<Booking[]>(),
    UserModel.find({ role: 'user' }).select('name').lean<Pick<User, '_id' | 'name'>[]>(),
  ]);
  const name = new Map(users.map((u) => [u._id, u.name]));
  res.json({
    cars: cars.map((c) => ({
      id: c._id,
      make: c.make,
      model: c.model,
      imageUrl: c.imageUrl,
      available: c.available,
      blocks: c.blocks.filter((m) => m.startDate < to && m.endDate > from),
      bookings: bookings
        .filter((b) => b.carId === c._id)
        .map((b) => ({ id: b._id, startDate: b.startDate, endDate: b.endDate, status: b.status, customer: name.get(b.userId) ?? 'Customer', withDriver: b.withDriver })),
    })),
  });
}
