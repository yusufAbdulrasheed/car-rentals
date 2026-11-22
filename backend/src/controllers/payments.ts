import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { BookingModel, CarModel, PaymentModel, UserModel } from '../models.js';
import { withLock } from '../services/availability.js';
import { notifyBooking } from '../services/notify.js';
import { toApi, type Booking, type Car, type Payment, type User } from '../types.js';
import { round2 } from '../utils/dates.js';
import { HttpError } from '../utils/errors.js';

async function expand(list: Payment[]) {
  const bookings = await BookingModel.find({ _id: { $in: [...new Set(list.map((p) => p.bookingId))] } }).lean<Booking[]>();
  const [cars, users] = await Promise.all([
    CarModel.find({ _id: { $in: [...new Set(bookings.map((b) => b.carId))] } }).lean<Car[]>(),
    UserModel.find({ _id: { $in: [...new Set(list.map((p) => p.userId))] } }).lean<User[]>(),
  ]);
  const bookingBy = new Map(bookings.map((b) => [b._id, b]));
  const carBy = new Map(cars.map((c) => [c._id, c]));
  const userBy = new Map(users.map((u) => [u._id, u]));
  return list.map((p) => {
    const b = bookingBy.get(p.bookingId);
    const car = b && carBy.get(b.carId);
    const u = userBy.get(p.userId);
    return {
      ...toApi(p),
      booking: b && { id: b._id, startDate: b.startDate, endDate: b.endDate, totalPrice: b.totalPrice },
      car: car && { id: car._id, make: car.make, model: car.model },
      user: u && { id: u._id, name: u.name, email: u.email },
    };
  });
}

export async function listPayments(_req: Request, res: Response) {
  const list = await PaymentModel.find().sort({ createdAt: -1 }).lean<Payment[]>();
  res.json({ items: await expand(list) });
}

const sum = (list: Payment[]) => round2(list.reduce((s, p) => s + p.amount, 0));

export async function recordPayment(req: Request, res: Response) {
  const b = await BookingModel.findById(req.params['id']).lean<Booking>();
  if (!b) throw HttpError.notFound('Booking not found');
  if (b.status === 'cancelled') throw HttpError.conflict('A cancelled booking cannot take payments');
  const { amount, method, note, kind } = req.body as { amount: number; method: Payment['method']; note: string; kind: 'rental' | 'deposit' };

  // check the balance and write the payment under a lock, so a double click can't take the same money twice
  const payment = await withLock(`booking:${b._id}`, async () => {
  const paid = await PaymentModel.find({ bookingId: b._id, status: 'paid' }).lean<Payment[]>();
  if (kind === 'deposit') {
    if (b.deposit <= 0) throw HttpError.conflict('This booking has no security deposit');
    if (b.depositRelease) throw HttpError.conflict('The deposit has already been settled');
    const due = round2(b.deposit - sum(paid.filter((p) => p.kind === 'deposit')));
    if (due <= 0) throw HttpError.conflict('The deposit has been paid in full');
    if (amount > due) throw HttpError.badRequest(`Amount is more than the deposit still due (${due})`);
  } else {
    const due = round2(b.totalPrice + b.lateFee - sum(paid.filter((p) => p.kind !== 'deposit')));
    if (due <= 0) throw HttpError.conflict('This booking is already paid in full');
    if (amount > due) throw HttpError.badRequest(`Amount is more than the balance due (${due})`);
  }

  return (await PaymentModel.create({ bookingId: b._id, userId: b.userId, kind, amount, method, status: 'paid', reference: `PAY-${randomUUID().slice(0, 8).toUpperCase()}`, note })).toObject() as Payment;
  });
  notifyBooking('payment_received', b, { amount });
  res.status(201).json({ payment: (await expand([payment]))[0] });
}

export async function refundPayment(req: Request, res: Response) {
  // flip paid -> refunded only if it is still paid, so a double click can't refund twice
  const payment = await PaymentModel.findOneAndUpdate({ _id: req.params['id'], status: 'paid' }, { $set: { status: 'refunded' } }, { new: true }).lean<Payment>();
  if (!payment) {
    if (await PaymentModel.exists({ _id: req.params['id'] })) throw HttpError.conflict('Already refunded');
    throw HttpError.notFound('Payment not found');
  }
  res.json({ payment: (await expand([payment]))[0] });
}
