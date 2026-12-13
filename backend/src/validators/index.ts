import Joi from 'joi';
import { BOOKING_STATUSES, CATEGORIES, FUELS, PAYMENT_KINDS, PAYMENT_METHODS, TRANSMISSIONS } from '../types.js';
import { isValidDateString } from '../utils/dates.js';

const date = Joi.string()
  .custom((v: string, helpers) => (isValidDateString(v) ? v : helpers.error('any.invalid')), 'YYYY-MM-DD date')
  .messages({ 'any.invalid': '{{#label}} must be a valid date in YYYY-MM-DD format' });

const id = Joi.string().uuid().required();

// ---------- auth ----------
const phoneRule = Joi.string().trim().pattern(/^\+?[0-9 ()-]{7,20}$/).messages({ 'string.pattern.base': 'phone must be a valid phone number' });

export const registerSchema = Joi.object({
  name: Joi.string().trim().min(2).max(60).required(),
  phone: phoneRule.allow('').default(''),
  email: Joi.string().trim().lowercase().email().max(254).required(),
  password: Joi.string()
    .min(8)
    .max(72) // bcrypt ignores bytes past 72
    .pattern(/[A-Za-z]/, 'letter')
    .pattern(/\d/, 'number')
    .required()
    .messages({
      'string.pattern.name': 'password must contain at least one letter and one number',
    }),
});

export const loginSchema = Joi.object({
  email: Joi.string().trim().lowercase().email().required(),
  password: Joi.string().max(72).required(),
});

// ---------- cars ----------
// Base field rules carry no `required`/defaults so partial updates can't clobber existing values.
// A photo is either a web URL or a file previously uploaded through POST /api/uploads.
const photo = Joi.string()
  .trim()
  .max(500)
  .pattern(/^(https?:\/\/\S+|\/api\/uploads\/[A-Za-z0-9-]+\.(jpg|png|webp))$/, 'image URL or upload')
  .messages({ 'string.pattern.name': '{{#label}} must be an http(s) URL or an uploaded image' });

const car = {
  make: Joi.string().trim().min(1).max(40),
  model: Joi.string().trim().min(1).max(40),
  year: Joi.number().integer().min(1990).max(new Date().getFullYear() + 1),
  category: Joi.string().valid(...CATEGORIES),
  transmission: Joi.string().valid(...TRANSMISSIONS),
  fuel: Joi.string().valid(...FUELS),
  seats: Joi.number().integer().min(1).max(15),
  pricePerDay: Joi.number().positive().precision(2).max(100_000_000),
  deposit: Joi.number().min(0).precision(2).max(100_000_000),
  imageUrl: photo.allow(''),
  images: Joi.array().items(photo).max(8),
  description: Joi.string().trim().max(1000).allow(''),
  available: Joi.boolean(),
};

export const createCarSchema = Joi.object({
  make: car.make.required(),
  model: car.model.required(),
  year: car.year.required(),
  category: car.category.required(),
  transmission: car.transmission.required(),
  fuel: car.fuel.required(),
  seats: car.seats.required(),
  pricePerDay: car.pricePerDay.required(),
  deposit: car.deposit.default(0),
  imageUrl: car.imageUrl.default(''),
  images: car.images.default([]),
  description: car.description.default(''),
  available: car.available.default(true),
});

export const updateCarSchema = Joi.object(car).min(1);

export const idParamSchema = Joi.object({ id });

export const listCarsQuerySchema = Joi.object({
  q: Joi.string().trim().max(60),
  category: Joi.string().valid(...CATEGORIES),
  transmission: Joi.string().valid(...TRANSMISSIONS),
  fuel: Joi.string().valid(...FUELS),
  minSeats: Joi.number().integer().min(1).max(15),
  minPrice: Joi.number().min(0),
  maxPrice: Joi.number().min(0),
  startDate: date,
  endDate: date.when('startDate', { is: Joi.exist(), then: Joi.required() }),
  sort: Joi.string().valid('price_asc', 'price_desc', 'newest').default('newest'),
  includeUnavailable: Joi.boolean().default(false),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(12),
}).and('startDate', 'endDate');

// ---------- bookings ----------
export const createBookingSchema = Joi.object({
  carId: id,
  startDate: date.required(),
  endDate: date.required(),
  withDriver: Joi.boolean().default(false),
  promoCode: Joi.string().trim().max(30).allow('').default(''),
});

export const assignDriverSchema = Joi.object({
  driverId: Joi.string().uuid().allow(null).required(),
});

// ---------- drivers ----------
const phone = Joi.string().trim().pattern(/^\+?[0-9 ()-]{7,20}$/).messages({ 'string.pattern.base': 'phone must be a valid phone number' });
const driver = {
  name: Joi.string().trim().min(2).max(60),
  phone,
  licenseNumber: Joi.string().trim().min(4).max(30),
  licenseExpiry: date,
  active: Joi.boolean(),
};
export const createDriverSchema = Joi.object({
  name: driver.name.required(),
  email: Joi.string().trim().lowercase().email().max(254).required(),
  password: registerSchema.extract('password'),
  phone: driver.phone.required(),
  licenseNumber: driver.licenseNumber.required(),
  licenseExpiry: driver.licenseExpiry.required(),
});
export const updateDriverSchema = Joi.object(driver).min(1);

