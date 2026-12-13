// Shared shapes. Every collection uses a string `_id` (a UUID), so data imported from the old JSON
// file keeps its ids and the API still talks about `id`.

export type Role = 'user' | 'admin' | 'driver';

export interface User {
  _id: string;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: Role;
  createdAt: string;
}

export const CATEGORIES = ['economy', 'compact', 'suv', 'luxury', 'van'] as const;
export const TRANSMISSIONS = ['automatic', 'manual'] as const;
export const FUELS = ['petrol', 'diesel', 'hybrid', 'electric'] as const;

export interface MaintenanceBlock {
  id: string;
  startDate: string; // YYYY-MM-DD, inclusive
  endDate: string; // YYYY-MM-DD, exclusive (same convention as bookings)
  reason: string;
}

export interface Car {
  _id: string;
  make: string;
  model: string;
  year: number;
  category: (typeof CATEGORIES)[number];
  transmission: (typeof TRANSMISSIONS)[number];
  fuel: (typeof FUELS)[number];
  seats: number;
  pricePerDay: number;
  /** Refundable security deposit taken before pick-up. 0 means none. */
  deposit: number;
  imageUrl: string;
  /** Extra photos (other angles): http(s) URLs or /api/uploads paths. */
  images: string[];
  description: string;
  available: boolean;
  /** Dates the car is off the road (service, repairs). Admin-only detail; they also block booking. */
  blocks: MaintenanceBlock[];
  odometer: number;
  nextServiceOdometer: number | null;
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
}

export const BOOKING_STATUSES = ['pending', 'confirmed', 'active', 'completed', 'cancelled'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface ExtensionRequest {
  newEndDate: string;
  note: string;
  requestedAt: string;
}

export interface DepositRelease {
  at: string;
  refunded: number;
  deducted: number;
  reason: string;
}

export interface Booking {
  _id: string;
  carId: string;
  userId: string;
  startDate: string; // YYYY-MM-DD (pickup)
  endDate: string; // YYYY-MM-DD (return), exclusive
  days: number;
  /** Car daily rate when the booking was made, so later price changes don't rewrite old bookings. */
  rate: number;
  /** Driver daily rate when booked (0 without a driver). */
  driverRate: number;
  withDriver: boolean;
  driverFee: number;
  promoCode: string;
  discount: number;
  /** What the customer agreed to pay: rental + driver - discount, extensions included. */
  totalPrice: number;
  /** Security deposit required for this booking (a copy of the car's deposit). */
  deposit: number;
  depositRelease: DepositRelease | null;
  /** Charged when the car comes back after the return date. */
  lateFee: number;
  lateDays: number;
  returnedOn: string | null;
  extensionRequest: ExtensionRequest | null;
  driverId: string | null;
  status: BookingStatus;
  reminderSent: boolean;
  overdueNotified: boolean;
  createdAt: string;
}

/** Statuses that block a car from being booked for the same dates. */
export const BLOCKING_STATUSES: BookingStatus[] = ['pending', 'confirmed', 'active'];

export const PAYMENT_METHODS = ['card', 'transfer', 'cash'] as const;
export const PAYMENT_KINDS = ['rental', 'deposit', 'fee'] as const;

export interface Payment {
  _id: string;
  bookingId: string;
  userId: string;
  /** rental = the booking; deposit = refundable security deposit; fee = money kept from a deposit (damage, late). */
  kind: (typeof PAYMENT_KINDS)[number];
  amount: number;
  method: (typeof PAYMENT_METHODS)[number];
  status: 'paid' | 'refunded';
  reference: string;
  note: string;
  createdAt: string;
}

export interface GeoPoint {
  lat: number;
  lng: number;
  /** metres per second, when the phone reports it */
  speed: number | null;
  heading: number | null;
  accuracy: number | null;
  at: string; // ISO timestamp
}

export interface Driver {
  _id: string;
  userId: string;
  phone: string;
  licenseNumber: string;
  licenseExpiry: string; // YYYY-MM-DD
  active: boolean;
  /** Most recent position the driver's phone reported. */
  location: GeoPoint | null;
  createdAt: string;
}

/** A breadcrumb in a driver's trail. MongoDB deletes these a week after `expireAt`. */
export interface TrailPoint extends GeoPoint {
  _id: string;
  driverId: string;
  expireAt: Date;
}

export interface Promo {
  _id: string;
  code: string; // always upper case
  type: 'percent' | 'fixed';
  value: number;
  minDays: number;
  /** 0 means unlimited */
  maxUses: number;
  used: number;
  validFrom: string | null;
  validTo: string | null;
  active: boolean;
  createdAt: string;
}

export interface Review {
  _id: string;
  bookingId: string;
  carId: string;
  userId: string;
  rating: number;
  comment: string;
  hidden: boolean;
  createdAt: string;
}

export interface Maintenance {
  _id: string;
  carId: string;
  date: string; // YYYY-MM-DD
  odometer: number;
  type: 'routine' | 'repair' | 'inspection' | 'tires' | 'other';
  description: string;
  cost: number;
  performedBy: string;
  createdAt: string;
}

export interface Damage {
  note: string;
  charge: number;
}

export interface Inspection {
  _id: string;
  bookingId: string;
  kind: 'pickup' | 'return';
  /** Percent of a full tank (or battery) */
  fuelLevel: number;
  odometer: number | null;
  notes: string;
  damages: Damage[];
  photos: string[];
  byUserId: string;
  byRole: Role;
  createdAt: string;
}

export interface Notification {
  _id: string;
  channel: 'email' | 'sms';
  event: string;
  to: string;
  subject: string;
  body: string;
  status: 'sent' | 'logged' | 'failed';
  error: string;
  createdAt: string;
}

export interface AuthPayload {
  sub: string;
  role: Role;
}

/** Swap `_id` for `id` on the way out. */
export function toApi<T extends { _id: string }>(doc: T): Omit<T, '_id'> & { id: string } {
  const { _id, ...rest } = doc;
  return { id: _id, ...rest };
}
