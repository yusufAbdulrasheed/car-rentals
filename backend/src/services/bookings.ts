import { BookingModel, CarModel, DriverModel, PaymentModel, UserModel } from '../models.js';
import { toApi, type Booking, type BookingStatus, type Car, type Driver, type Payment, type User } from '../types.js';
import { round2, todayString } from '../utils/dates.js';
import { HttpError } from '../utils/errors.js';
import { notifyBooking } from './notify.js';
import { lateCharge } from './pricing.js';

export const TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['active', 'cancelled'],
  active: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

const ids = <T>(list: (T | null | undefined)[]) => [...new Set(list.filter((x): x is T => !!x))];

/**
 * Turn bookings into what the UI needs in one go: the car, the customer (admin only), the assigned
 * driver, and the money picture. Related records are fetched in bulk, never one by one.
 */
export async function expandBookings(list: Booking[], withUser: boolean) {
  if (list.length === 0) return [];
  const bookingIds = list.map((b) => b._id);
  const [cars, users, drivers, payments] = await Promise.all([
    CarModel.find({ _id: { $in: ids(list.map((b) => b.carId)) } }).lean<Car[]>(),
    withUser ? UserModel.find({ _id: { $in: ids(list.map((b) => b.userId)) } }).lean<User[]>() : [],
    DriverModel.find({ _id: { $in: ids(list.map((b) => b.driverId)) } }).lean<Driver[]>(),
    PaymentModel.find({ bookingId: { $in: bookingIds }, status: 'paid' }).lean<Payment[]>(),
  ]);
  const driverUsers = await UserModel.find({ _id: { $in: drivers.map((d) => d.userId) } }).lean<User[]>();
  const carBy = new Map(cars.map((c) => [c._id, c]));
  const userBy = new Map(users.map((u) => [u._id, u]));
  const driverBy = new Map(drivers.map((d) => [d._id, d]));
  const driverUserBy = new Map(driverUsers.map((u) => [u._id, u]));

  const today = todayString();
  return list.map((b) => {
    const car = carBy.get(b.carId);
    const user = userBy.get(b.userId);
    const drv = b.driverId ? driverBy.get(b.driverId) : undefined;
    const mine = payments.filter((p) => p.bookingId === b._id);
    const paid = round2(mine.filter((p) => p.kind !== 'deposit').reduce((s, p) => s + p.amount, 0));
    const depositHeld = round2(mine.filter((p) => p.kind === 'deposit').reduce((s, p) => s + p.amount, 0));
    const due = round2(b.totalPrice + b.lateFee);
    const paymentStatus = b.status === 'cancelled' && paid === 0 ? 'none' : paid <= 0 ? 'unpaid' : paid + 0.005 >= due ? 'paid' : 'partial';
    const depositStatus = b.deposit <= 0 ? 'none' : b.depositRelease ? 'released' : depositHeld + 0.005 >= b.deposit ? 'held' : 'pending';
    const overdueDays = b.status === 'active' && b.endDate < today ? Math.round((Date.parse(today) - Date.parse(b.endDate)) / 86_400_000) : 0;
    const { passwordHash: _pw, ...u } = (user ?? {}) as Partial<User>;
    void _pw;
    return {
      ...toApi(b),
      car: car && { id: car._id, make: car.make, model: car.model, year: car.year, imageUrl: car.imageUrl, category: car.category },
      ...(withUser ? { user: user && { id: user._id, name: u.name, email: u.email, phone: u.phone ?? '' } } : {}),
      driver: drv ? { id: drv._id, name: driverUserBy.get(drv.userId)?.name ?? 'Driver', phone: drv.phone } : null,
      paid,
      due,
      paymentStatus,
      depositHeld,
      depositStatus,
      overdueDays,
    };
  });
}

export async function expandBooking(b: Booking, withUser: boolean) {
  return (await expandBookings([b], withUser))[0]!;
}

/**
 * Move a booking to its next status. The update only applies if the booking is still in the status we
 * read, so two people clicking at once can't both win. Handles the late fee when the car comes back.
 */
export async function changeStatus(id: string, next: BookingStatus, allowedFrom?: BookingStatus[]): Promise<Booking> {
  const b = await BookingModel.findById(id).lean<Booking>();
  if (!b) throw HttpError.notFound('Booking not found');
  const allowed = TRANSITIONS[b.status].includes(next) && (!allowedFrom || allowedFrom.includes(b.status));
  if (!allowed) throw HttpError.conflict(`Cannot change a ${b.status} booking to ${next}`);

  const set: Partial<Booking> = { status: next };
  if (next === 'completed') {
    const returnedOn = todayString();
    set.returnedOn = returnedOn;
    Object.assign(set, lateCharge(b.endDate, returnedOn, b.rate || b.totalPrice / Math.max(b.days, 1)));
  }
  const updated = await BookingModel.findOneAndUpdate({ _id: id, status: b.status }, { $set: set }, { new: true }).lean<Booking>();
  if (!updated) throw HttpError.conflict('This booking was just changed by someone else. Refresh and try again.');

  if (next === 'confirmed') notifyBooking('booking_confirmed', updated);
  else if (next === 'active') notifyBooking('trip_started', updated);
  else if (next === 'completed') notifyBooking('trip_completed', updated);
  else if (next === 'cancelled') notifyBooking('booking_cancelled', updated);
  return updated;
}
