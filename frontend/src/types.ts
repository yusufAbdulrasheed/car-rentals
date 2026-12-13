export type Role = 'user' | 'admin' | 'driver';

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: Role;
}

export const CATEGORIES = ['economy', 'compact', 'suv', 'luxury', 'van'] as const;
export const TRANSMISSIONS = ['automatic', 'manual'] as const;
export const FUELS = ['petrol', 'diesel', 'hybrid', 'electric'] as const;

export interface Car {
  id: string;
  make: string;
  model: string;
  year: number;
  category: (typeof CATEGORIES)[number];
  transmission: (typeof TRANSMISSIONS)[number];
  fuel: (typeof FUELS)[number];
  seats: number;
  pricePerDay: number;
  /** Refundable security deposit (0 = none). */
  deposit: number;
  ratingAvg: number;
  ratingCount: number;
  imageUrl: string;
  /** Extra photos: other angles of the same car. */
  images: string[];
  description: string;
  available: boolean;
  /** Service dates (admin only; the public API sends an empty list). */
  blocks: MaintenanceBlock[];
  /** Odometer reading in km (admin only; the public API sends 0). Kept in sync with inspections and maintenance logs. */
  odometer: number;
  /** Km at which the next routine service is due; null when not tracked. */
  nextServiceOdometer: number | null;
}

export interface MaintenanceBlock {
  id: string;
  startDate: string;
  endDate: string;
  reason: string;
}

export type CarInput = Omit<Car, 'id' | 'blocks' | 'ratingAvg' | 'ratingCount' | 'odometer' | 'nextServiceOdometer'>;

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export const BOOKING_STATUSES = ['pending', 'confirmed', 'active', 'completed', 'cancelled'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface Booking {
  id: string;
  carId: string;
  startDate: string;
  endDate: string;
  days: number;
  totalPrice: number;
  status: BookingStatus;
  createdAt: string;
  rate: number;
  driverRate: number;
  withDriver: boolean;
  driverFee: number;
  promoCode: string;
  discount: number;
  driverId: string | null;
  driver?: { id: string; name: string; phone: string } | null;
  /** Rental and fee money received (a deposit is counted separately). */
  paid: number;
  /** What is owed: the total plus any late fee. */
  due: number;
  paymentStatus: 'none' | 'unpaid' | 'partial' | 'paid';
  deposit: number;
  depositHeld: number;
  depositStatus: 'none' | 'pending' | 'held' | 'released';
  depositRelease: { at: string; refunded: number; deducted: number; reason: string } | null;
  lateFee: number;
  lateDays: number;
  returnedOn: string | null;
  overdueDays: number;
  extensionRequest: { newEndDate: string; note: string; requestedAt: string } | null;
  car?: Pick<Car, 'id' | 'make' | 'model' | 'year' | 'imageUrl' | 'category'>;
  user?: Pick<User, 'id' | 'name' | 'email' | 'phone'>;
}

export const PAYMENT_METHODS = ['card', 'transfer', 'cash'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface Payment {
  id: string;
  bookingId: string;
  kind: 'rental' | 'deposit' | 'fee';
  amount: number;
  method: PaymentMethod;
  status: 'paid' | 'refunded';
  reference: string;
  note: string;
  createdAt: string;
  booking?: { id: string; startDate: string; endDate: string; totalPrice: number };
  car?: { id: string; make: string; model: string };
  user?: { id: string; name: string; email: string };
}

export interface AdminStats {
  totals: {
    revenue: number;
    refunded: number;
    outstanding: number;
    bookings: number;
    customers: number;
    cars: number;
    listedCars: number;
    onTheRoad: number;
    drivers: number;
    driversOnline: number;
    depositsHeld: number;
    overdue: number;
    extensionRequests: number;
  };
  change: { bookings: number; revenue: number };
  byStatus: Record<BookingStatus, number>;
  months: { label: string; bookings: number; revenue: number }[];
  byCategory: { category: string; count: number }[];
  topCars: { id: string; make: string; model: string; imageUrl: string; bookings: number; revenue: number }[];
  today: { pickups: number; returns: number };
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  joined: string;
  bookings: number;
  spent: number;
  lastBooking: string | null;
}

export interface DateRange {
  startDate: string;
  endDate: string;
}

export interface GeoPoint {
  lat: number;
  lng: number;
  speed: number | null;
  heading: number | null;
  accuracy: number | null;
  at: string;
}

export interface Driver {
  id: string;
  name: string;
  email: string;
  phone: string;
  licenseNumber: string;
  licenseExpiry: string;
  active: boolean;
  online: boolean;
  location: GeoPoint | null;
  trips: number;
  upcoming: number;
  current?: { id: string; status: BookingStatus; startDate: string; endDate: string; car: string; customer: string };
  createdAt: string;
}

export interface DriverInput {
  name: string;
  email: string;
  password: string;
  phone: string;
  licenseNumber: string;
  licenseExpiry: string;
}

export interface Quote {
  days: number;
  rate: number;
  driverRate: number;
  base: number;
  driverFee: number;
  discount: number;
  total: number;
  deposit: number;
  promo: { code: string; type: 'percent' | 'fixed'; value: number } | null;
}

export interface Maintenance {
  id: string;
  carId: string;
  date: string;
  odometer: number;
  type: 'routine' | 'repair' | 'inspection' | 'tires' | 'other';
  description: string;
  cost: number;
  performedBy: string;
  createdAt: string;
}

export interface Promo {
  id: string;
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  minDays: number;
  maxUses: number;
  used: number;
  validFrom: string | null;
  validTo: string | null;
  active: boolean;
  createdAt: string;
}

export interface PublicReview {
  id: string;
  rating: number;
  comment: string;
  author: string;
  createdAt: string;
}

export interface AdminReview {
  id: string;
  bookingId: string;
  rating: number;
  comment: string;
  hidden: boolean;
  createdAt: string;
  car?: { id: string; make: string; model: string };
  user?: { id: string; name: string; email: string };
}

export interface Inspection {
  id: string;
  bookingId: string;
  kind: 'pickup' | 'return';
  fuelLevel: number;
  odometer: number | null;
  notes: string;
  damages: { note: string; charge: number }[];
  photos: string[];
  byRole: Role;
  createdAt: string;
}

export interface MessageLog {
  id: string;
  channel: 'email' | 'sms';
  event: string;
  to: string;
  subject: string;
  body: string;
  status: 'sent' | 'logged' | 'failed';
  error: string;
  createdAt: string;
}

export interface CalendarCar {
  id: string;
  make: string;
  model: string;
  imageUrl: string;
  available: boolean;
  blocks: MaintenanceBlock[];
  bookings: { id: string; startDate: string; endDate: string; status: BookingStatus; customer: string; withDriver: boolean }[];
}
