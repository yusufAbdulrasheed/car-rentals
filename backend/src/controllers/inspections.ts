import type { Request, Response } from 'express';
import { BookingModel, CarModel, DriverModel, InspectionModel } from '../models.js';
import { toApi, type Booking, type Driver, type Inspection } from '../types.js';
import { HttpError } from '../utils/errors.js';

/** Who may see or write a booking's inspections: staff, the assigned driver, and (read-only) the customer. */
async function access(req: Request, write: boolean): Promise<Booking> {
  const b = await BookingModel.findById(req.params['id']).lean<Booking>();
  if (!b) throw HttpError.notFound('Booking not found');
  const { role, userId } = req.auth!;
  if (role === 'admin') return b;
  if (role === 'driver') {
    const d = await DriverModel.findOne({ userId }).lean<Driver>();
    if (d && b.driverId === d._id) return b;
  }
  if (!write && role === 'user' && b.userId === userId) return b;
  throw HttpError.notFound('Booking not found'); // not "forbidden", so ids can't be probed
}

export async function listInspections(req: Request, res: Response) {
  const b = await access(req, false);
  const list = await InspectionModel.find({ bookingId: b._id }).sort({ createdAt: 1 }).lean<Inspection[]>();
  res.json({ items: list.map(toApi) });
}

/** Record the car's condition at pick-up or return. Sending the same kind again replaces the earlier one. */
export async function saveInspection(req: Request, res: Response) {
  const b = await access(req, true);
  if (b.status === 'cancelled') throw HttpError.conflict('A cancelled booking cannot be inspected');
  const body = req.body as Pick<Inspection, 'kind' | 'fuelLevel' | 'odometer' | 'notes' | 'damages' | 'photos'>;
  if (body.kind === 'return' && b.status === 'pending') throw HttpError.conflict('The rental has not started yet');

  const doc = await InspectionModel.findOneAndUpdate(
    { bookingId: b._id, kind: body.kind },
    { $set: { ...body, byUserId: req.auth!.userId, byRole: req.auth!.role, createdAt: new Date().toISOString() }, $setOnInsert: { bookingId: b._id } },
    { upsert: true, new: true },
  ).lean<Inspection>();
  // Keep the car's odometer in step with what the driver/staff actually recorded.
  if (body.odometer != null) await CarModel.updateOne({ _id: b.carId }, { $max: { odometer: body.odometer } });
  res.status(201).json({ inspection: toApi(doc!) });
}
