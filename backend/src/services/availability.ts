import { BookingModel, CarModel, LockModel } from '../models.js';
import { BLOCKING_STATUSES } from '../types.js';
import { addDays, todayString } from '../utils/dates.js';
import { HttpError } from '../utils/errors.js';

/**
 * Bookings that stop a car being taken for [start, end). A rental that is still out past its return
 * date keeps the car blocked until tomorrow, so an overdue car can't be promised to someone else today.
 */
function overlapFilter(start: string, end: string) {
  const tomorrow = addDays(todayString(), 1);
  return {
    status: { $in: BLOCKING_STATUSES },
    startDate: { $lt: end },
    // normally the booking's own end date decides; an active rental also blocks anything that starts before tomorrow
    $or: [{ endDate: { $gt: start } }, ...(tomorrow > start ? [{ status: 'active' as const }] : [])],
  };
}

/** True when the car has no booking and no service block on any of these dates. */
export async function isCarFree(carId: string, start: string, end: string, exceptBookingId?: string): Promise<boolean> {
  const clash = await BookingModel.exists({ carId, ...(exceptBookingId ? { _id: { $ne: exceptBookingId } } : {}), ...overlapFilter(start, end) });
  if (clash) return false;
  const blocked = await CarModel.exists({ _id: carId, blocks: { $elemMatch: { startDate: { $lt: end }, endDate: { $gt: start } } } });
  return !blocked;
}

/** Ids of every car that is NOT free for these dates (used to filter the catalogue in one query). */
export async function busyCarIds(start: string, end: string): Promise<string[]> {
  const [booked, blocked] = await Promise.all([
    BookingModel.distinct('carId', overlapFilter(start, end)),
    CarModel.distinct('_id', { blocks: { $elemMatch: { startDate: { $lt: end }, endDate: { $gt: start } } } }),
  ]);
  return [...new Set([...booked, ...blocked].map(String))];
}

export async function isDriverFree(driverId: string, start: string, end: string, exceptBookingId?: string): Promise<boolean> {
  return !(await BookingModel.exists({ driverId, ...(exceptBookingId ? { _id: { $ne: exceptBookingId } } : {}), ...overlapFilter(start, end) }));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Run `fn` while holding a named lock (stored in MongoDB, so it works across several server processes).
 * Used around "check availability, then write" so two customers can't book the same car at once.
 */
export async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  let got = false;
  for (let attempt = 0; attempt < 25 && !got; attempt++) {
    try {
      const now = new Date();
      // Take the lock if nobody holds it, or if the holder's lease has run out (crashed process).
      await LockModel.findOneAndUpdate({ _id: key, until: { $lt: now } }, { $set: { until: new Date(now.getTime() + 15_000) } }, { upsert: true });
      got = true;
    } catch (e) {
      // E11000: the lock document exists and is still held. Wait a moment and try again.
      if ((e as { code?: number }).code !== 11000) throw e;
      await sleep(80 + Math.random() * 80);
    }
  }
  if (!got) throw HttpError.conflict('The system is busy with another change to this car. Please try again in a moment.');
  try {
    return await fn();
  } finally {
    await LockModel.deleteOne({ _id: key }).catch(() => {});
  }
}
