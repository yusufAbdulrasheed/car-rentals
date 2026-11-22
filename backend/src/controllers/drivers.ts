import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { BookingModel, CarModel, DriverModel, TrailModel, UserModel } from '../models.js';
import { isDriverFree, withLock } from '../services/availability.js';
import { changeStatus, expandBooking, expandBookings } from '../services/bookings.js';
import { notifyBooking } from '../services/notify.js';
import { type Booking, type BookingStatus, type Car, type Driver, type GeoPoint, type User } from '../types.js';
import { todayString } from '../utils/dates.js';
import { HttpError } from '../utils/errors.js';

/** A driver counts as "online" if their phone reported a position in the last two minutes. */
const ONLINE_MS = 2 * 60_000;
/** Breadcrumbs are kept a week (MongoDB deletes them via the TTL index). */
const TRAIL_KEEP_MS = 7 * 86_400_000;
/** Ignore pings closer together than this so a chatty phone can't bloat the database. */
const MIN_PING_GAP_MS = 4_000;

const OPEN: BookingStatus[] = ['pending', 'confirmed', 'active'];

async function views(drivers: Driver[]) {
  if (drivers.length === 0) return [];
  const [users, bookings] = await Promise.all([
    UserModel.find({ _id: { $in: drivers.map((d) => d.userId) } }).lean<User[]>(),
    BookingModel.find({ driverId: { $in: drivers.map((d) => d._id) } }).lean<Booking[]>(),
  ]);
  const cars = await CarModel.find({ _id: { $in: [...new Set(bookings.map((b) => b.carId))] } }).lean<Car[]>();
  const customers = await UserModel.find({ _id: { $in: [...new Set(bookings.map((b) => b.userId))] } }).lean<User[]>();
  const userBy = new Map(users.map((u) => [u._id, u]));
  const carBy = new Map(cars.map((c) => [c._id, c]));
  const custBy = new Map(customers.map((u) => [u._id, u]));
  const today = todayString();

  return drivers.map((d) => {
    const u = userBy.get(d.userId);
    const mine = bookings.filter((b) => b.driverId === d._id);
    // the job they're on right now, or failing that the next one coming up
    const current = mine.find((b) => b.status === 'active') ?? mine.filter((b) => OPEN.includes(b.status) && b.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
    const car = current && carBy.get(current.carId);
    const cust = current && custBy.get(current.userId);
    return {
      id: d._id,
      name: u?.name ?? 'Unknown',
      email: u?.email ?? '',
      phone: d.phone,
      licenseNumber: d.licenseNumber,
      licenseExpiry: d.licenseExpiry,
      active: d.active,
      online: !!d.location && Date.now() - Date.parse(d.location.at) < ONLINE_MS,
      location: d.location,
      trips: mine.filter((b) => b.status === 'completed').length,
      upcoming: mine.filter((b) => OPEN.includes(b.status)).length,
      current: current && { id: current._id, status: current.status, startDate: current.startDate, endDate: current.endDate, car: car ? `${car.make} ${car.model}` : '', customer: cust?.name ?? '' },
      createdAt: d.createdAt,
    };
  });
}

const oneView = async (d: Driver) => (await views([d]))[0]!;

// ---------------------------------------------------------------- admin

export async function listDrivers(_req: Request, res: Response) {
  const items = (await views(await DriverModel.find().lean<Driver[]>())).sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
  res.json({ items });
}

export async function createDriver(req: Request, res: Response) {
  const b = req.body as { name: string; email: string; password: string; phone: string; licenseNumber: string; licenseExpiry: string };
  if (await UserModel.exists({ email: b.email })) throw HttpError.conflict('An account with this email already exists');
  let user: User;
  try {
    user = (await UserModel.create({ name: b.name, email: b.email, phone: b.phone, passwordHash: await bcrypt.hash(b.password, 12), role: 'driver' })).toObject() as User;
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw HttpError.conflict('An account with this email already exists');
    throw e;
  }
  const driver = (await DriverModel.create({ userId: user._id, phone: b.phone, licenseNumber: b.licenseNumber, licenseExpiry: b.licenseExpiry, active: true, location: null })).toObject() as Driver;
  res.status(201).json({ driver: await oneView(driver) });
}

export async function updateDriver(req: Request, res: Response) {
  const driver = await DriverModel.findById(req.params['id']).lean<Driver>();
  if (!driver) throw HttpError.notFound('Driver not found');
  const { name, ...rest } = req.body as Partial<Pick<Driver, 'phone' | 'licenseNumber' | 'licenseExpiry' | 'active'>> & { name?: string };
  if (rest.active === false && (await BookingModel.exists({ driverId: driver._id, status: { $in: OPEN } }))) {
    throw HttpError.conflict('This driver still has open bookings. Reassign them before deactivating.');
  }
  const updated = await DriverModel.findByIdAndUpdate(driver._id, { $set: rest }, { new: true }).lean<Driver>();
  const userSet = { ...(name ? { name } : {}), ...(rest.phone ? { phone: rest.phone } : {}) };
  if (Object.keys(userSet).length) await UserModel.updateOne({ _id: driver.userId }, { $set: userSet });
  res.json({ driver: await oneView(updated!) });
}

export async function deleteDriver(req: Request, res: Response) {
  const driver = await DriverModel.findById(req.params['id']).lean<Driver>();
  if (!driver) throw HttpError.notFound('Driver not found');
  if (await BookingModel.exists({ driverId: driver._id, status: { $in: OPEN } })) {
    throw HttpError.conflict('This driver still has open bookings. Reassign them first, or deactivate the driver instead.');
  }
  // finished bookings keep their history but lose the link
  await BookingModel.updateMany({ driverId: driver._id }, { $set: { driverId: null } });
  await Promise.all([DriverModel.deleteOne({ _id: driver._id }), UserModel.deleteOne({ _id: driver.userId }), TrailModel.deleteMany({ driverId: driver._id })]);
  res.status(204).end();
}

export async function driverTrail(req: Request, res: Response) {
  const driver = await DriverModel.findById(req.params['id']).lean<Driver>();
  if (!driver) throw HttpError.notFound('Driver not found');
  const { hours } = res.locals['query'] as { hours: number };
  const since = new Date(Date.now() - hours * 3_600_000).toISOString();
  const points = await TrailModel.find({ driverId: driver._id, at: { $gte: since } })
    .sort({ at: 1 })
    .select('-_id -driverId -expireAt')
    .lean<GeoPoint[]>();
  res.json({ points });
}

// ---------------------------------------------------------------- the driver's own phone

async function self(req: Request): Promise<Driver> {
  const driver = await DriverModel.findOne({ userId: req.auth!.userId }).lean<Driver>();
  if (!driver) throw HttpError.forbidden('No driver profile is linked to this account');
  if (!driver.active) throw HttpError.forbidden('This driver account has been deactivated');
  return driver;
}

export async function driverMe(req: Request, res: Response) {
  const driver = await self(req);
  const today = todayString();
  const list = await BookingModel.find({ driverId: driver._id, status: { $ne: 'cancelled' }, $or: [{ status: { $ne: 'completed' } }, { endDate: { $gte: today } }] })
    .sort({ startDate: 1 })
    .lean<Booking[]>();
  res.json({ driver: await oneView(driver), bookings: await expandBookings(list, true) });
}

export async function postLocation(req: Request, res: Response) {
  const driver = await self(req);
  const p = req.body as Pick<GeoPoint, 'lat' | 'lng' | 'speed' | 'heading' | 'accuracy'>;
  const now = Date.now();
  const location: GeoPoint = { ...p, at: new Date(now).toISOString() };
  await DriverModel.updateOne({ _id: driver._id }, { $set: { location } });
  if (!driver.location || now - Date.parse(driver.location.at) >= MIN_PING_GAP_MS) {
    await TrailModel.create({ driverId: driver._id, ...location, expireAt: new Date(now + TRAIL_KEEP_MS) });
  }
  res.status(204).end();
}

/** A driver can start and finish their own jobs: confirmed → active → completed. */
export async function driverSetStatus(req: Request, res: Response) {
  const driver = await self(req);
  const b = await BookingModel.findOne({ _id: req.params['id'], driverId: driver._id }).lean<Booking>();
  if (!b) throw HttpError.notFound('Booking not found');
  const next = (req.body as { status: 'active' | 'completed' }).status;
  const updated = await changeStatus(b._id, next, next === 'active' ? ['confirmed'] : ['active']);
  res.json({ booking: await expandBooking(updated, true) });
}

export async function assign(req: Request, res: Response) {
  const id = String(req.params['id']);
  const { driverId } = req.body as { driverId: string | null };
  const first = await BookingModel.findById(id).lean<Booking>();
  if (!first) throw HttpError.notFound('Booking not found');

  const run = async (): Promise<Booking> => {
    const b = await BookingModel.findById(id).lean<Booking>();
    if (!b) throw HttpError.notFound('Booking not found');
    if (b.status === 'completed' || b.status === 'cancelled') throw HttpError.conflict(`A ${b.status} booking can't be given a driver`);
    if (driverId) {
      const driver = await DriverModel.findById(driverId).lean<Driver>();
      if (!driver) throw HttpError.notFound('Driver not found');
      if (!driver.active) throw HttpError.conflict('That driver is deactivated');
      if (driver.licenseExpiry < b.endDate) throw HttpError.conflict(`That driver's licence expires on ${driver.licenseExpiry}, before this booking ends`);
      if (!(await isDriverFree(driverId, b.startDate, b.endDate, b._id))) throw HttpError.conflict('That driver already has a booking on those dates');
    }
    return (await BookingModel.findByIdAndUpdate(b._id, { $set: { driverId } }, { new: true }).lean<Booking>())!;
  };
  // lock the driver while we check their diary and write, so two admins can't double-book them
  const updated = driverId ? await withLock(`driver:${driverId}`, run) : await run();
  if (driverId && driverId !== first.driverId) notifyBooking('driver_assigned', updated);
  res.json({ booking: await expandBooking(updated, true) });
}
