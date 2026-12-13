import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import type { QueryFilter } from 'mongoose';
import { BookingModel, CarModel, ReviewModel } from '../models.js';
import { busyCarIds, isCarFree, withLock } from '../services/availability.js';
import { deleteImages } from '../services/storage.js';
import { BLOCKING_STATUSES, toApi, type Car } from '../types.js';
import { todayString } from '../utils/dates.js';
import { HttpError } from '../utils/errors.js';

interface ListQuery {
  q?: string;
  category?: Car['category'];
  transmission?: Car['transmission'];
  fuel?: Car['fuel'];
  minSeats?: number;
  minPrice?: number;
  maxPrice?: number;
  startDate?: string;
  endDate?: string;
  sort: 'price_asc' | 'price_desc' | 'newest';
  includeUnavailable: boolean;
  page: number;
  limit: number;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Service blocks and odometer readings are internal details: customers only see the dates as unavailable. */
const present = (car: Car, isAdmin: boolean) => toApi(isAdmin ? car : { ...car, blocks: [], odometer: 0, nextServiceOdometer: null });

export async function listCars(req: Request, res: Response) {
  const q = res.locals['query'] as ListQuery;
  if (q.startDate && q.endDate && q.endDate <= q.startDate) throw HttpError.badRequest('endDate must be after startDate');
  const isAdmin = req.auth?.role === 'admin';
  const showAll = q.includeUnavailable && isAdmin; // only admins may see cars that are switched off

  const filter: QueryFilter<Car> = {};
  if (!showAll) filter.available = true;
  if (q.category) filter.category = q.category;
  if (q.transmission) filter.transmission = q.transmission;
  if (q.fuel) filter.fuel = q.fuel;
  if (q.minSeats) filter.seats = { $gte: q.minSeats };
  if (q.minPrice !== undefined || q.maxPrice !== undefined) {
    filter.pricePerDay = { ...(q.minPrice !== undefined ? { $gte: q.minPrice } : {}), ...(q.maxPrice !== undefined ? { $lte: q.maxPrice } : {}) };
  }
  if (q.q) {
    const re = new RegExp(escapeRe(q.q), 'i');
    filter.$or = [{ make: re }, { model: re }, { $expr: { $regexMatch: { input: { $toString: '$year' }, regex: escapeRe(q.q), options: 'i' } } }];
  }
  if (q.startDate && q.endDate) filter._id = { $nin: await busyCarIds(q.startDate, q.endDate) };

  const sort: Record<string, 1 | -1> = q.sort === 'price_asc' ? { pricePerDay: 1 } : q.sort === 'price_desc' ? { pricePerDay: -1 } : { createdAt: -1, _id: 1 };
  const [total, items] = await Promise.all([
    CarModel.countDocuments(filter),
    CarModel.find(filter)
      .sort(sort)
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean<Car[]>(),
  ]);
  res.json({ items: items.map((c) => present(c, isAdmin)), total, page: q.page, limit: q.limit, pages: Math.max(1, Math.ceil(total / q.limit)) });
}

export async function getCar(req: Request, res: Response) {
  const car = await CarModel.findById(req.params['id']).lean<Car>();
  const isAdmin = req.auth?.role === 'admin';
  if (!car || (!car.available && !isAdmin)) throw HttpError.notFound('Car not found');
  res.json({ car: present(car, isAdmin) });
}

/** Upcoming reserved date ranges (no personal data) so the UI can warn before submitting. */
export async function carAvailability(req: Request, res: Response) {
  const car = await CarModel.findById(req.params['id']).lean<Car>();
  if (!car) throw HttpError.notFound('Car not found');
  const today = todayString();
  const bookings = await BookingModel.find({ carId: car._id, status: { $in: BLOCKING_STATUSES }, endDate: { $gt: today } })
    .select('startDate endDate')
    .lean<{ startDate: string; endDate: string }[]>();
  const booked = [...bookings.map((b) => ({ startDate: b.startDate, endDate: b.endDate })), ...car.blocks.filter((m) => m.endDate > today).map((m) => ({ startDate: m.startDate, endDate: m.endDate }))].sort((a, b) =>
    a.startDate.localeCompare(b.startDate),
  );
  res.json({ booked });
}

export async function createCar(req: Request, res: Response) {
  const car = (await CarModel.create({ ...(req.body as Partial<Car>), blocks: [] })).toObject() as Car;
  res.status(201).json({ car: toApi(car) });
}

export async function updateCar(req: Request, res: Response) {
  const before = await CarModel.findById(req.params['id']).lean<Car>();
  if (!before) throw HttpError.notFound('Car not found');
  const car = await CarModel.findByIdAndUpdate(before._id, { $set: req.body as Partial<Car> }, { new: true }).lean<Car>();
  if (!car) throw HttpError.notFound('Car not found');
  // photos the admin dropped from this car are deleted from storage
  const keep = new Set([car.imageUrl, ...car.images]);
  void deleteImages([before.imageUrl, ...before.images].filter((u) => !keep.has(u)));
  res.json({ car: toApi(car) });
}

export async function deleteCar(req: Request, res: Response) {
  const car = await CarModel.findById(req.params['id']).lean<Car>();
  if (!car) throw HttpError.notFound('Car not found');
  if (await BookingModel.exists({ carId: car._id, status: { $in: BLOCKING_STATUSES } })) {
    throw HttpError.conflict('This car has pending/active bookings. Cancel them first, or mark the car unavailable instead.');
  }
  await CarModel.deleteOne({ _id: car._id });
  await ReviewModel.deleteMany({ carId: car._id });
  void deleteImages([car.imageUrl, ...car.images]);
  res.status(204).end();
}

export async function addBlock(req: Request, res: Response) {
  const id = String(req.params['id']);
  const { startDate, endDate, reason } = req.body as { startDate: string; endDate: string; reason: string };
  if (endDate <= startDate) throw HttpError.badRequest('The end date must be after the start date');
  const car = await withLock(`car:${id}`, async () => {
    if (!(await CarModel.exists({ _id: id }))) throw HttpError.notFound('Car not found');
    if (!(await isCarFree(id, startDate, endDate))) {
      throw HttpError.conflict('This car already has a booking or service block on some of those dates. Reschedule or cancel those first.');
    }
    return CarModel.findByIdAndUpdate(id, { $push: { blocks: { $each: [{ id: randomUUID(), startDate, endDate, reason }], $sort: { startDate: 1 } } } }, { new: true }).lean<Car>();
  });
  res.status(201).json({ car: toApi(car!) });
}

export async function removeBlock(req: Request, res: Response) {
  const car = await CarModel.findOneAndUpdate({ _id: req.params['id'], 'blocks.id': req.params['blockId'] }, { $pull: { blocks: { id: req.params['blockId'] } } }, { new: true }).lean<Car>();
  if (!car) throw HttpError.notFound('Service block not found');
  res.json({ car: toApi(car) });
}