export const locationSchema = Joi.object({
  lat: Joi.number().min(-90).max(90).required(),
  lng: Joi.number().min(-180).max(180).required(),
  speed: Joi.number().min(0).max(100).allow(null).default(null),
  heading: Joi.number().min(0).max(360).allow(null).default(null),
  accuracy: Joi.number().min(0).max(100_000).allow(null).default(null),
});

export const trailQuerySchema = Joi.object({
  hours: Joi.number().integer().min(1).max(168).default(24),
});

// ---------- maintenance ----------
export const blockSchema = Joi.object({
  startDate: date.required(),
  endDate: date.required(),
  reason: Joi.string().trim().min(2).max(120).required(),
});

export const blockParamsSchema = Joi.object({ id, blockId: Joi.string().uuid().required() });

export const driverStatusSchema = Joi.object({
  status: Joi.string().valid('active', 'completed').required(),
});

export const createPaymentSchema = Joi.object({
  amount: Joi.number().positive().precision(2).max(100_000_000).required(),
  kind: Joi.string().valid(...PAYMENT_KINDS.filter((k) => k !== 'fee')).default('rental'),
  method: Joi.string()
    .valid(...PAYMENT_METHODS)
    .required(),
  note: Joi.string().trim().max(200).allow('').default(''),
});

export const bookingStatusSchema =Joi.object({
  status: Joi.string()
    .valid(...BOOKING_STATUSES)
    .required(),
});

// ---------- quote ----------
export const quoteQuerySchema = Joi.object({
  carId: id,
  startDate: date.required(),
  endDate: date.required(),
  withDriver: Joi.boolean().default(false),
  promo: Joi.string().trim().max(30).allow('').default(''),
});

// ---------- extensions ----------
export const extensionRequestSchema = Joi.object({
  newEndDate: date.required(),
  note: Joi.string().trim().max(300).allow('').default(''),
});
export const extendSchema = Joi.object({ newEndDate: date.required() });
export const extensionDecisionSchema = Joi.object({
  approve: Joi.boolean().required(),
  reason: Joi.string().trim().max(200).allow('').default(''),
});

// ---------- deposit ----------
export const releaseDepositSchema = Joi.object({
  deduction: Joi.number().min(0).precision(2).max(100_000_000).default(0),
  reason: Joi.string().trim().max(200).allow('').default(''),
});

// ---------- promos ----------
const promo = {
  code: Joi.string().trim().uppercase().pattern(/^[A-Z0-9_-]{3,20}$/).messages({ 'string.pattern.base': 'code must be 3 to 20 letters, numbers, - or _' }),
  type: Joi.string().valid('percent', 'fixed'),
  value: Joi.number().positive().precision(2).max(100_000_000),
  minDays: Joi.number().integer().min(1).max(90),
  maxUses: Joi.number().integer().min(0).max(1_000_000),
  validFrom: date.allow(null),
  validTo: date.allow(null),
  active: Joi.boolean(),
};
export const createPromoSchema = Joi.object({
  code: promo.code.required(),
  type: promo.type.required(),
  value: promo.value.required().when('type', { is: 'percent', then: Joi.number().max(100) }),
  minDays: promo.minDays.default(1),
  maxUses: promo.maxUses.default(0),
  validFrom: promo.validFrom.default(null),
  validTo: promo.validTo.default(null),
  active: promo.active.default(true),
});
export const updatePromoSchema = Joi.object({ ...promo, code: Joi.forbidden() }).min(1);

// ---------- reviews ----------
export const reviewSchema = Joi.object({
  rating: Joi.number().integer().min(1).max(5).required(),
  comment: Joi.string().trim().max(500).allow('').default(''),
});
export const reviewVisibilitySchema = Joi.object({ hidden: Joi.boolean().required() });

// ---------- inspections ----------
export const inspectionSchema = Joi.object({
  kind: Joi.string().valid('pickup', 'return').required(),
  fuelLevel: Joi.number().integer().min(0).max(100).required(),
  odometer: Joi.number().integer().min(0).max(5_000_000).allow(null).default(null),
  notes: Joi.string().trim().max(500).allow('').default(''),
  damages: Joi.array()
    .items(Joi.object({ note: Joi.string().trim().min(2).max(200).required(), charge: Joi.number().min(0).max(100_000_000).default(0) }))
    .max(20)
    .default([]),
  photos: Joi.array().items(photo).max(12).default([]),
});

export const maintenanceSchema = Joi.object({
  carId: Joi.string().uuid().required(),
  date: Joi.string().custom((v: string, helpers) => (isValidDateString(v) ? v : helpers.error('any.invalid')), 'YYYY-MM-DD date').required(),
  odometer: Joi.number().integer().min(0).allow(null).default(null),
  type: Joi.string().valid('routine', 'repair', 'inspection', 'tires', 'other'),
  description: Joi.string().trim().max(500).allow('').default(''),
  cost: Joi.number().min(0).precision(2).default(0),
  performedBy: Joi.string().trim().max(100).allow(''),
});

export const maintenanceQuerySchema = Joi.object({
  carId: Joi.string().uuid().allow(''),
  type: Joi.string().valid('routine', 'repair', 'inspection', 'tires', 'other'),
});

export const uploadQuerySchema = Joi.object({ folder: Joi.string().valid('cars', 'inspections').default('cars') });
export const limitQuerySchema = Joi.object({ limit: Joi.number().integer().min(1).max(500).default(100) });
export const calendarQuerySchema = Joi.object({ from: date.required(), to: date.required() });
