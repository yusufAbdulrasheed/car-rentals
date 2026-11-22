import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { config } from '../config/index.js';
import { BookingModel, CarModel, PaymentModel, PromoModel } from '../models.js';
import { isCarFree, isDriverFree, withLock } from '../services/availability.js';
import { changeStatus, expandBooking, expandBookings } from '../services/bookings.js';
import { notifyBooking } from '../services/notify.js';
import { quote as priceQuote } from '../services/pricing.js';
import { BLOCKING_STATUSES, type Booking, type BookingStatus, type Car, type Payment } from '../types.js';
import { daysBetween, round2, todayString } from '../utils/dates.js';
import { HttpError } from '../utils/errors.js';

async function carFor(id: string): Promise<Car> {
  const car = await CarModel.findById(id).lean<Car>();
  if (!car) throw HttpError.notFound('Car not found');
  return car;
}

function checkDates(startDate: string, endDate: string) {
  if (startDate < todayString()) throw HttpError.badRequest('Pickup date cannot be in the past');
  const days = daysBetween(startDate, endDate);
  if (days < 1) throw HttpError.badRequest('Return date must be after pickup date');
  if (days > config.maxRentalDays) throw HttpError.badRequest(`Bookings are limited to ${config.maxRentalDays} days`);
  return days;
}

/** Price preview for the booking form. Public, so people can see the total before they sign in. */
export async function quote(_req: Request, res: Response) {
  const q = res.locals['query'] as { carId: string; startDate: string; endDate: string; withDriver: boolean; promo: string };
  checkDates(q.startDate, q.endDate);
  const car = await carFor(q.carId);
  res.json({ quote: await priceQuote(car, q.startDate, q.endDate, q.withDriver, q.promo) });
}

export async function createBooking(req: Request, res: Response) {
  const { carId, startDate, endDate, withDriver, promoCode } = req.body as { carId: string; startDate: string; endDate: string; withDriver: boolean; promoCode: string };
  checkDates(startDate, endDate);

  const booking = await withLock(`car:${carId}`, async () => {
    const car = await CarModel.findById(carId).lean<Car>();
    if (!car || !car.available) throw HttpError.notFound('Car not found or not available');
    if (!(await isCarFree(carId, startDate, endDate))) throw HttpError.conflict('This car is already booked for the selected dates');

    // Prices are always computed here — the client never supplies them.
    const q = await priceQuote(car, startDate, endDate, withDriver, promoCode);
    if (q.promo) {
      // use one redemption, but only if the code still has some left (atomic, so a limited code can't be oversold)
      const used = await PromoModel.findOneAndUpdate({ code: q.promo.code, active: true, $or: [{ maxUses: 0 }, { $expr: { $lt: ['$used', '$maxUses'] } }] }, { $inc: { used: 1 } });
      if (!used) throw HttpError.badRequest('That promo code has just been used up');
    }
    return (
      await BookingModel.create({
        carId,
        userId: req.auth!.userId,
        startDate,
        endDate,
        days: q.days,
        rate: q.rate,
        driverRate: q.driverRate,
        withDriver,
        driverFee: q.driverFee,
        promoCode: q.promo?.code ?? '',
        discount: q.discount,
        totalPrice: q.total,
        deposit: q.deposit,
        status: 'pending',
      })
    ).toObject() as Booking;
  });

  notifyBooking('booking_created', booking);
  res.status(201).json({ booking: await expandBooking(booking, false) });
}

export async function myBookings(req: Request, res: Response) {
  const list = await BookingModel.find({ userId: req.auth!.userId }).sort({ createdAt: -1 }).lean<Booking[]>();
  res.json({ items: await expandBookings(list, false) });
}

export async function allBookings(_req: Request, res: Response) {
  const list = await BookingModel.find().sort({ createdAt: -1 }).lean<Booking[]>();
  res.json({ items: await expandBookings(list, true) });
}

export async function cancelBooking(req: Request, res: Response) {
  const isAdmin = req.auth!.role === 'admin';
  const booking = await BookingModel.findById(req.params['id']).lean<Booking>();
  // return 404 (not 403) for other users' bookings so ids can't be probed
  if (!booking || (!isAdmin && booking.userId !== req.auth!.userId)) throw HttpError.notFound('Booking not found');
  if (!BLOCKING_STATUSES.includes(booking.status)) throw HttpError.conflict(`A ${booking.status} booking cannot be cancelled`);
  if (!isAdmin && booking.status === 'active') throw HttpError.conflict('Rental already started — please contact us to end it early');
  const updated = await changeStatus(booking._id, 'cancelled');
  res.json({ booking: await expandBooking(updated, isAdmin) });
}

export async function updateBookingStatus(req: Request, res: Response) {
  const next = (req.body as { status: BookingStatus }).status;
  const updated = await changeStatus(String(req.params['id']), next);
  res.json({ booking: await expandBooking(updated, true) });
}

// ------------------------------------------------------------------ extensions

/** A customer asks to keep the car longer. Staff then approve or decline it. */
export async function requestExtension(req: Request, res: Response) {
  const { newEndDate, note } = req.body as { newEndDate: string; note: string };
  const b = await BookingModel.findById(req.params['id']).lean<Booking>();
  if (!b || b.userId !== req.auth!.userId) throw HttpError.notFound('Booking not found');
  if (b.status !== 'confirmed' && b.status !== 'active') throw HttpError.conflict('Only a confirmed or active booking can be extended');
  if (newEndDate <= b.endDate) throw HttpError.badRequest('The new return date must be after the current one');
  if (daysBetween(b.startDate, newEndDate) > config.maxRentalDays) throw HttpError.badRequest(`Bookings are limited to ${config.maxRentalDays} days`);

  const updated = await BookingModel.findByIdAndUpdate(b._id, { $set: { extensionRequest: { newEndDate, note, requestedAt: new Date().toISOString() } } }, { new: true }).lean<Booking>();
  notifyBooking('extension_requested', updated!);
  res.json({ booking: await expandBooking(updated!, false) });
}

