import type { Request, Response } from 'express';
import { PromoModel } from '../models.js';
import { toApi, type Promo } from '../types.js';
import { HttpError } from '../utils/errors.js';

export async function listPromos(_req: Request, res: Response) {
  const items = await PromoModel.find().sort({ createdAt: -1 }).lean<Promo[]>();
  res.json({ items: items.map(toApi) });
}

export async function createPromo(req: Request, res: Response) {
  try {
    const promo = (await PromoModel.create({ ...(req.body as Partial<Promo>), used: 0 })).toObject() as Promo;
    res.status(201).json({ promo: toApi(promo) });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw HttpError.conflict('A promo code with that name already exists');
    throw e;
  }
}

export async function updatePromo(req: Request, res: Response) {
  const promo = await PromoModel.findByIdAndUpdate(req.params['id'], { $set: req.body as Partial<Promo> }, { new: true }).lean<Promo>();
  if (!promo) throw HttpError.notFound('Promo code not found');
  res.json({ promo: toApi(promo) });
}

export async function deletePromo(req: Request, res: Response) {
  const gone = await PromoModel.findByIdAndDelete(req.params['id']);
  if (!gone) throw HttpError.notFound('Promo code not found');
  res.status(204).end();
}
