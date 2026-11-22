import type { Request, Response } from 'express';
import { BookingModel, CarModel, ReviewModel, UserModel } from '../models.js';
import { toApi, type Booking, type Car, type Review, type User } from '../types.js';
import { HttpError } from '../utils/errors.js';

/** Keep the average on the car record so the catalogue can show stars without counting reviews every time. */
async function refreshRating(carId: string) {
  const [agg] = await ReviewModel.aggregate<{ avg: number; count: number }>([{ $match: { carId, hidden: false } }, { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } }]);
  await CarModel.updateOne({ _id: carId }, { $set: { ratingAvg: agg ? Math.round(agg.avg * 10) / 10 : 0, ratingCount: agg?.count ?? 0 } });
}

/** A customer reviews a finished rental, once. */
export async function createReview(req: Request, res: Response) {
  const { rating, comment } = req.body as { rating: number; comment: string };
  const b = await BookingModel.findById(req.params['id']).lean<Booking>();
  if (!b || b.userId !== req.auth!.userId) throw HttpError.notFound('Booking not found');
  if (b.status !== 'completed') throw HttpError.conflict('You can review a rental once it is finished');
  try {
    const review = (await ReviewModel.create({ bookingId: b._id, carId: b.carId, userId: b.userId, rating, comment })).toObject() as Review;
    await refreshRating(b.carId);
    res.status(201).json({ review: toApi(review) });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw HttpError.conflict('You have already reviewed this rental');
    throw e;
  }
}

/** Reviews shown on a car's page. Only the reviewer's first name is exposed. */
export async function carReviews(req: Request, res: Response) {
  const list = await ReviewModel.find({ carId: req.params['id'], hidden: false }).sort({ createdAt: -1 }).limit(50).lean<Review[]>();
  const users = await UserModel.find({ _id: { $in: list.map((r) => r.userId) } }).select('name').lean<Pick<User, '_id' | 'name'>[]>();
  const first = new Map(users.map((u) => [u._id, u.name.split(' ')[0] ?? 'Customer']));
  res.json({ items: list.map((r) => ({ id: r._id, rating: r.rating, comment: r.comment, author: first.get(r.userId) ?? 'Customer', createdAt: r.createdAt })) });
}

/** Whether the signed-in customer has already reviewed these bookings (for the "My bookings" page). */
export async function myReviewedIds(req: Request, res: Response) {
  const list = await ReviewModel.find({ userId: req.auth!.userId }).select('bookingId rating').lean<Pick<Review, 'bookingId' | 'rating'>[]>();
  res.json({ items: list });
}

// ------------------------------------------------------------------ admin

export async function listReviews(_req: Request, res: Response) {
  const list = await ReviewModel.find().sort({ createdAt: -1 }).lean<Review[]>();
  const [cars, users] = await Promise.all([
    CarModel.find({ _id: { $in: [...new Set(list.map((r) => r.carId))] } }).lean<Car[]>(),
    UserModel.find({ _id: { $in: [...new Set(list.map((r) => r.userId))] } }).lean<User[]>(),
  ]);
  const carBy = new Map(cars.map((c) => [c._id, c]));
  const userBy = new Map(users.map((u) => [u._id, u]));
  res.json({
    items: list.map((r) => ({
      ...toApi(r),
      car: carBy.get(r.carId) && { id: r.carId, make: carBy.get(r.carId)!.make, model: carBy.get(r.carId)!.model },
      user: userBy.get(r.userId) && { id: r.userId, name: userBy.get(r.userId)!.name, email: userBy.get(r.userId)!.email },
    })),
  });
}

export async function setReviewHidden(req: Request, res: Response) {
  const review = await ReviewModel.findByIdAndUpdate(req.params['id'], { $set: { hidden: (req.body as { hidden: boolean }).hidden } }, { new: true }).lean<Review>();
  if (!review) throw HttpError.notFound('Review not found');
  await refreshRating(review.carId);
  res.json({ review: toApi(review) });
}
