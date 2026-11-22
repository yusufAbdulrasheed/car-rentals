import { BookingModel } from '../models.js';
import { addDays, todayString } from '../utils/dates.js';
import type { Booking } from '../types.js';
import { notifyBooking } from './notify.js';

/** Once an hour: remind about tomorrow's pick-ups, and flag cars that are past their return date. */
async function tick() {
  const today = todayString();

  // Claim each booking with an atomic flag flip, so two server processes never send the same reminder.
  const reminders = await BookingModel.find({ status: 'confirmed', startDate: addDays(today, 1), reminderSent: false }).select('_id').lean<Pick<Booking, '_id'>[]>();
  for (const { _id } of reminders) {
    const b = await BookingModel.findOneAndUpdate({ _id, reminderSent: false }, { $set: { reminderSent: true } }, { new: true }).lean<Booking>();
    if (b) notifyBooking('pickup_reminder', b);
  }

  const overdue = await BookingModel.find({ status: 'active', endDate: { $lt: today }, overdueNotified: false }).select('_id').lean<Pick<Booking, '_id'>[]>();
  for (const { _id } of overdue) {
    const b = await BookingModel.findOneAndUpdate({ _id, overdueNotified: false }, { $set: { overdueNotified: true } }, { new: true }).lean<Booking>();
    if (b) notifyBooking('overdue', b);
  }
}

export function startScheduler(): () => void {
  const run = () => void tick().catch((e) => console.error('[scheduler]', e));
  const first = setTimeout(run, 15_000);
  const every = setInterval(run, 60 * 60 * 1000);
  first.unref();
  every.unref();
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
