import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config/index.js';
import { CarModel, DriverModel, NotificationModel, UserModel } from '../models.js';
import type { Booking, Car, Driver, User } from '../types.js';

let transport: Transporter | null = null;
const mailer = () =>
  (transport ??= nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  }));

async function log(channel: 'email' | 'sms', event: string, to: string, subject: string, body: string, status: 'sent' | 'logged' | 'failed', error = '') {
  await NotificationModel.create({ channel, event, to, subject, body, status, error }).catch(() => {});
}

async function sendEmail(event: string, to: string, subject: string, text: string) {
  if (!config.smtp.enabled) {
    console.log(`[notify:email:not-configured] to=${to} | ${subject}`);
    return log('email', event, to, subject, text, 'logged');
  }
  try {
    await mailer().sendMail({ from: config.smtp.from, to, subject, text });
    await log('email', event, to, subject, text, 'sent');
  } catch (e) {
    await log('email', event, to, subject, text, 'failed', String((e as Error).message));
  }
}

/** Phone numbers must be international (+234…). Local 0803… numbers are converted as Nigerian numbers. */
export function normalisePhone(p: string): string | null {
  const digits = p.replace(/[\s()-]/g, '');
  if (/^\+\d{8,15}$/.test(digits)) return digits;
  if (/^0\d{10}$/.test(digits)) return `+234${digits.slice(1)}`;
  return null;
}