/** Moves the return date, re-checking the car and driver, and adds the extra days to the total. */
async function applyExtension(id: string, newEndDate: string): Promise<Booking> {
  const first = await BookingModel.findById(id).lean<Booking>();
  if (!first) throw HttpError.notFound('Booking not found');
  const keys = [`car:${first.carId}`, ...(first.driverId ? [`driver:${first.driverId}`] : [])];
  // take locks in a fixed order so two extensions can't wait on each other forever
  const run = (i: number): Promise<Booking> => (i >= keys.length ? doExtend() : withLock(keys[i]!, () => run(i + 1)));

  async function doExtend(): Promise<Booking> {
    const b = await BookingModel.findById(id).lean<Booking>();
    if (!b) throw HttpError.notFound('Booking not found');
    if (b.status !== 'confirmed' && b.status !== 'active') throw HttpError.conflict('Only a confirmed or active booking can be extended');
    if (newEndDate <= b.endDate) throw HttpError.badRequest('The new return date must be after the current one');
    if (daysBetween(b.startDate, newEndDate) > config.maxRentalDays) throw HttpError.badRequest(`Bookings are limited to ${config.maxRentalDays} days`);
    // the extra days are what must be free: from the old return date to the new one
    if (!(await isCarFree(b.carId, b.endDate, newEndDate, b._id))) throw HttpError.conflict('The car is already booked or in service during the extra days');
    if (b.driverId && !(await isDriverFree(b.driverId, b.endDate, newEndDate, b._id))) throw HttpError.conflict('The assigned driver has another booking during the extra days');
    const extra = daysBetween(b.endDate, newEndDate);
    const updated = await BookingModel.findByIdAndUpdate(
      b._id,
      {
        $set: {
          endDate: newEndDate,
          days: b.days + extra,
          totalPrice: round2(b.totalPrice + extra * (b.rate + b.driverRate)),
          driverFee: round2(b.driverFee + extra * b.driverRate),
          extensionRequest: null,
          overdueNotified: false,
        },
      },
      { new: true },
    ).lean<Booking>();
    return updated!;
  }
  return run(0);
}

/** Staff extend a booking directly (for example after a phone call). */
export async function extendBooking(req: Request, res: Response) {
  const updated = await applyExtension(String(req.params['id']), (req.body as { newEndDate: string }).newEndDate);
  notifyBooking('extension_approved', updated);
  res.json({ booking: await expandBooking(updated, true) });
}

export async function decideExtension(req: Request, res: Response) {
  const { approve, reason } = req.body as { approve: boolean; reason: string };
  const b = await BookingModel.findById(req.params['id']).lean<Booking>();
  if (!b) throw HttpError.notFound('Booking not found');
  if (!b.extensionRequest) throw HttpError.conflict('There is no extension request on this booking');

  if (approve) {
    const updated = await applyExtension(b._id, b.extensionRequest.newEndDate);
    notifyBooking('extension_approved', updated);
    res.json({ booking: await expandBooking(updated, true) });
    return;
  }
  const updated = await BookingModel.findByIdAndUpdate(b._id, { $set: { extensionRequest: null } }, { new: true }).lean<Booking>();
  notifyBooking('extension_declined', updated!, { detail: reason ? `${reason}. ` : '' });
  res.json({ booking: await expandBooking(updated!, true) });
}

// ------------------------------------------------------------------ deposit

/** Settle the security deposit after the rental: give it back, minus anything kept for damage or late fees. */
export async function releaseDeposit(req: Request, res: Response) {
  const { deduction, reason } = req.body as { deduction: number; reason: string };
  const b = await BookingModel.findById(req.params['id']).lean<Booking>();
  if (!b) throw HttpError.notFound('Booking not found');
  if (b.status !== 'completed' && b.status !== 'cancelled') throw HttpError.conflict('The deposit can be settled once the booking is completed or cancelled');
  if (b.depositRelease) throw HttpError.conflict('This deposit has already been settled');

  const held = await PaymentModel.find({ bookingId: b._id, kind: 'deposit', status: 'paid' }).lean<Payment[]>();
  const total = round2(held.reduce((s, p) => s + p.amount, 0));
  if (total <= 0) throw HttpError.conflict('No deposit has been received for this booking');
  if (deduction > total) throw HttpError.badRequest(`The deduction can't be more than the deposit held (${total})`);
  if (deduction > 0 && !reason) throw HttpError.badRequest('Give a reason for keeping part of the deposit');

  // claim the settlement first, so a double click can't pay out twice
  const claimed = await BookingModel.findOneAndUpdate(
    { _id: b._id, depositRelease: null },
    { $set: { depositRelease: { at: new Date().toISOString(), refunded: round2(total - deduction), deducted: deduction, reason } } },
    { new: true },
  ).lean<Booking>();
  if (!claimed) throw HttpError.conflict('This deposit has already been settled');

  await PaymentModel.updateMany({ _id: { $in: held.map((p) => p._id) } }, { $set: { status: 'refunded' } });
  if (deduction > 0) {
    // money kept becomes ordinary income, so it shows up in revenue
    await PaymentModel.create({ bookingId: b._id, userId: b.userId, kind: 'fee', amount: deduction, method: held[0]!.method, status: 'paid', reference: `PAY-${randomUUID().slice(0, 8).toUpperCase()}`, note: `Kept from deposit: ${reason}` });
  }
  notifyBooking('deposit_released', claimed);
  res.json({ booking: await expandBooking(claimed, true) });
}
