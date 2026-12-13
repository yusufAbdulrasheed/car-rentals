import type { Request, Response } from 'express';
import { MaintenanceModel, CarModel } from '../models.js';
import { toApi, type Maintenance } from '../types.js';
import { HttpError } from '../utils/errors.js';

interface ListQuery {
  carId?: string;
  type?: Maintenance['type'];
}

export async function listMaintenance(_req: Request, res: Response) {
  const q = res.locals['query'] as ListQuery;
  const filter: Record<string, any> = {};
  if (q.carId) filter.carId = q.carId;
  if (q.type) filter.type = q.type;
  const items = await MaintenanceModel.find(filter).sort({ date: -1 }).lean<Maintenance[]>();
  res.json({ items: items.map(toApi) });
}

interface CreateBody {
  carId: string;
  date: string;
  odometer?: number | null;
  type?: Maintenance['type'];
  description?: string;
  cost?: number;
  performedBy?: string;
}

export async function createMaintenance(req: Request, res: Response) {
  const { carId, date, odometer, type, description, cost, performedBy } = req.body as CreateBody;
  const car = await CarModel.findById(carId).lean();
  if (!car) throw HttpError.notFound('Car not found');
  const rec = await MaintenanceModel.create({
    carId,
    date,
    odometer: odometer ?? null,
    type: type ?? 'routine',
    description: description ?? '',
    cost: cost ?? 0,
    performedBy: performedBy ?? 'system',
  });
  // A workshop visit also tells us where the odometer is now; a routine service
  // moves the next-service reminder 5,000 km further down the road.
  const carUpdate: Record<string, unknown> = {};
  if (odometer != null && odometer > 0) {
    carUpdate['$max'] = { odometer };
    if ((type ?? 'routine') === 'routine') carUpdate['nextServiceOdometer'] = odometer + 5000;
  }
  if (Object.keys(carUpdate).length) await CarModel.updateOne({ _id: carId }, carUpdate);
  res.status(201).json({ maintenance: toApi(rec) });
}

interface UpdateBody {
  date?: string;
  odometer?: number | null;
  type?: Maintenance['type'];
  description?: string;
  cost?: number;
  performedBy?: string;
}

export async function updateMaintenance(req: Request, res: Response) {
  const id = req.params['id'];
  const updates = req.body as UpdateBody;
  const rec = await MaintenanceModel.findByIdAndUpdate(id, { $set: updates }, { new: true })
    .lean<Maintenance>();
  if (!rec) throw HttpError.notFound('Maintenance record not found');
  res.json({ maintenance: toApi(rec) });
}

export async function deleteMaintenance(req: Request, res: Response) {
  const id = req.params['id'];
  const deleted = await MaintenanceModel.findByIdAndDelete(id).lean<Maintenance>();
  if (!deleted) throw HttpError.notFound('Maintenance record not found');
  res.json({ maintenance: toApi(deleted) });
}