async function sendSms(event: string, rawTo: string, text: string) {
  const to = normalisePhone(rawTo);
  if (!to) return;
  if (!config.twilio.enabled) {
    console.log(`[notify:sms:not-configured] to=${to} | ${text}`);
    return log('sms', event, to, '', text, 'logged');
  }
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.twilio.sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`${config.twilio.sid}:${config.twilio.token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: config.twilio.from ?? '', Body: text }),
    });
    if (!res.ok) throw new Error(`Twilio responded ${res.status}: ${(await res.text()).slice(0, 200)}`);
    await log('sms', event, to, '', text, 'sent');
  } catch (e) {
    await log('sms', event, to, '', text, 'failed', String((e as Error).message));
  }
}

interface Target {
  email?: string | undefined;
  phone?: string | undefined;
}

/** Fire-and-forget: a failed message must never fail the request that triggered it. */
function dispatch(event: string, who: Target, subject: string, text: string, sms?: string) {
  const jobs: Promise<unknown>[] = [];
  if (who.email) jobs.push(sendEmail(event, who.email, `${subject} · ${config.appName}`, `${text}\n\n${config.appName}`));
  if (who.phone && sms !== '') jobs.push(sendSms(event, who.phone, sms ?? `${config.appName}: ${subject}. ${text.split('\n')[0]}`));
  void Promise.allSettled(jobs);
}

const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`;

type Event =
  | 'booking_created'
  | 'booking_confirmed'
  | 'booking_cancelled'
  | 'trip_started'
  | 'trip_completed'
  | 'driver_assigned'
  | 'payment_received'
  | 'extension_requested'
  | 'extension_approved'
  | 'extension_declined'
  | 'pickup_reminder'
  | 'overdue'
  | 'deposit_released';

interface Ctx {
  booking: Booking;
  car: Car | null;
  customer: User | null;
  driver: (Driver & { name: string; email: string }) | null;
}

async function load(booking: Booking): Promise<Ctx> {
  const [car, customer, drv] = await Promise.all([
    CarModel.findById(booking.carId).lean<Car>(),
    UserModel.findById(booking.userId).lean<User>(),
    booking.driverId ? DriverModel.findById(booking.driverId).lean<Driver>() : null,
  ]);
  const du = drv ? await UserModel.findById(drv.userId).lean<User>() : null;
  return { booking, car, customer, driver: drv ? { ...drv, name: du?.name ?? 'Driver', email: du?.email ?? '' } : null };
}

/** Tell the right people about something that happened to a booking. */
export function notifyBooking(event: Event, booking: Booking, extra: { amount?: number; detail?: string } = {}) {
  void (async () => {
    try {
      const { car, customer, driver } = await load(booking);
      const carName = car ? `${car.make} ${car.model}` : 'your car';
      const dates = `${booking.startDate} to ${booking.endDate}`;
      const cust: Target = { email: customer?.email, phone: customer?.phone };
      const staff: Target = { email: config.staffEmail };
      const hi = `Hi ${customer?.name.split(' ')[0] ?? 'there'},`;

      switch (event) {
        case 'booking_created':
          dispatch(event, cust, 'We received your booking', `${hi}\n\nWe have your booking for the ${carName} (${dates}). The total is ${naira(booking.totalPrice)}. We will confirm it shortly.`);
          dispatch(event, staff, `New booking: ${carName}`, `${customer?.name ?? 'A customer'} booked the ${carName} for ${dates}${booking.withDriver ? ' and asked for a driver' : ''}. Total ${naira(booking.totalPrice)}.`, '');
          break;
        case 'booking_confirmed':
          dispatch(event, cust, 'Your booking is confirmed', `${hi}\n\nYour ${carName} is confirmed for ${dates}.${booking.deposit > 0 ? ` A refundable deposit of ${naira(booking.deposit)} is due before pick-up.` : ''}`);
          break;
        case 'booking_cancelled':
          dispatch(event, cust, 'Your booking was cancelled', `${hi}\n\nYour booking for the ${carName} (${dates}) has been cancelled. If you already paid, we will be in touch about a refund.`);
          break;
        case 'trip_started':
          dispatch(event, cust, 'Your rental has started', `${hi}\n\nEnjoy the ${carName}. Please return it by ${booking.endDate}.`);
          break;
        case 'trip_completed':
          dispatch(event, cust, 'Thanks for renting with us', `${hi}\n\nThe ${carName} has been returned.${booking.lateFee > 0 ? ` It came back ${booking.lateDays} day(s) late, so a late fee of ${naira(booking.lateFee)} applies.` : ''}\n\nHow was your trip? You can leave a review under My bookings.`);
          break;
        case 'driver_assigned':
          if (driver) {
            dispatch(event, cust, 'Your driver is assigned', `${hi}\n\n${driver.name} (${driver.phone}) will be your driver for the ${carName}, ${dates}.`);
            dispatch(event, { email: driver.email, phone: driver.phone }, 'New trip assigned', `You have a new trip: ${carName} for ${customer?.name ?? 'a customer'}, ${dates}. Open My trips to see the details.`);
          }
          break;
        case 'payment_received':
          dispatch(event, cust, 'Payment received', `${hi}\n\nWe received ${naira(extra.amount ?? 0)} for your ${carName} booking. Thank you.`);
          break;
        case 'extension_requested':
          dispatch(event, staff, `Extension request: ${carName}`, `${customer?.name ?? 'A customer'} wants to keep the ${carName} until ${booking.extensionRequest?.newEndDate}. Review it in the admin Bookings page.`, '');
          break;
        case 'extension_approved':
          dispatch(event, cust, 'Your extension is approved', `${hi}\n\nYou can keep the ${carName} until ${booking.endDate}. The new total is ${naira(booking.totalPrice)}.`);
          break;
        case 'extension_declined':
          dispatch(event, cust, 'About your extension request', `${hi}\n\nSorry, we could not extend your ${carName} booking. ${extra.detail ?? ''}Please return it by ${booking.endDate}.`);
          break;
        case 'pickup_reminder':
          dispatch(event, cust, 'Pick-up tomorrow', `${hi}\n\nA reminder that your ${carName} is ready tomorrow, ${booking.startDate}.${driver ? ` Your driver is ${driver.name} (${driver.phone}).` : ''}`);
          if (driver) dispatch(event, { email: driver.email, phone: driver.phone }, 'Trip tomorrow', `Reminder: tomorrow you have the ${carName} for ${customer?.name ?? 'a customer'}.`);
          break;
        case 'overdue':
          dispatch(event, staff, `Overdue: ${carName}`, `The ${carName} (${customer?.name ?? 'customer'}) was due back on ${booking.endDate} and is still out.`, '');
          dispatch(event, cust, 'Your rental is overdue', `${hi}\n\nYour ${carName} was due back on ${booking.endDate}. Late days are charged at ${config.lateFeeMultiplier * 100}% of the daily rate. Please return it as soon as possible, or contact us to extend.`);
          break;
        case 'deposit_released':
          dispatch(event, cust, 'Your deposit', `${hi}\n\nYour deposit has been settled: ${naira(booking.depositRelease?.refunded ?? 0)} returned${(booking.depositRelease?.deducted ?? 0) > 0 ? `, ${naira(booking.depositRelease?.deducted ?? 0)} kept (${booking.depositRelease?.reason})` : ''}.`);
          break;
      }
    } catch (e) {
      console.error('[notify]', e);
    }
  })();
}
