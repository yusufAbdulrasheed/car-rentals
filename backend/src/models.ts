import { randomUUID } from 'node:crypto';
import mongoose, { Schema } from 'mongoose';
import { config } from './config/index.js';
import type { Booking, Car, Driver, Inspection, Notification, Payment, Promo, Review, TrailPoint, User } from './types.js';

const uuid = { type: String, default: () => randomUUID() };
const now = () => new Date().toISOString();
const base = { versionKey: false } as const;

const geo = { lat: Number, lng: Number, speed: { type: Number, default: null }, heading: { type: Number, default: null }, accuracy: { type: Number, default: null }, at: String };

const userSchema = new Schema<User>(
  {
    _id: uuid,
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    phone: { type: String, default: '' },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin', 'driver'], default: 'user' },
    createdAt: { type: String, default: now },
  },
  base,
);

const carSchema = new Schema<Car>(
  {
    _id: uuid,
    make: String,
    model: String,
    year: Number,
    category: String,
    transmission: String,
    fuel: String,
    seats: Number,
    pricePerDay: Number,
    deposit: { type: Number, default: 0 },
    odometer: { type: Number, default: 0 },
    nextServiceOdometer: { type: Number, default: null },
    imageUrl: { type: String, default: '' },
    images: { type: [String], default: [] },
    description: { type: String, default: '' },
    available: { type: Boolean, default: true },
    blocks: { type: [new Schema({ id: String, startDate: String, endDate: String, reason: String }, { _id: false })], default: [] },
    ratingAvg: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    createdAt: { type: String, default: now },
  },
  base,
);
carSchema.index({ available: 1, category: 1, pricePerDay: 1 });

const bookingSchema = new Schema<Booking>(
  {
    _id: uuid,
    carId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    startDate: String,
    endDate: String,
    days: Number,
    rate: { type: Number, default: 0 },
    driverRate: { type: Number, default: 0 },
    withDriver: { type: Boolean, default: false },
    driverFee: { type: Number, default: 0 },
    promoCode: { type: String, default: '' },
    discount: { type: Number, default: 0 },
    totalPrice: Number,
    deposit: { type: Number, default: 0 },
    depositRelease: { type: new Schema({ at: String, refunded: Number, deducted: Number, reason: String }, { _id: false }), default: null },
    lateFee: { type: Number, default: 0 },
    lateDays: { type: Number, default: 0 },
    returnedOn: { type: String, default: null },
    extensionRequest: { type: new Schema({ newEndDate: String, note: String, requestedAt: String }, { _id: false }), default: null },
    driverId: { type: String, default: null, index: true },
    status: { type: String, enum: ['pending', 'confirmed', 'active', 'completed', 'cancelled'], default: 'pending', index: true },
    reminderSent: { type: Boolean, default: false },
    overdueNotified: { type: Boolean, default: false },
    createdAt: { type: String, default: now },
  },
  base,
);
bookingSchema.index({ carId: 1, status: 1, startDate: 1 });

const paymentSchema = new Schema<Payment>(
  {
    _id: uuid,
    bookingId: { type: String, required: true, index: true },
    userId: String,
    kind: { type: String, enum: ['rental', 'deposit', 'fee'], default: 'rental' },
    amount: Number,
    method: String,
    status: { type: String, enum: ['paid', 'refunded'], default: 'paid' },
    reference: String,
    note: { type: String, default: '' },
    createdAt: { type: String, default: now },
  },
  base,
);

const driverSchema = new Schema<Driver>(
  {
    _id: uuid,
    userId: { type: String, required: true, unique: true },
    phone: String,
    licenseNumber: String,
    licenseExpiry: String,
    active: { type: Boolean, default: true },
    location: { type: new Schema(geo, { _id: false }), default: null },
    createdAt: { type: String, default: now },
  },
  base,
);

const trailSchema = new Schema<TrailPoint>(
  { _id: uuid, driverId: { type: String, index: true }, ...geo, expireAt: { type: Date, required: true } },
  base,
);
trailSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 }); // MongoDB removes old breadcrumbs by itself
trailSchema.index({ driverId: 1, at: 1 });

const promoSchema = new Schema<Promo>(
  {
    _id: uuid,
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    type: { type: String, enum: ['percent', 'fixed'] },
    value: Number,
    minDays: { type: Number, default: 1 },
    maxUses: { type: Number, default: 0 },
    used: { type: Number, default: 0 },
    validFrom: { type: String, default: null },
    validTo: { type: String, default: null },
    active: { type: Boolean, default: true },
    createdAt: { type: String, default: now },
  },
  base,
);

const reviewSchema = new Schema<Review>(
  {
    _id: uuid,
    bookingId: { type: String, required: true, unique: true },
    carId: { type: String, index: true },
    userId: String,
    rating: Number,
    comment: { type: String, default: '' },
    hidden: { type: Boolean, default: false },
    createdAt: { type: String, default: now },
  },
  base,
);

const inspectionSchema = new Schema<Inspection>(
  {
    _id: uuid,
    bookingId: { type: String, required: true, index: true },
    kind: { type: String, enum: ['pickup', 'return'] },
    fuelLevel: Number,
    odometer: { type: Number, default: null },
    notes: { type: String, default: '' },
    damages: { type: [new Schema({ note: String, charge: Number }, { _id: false })], default: [] },
    photos: { type: [String], default: [] },
    byUserId: String,
    byRole: String,
    createdAt: { type: String, default: now },
  },
  base,
);
inspectionSchema.index({ bookingId: 1, kind: 1 }, { unique: true });

const notificationSchema = new Schema<Notification>(
  {
    _id: uuid,
    channel: { type: String, enum: ['email', 'sms'] },
    event: String,
    to: String,
    subject: { type: String, default: '' },
    body: String,
    status: { type: String, enum: ['sent', 'logged', 'failed'] },
    error: { type: String, default: '' },
    createdAt: { type: String, default: now },
  },
  base,
);
notificationSchema.index({ createdAt: -1 });

/** A short-lived lock, so two requests can't both book the same car at the same moment. */
interface LockDoc {
  _id: string;
  until: Date;
}
const lockSchema = new Schema<LockDoc>({ _id: String, until: Date }, base);
lockSchema.index({ until: 1 }, { expireAfterSeconds: 60 });

const m = <T>(name: string, s: Schema<T>) => (mongoose.models[name] as mongoose.Model<T> | undefined) ?? mongoose.model<T>(name, s);

export const UserModel = m('User', userSchema);
export const CarModel = m('Car', carSchema);
export const BookingModel = m('Booking', bookingSchema);
export const PaymentModel = m('Payment', paymentSchema);
export const DriverModel = m('Driver', driverSchema);
export const TrailModel = m('Trail', trailSchema);
export const PromoModel = m('Promo', promoSchema);
export const ReviewModel = m('Review', reviewSchema);
export const InspectionModel = m('Inspection', inspectionSchema);
export const NotificationModel = m('Notification', notificationSchema);
export const MaintenanceModel = m('Maintenance', new Schema({
  _id: uuid,
  carId: { type: String, required: true, index: true },
  date: { type: String, required: true },
  odometer: Number,
  type: { type: String, enum: ['routine', 'repair', 'inspection', 'tires', 'other'], default: 'routine' },
  description: String,
  cost: { type: Number, default: 0 },
  performedBy: String,
  createdAt: { type: String, default: now },
}, base));
export const LockModel = m('Lock', lockSchema);

export async function connectDb(uri = config.mongoUri): Promise<void> {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  // build indexes up front so the unique ones are enforced from the first request
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
}
