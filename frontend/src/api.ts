import type {
  AdminReview,
  CalendarCar,
  Inspection,
  MessageLog,
  Promo,
  PublicReview,
  Quote,
  Driver,
  DriverInput,
  GeoPoint,
  Maintenance,
  MaintenanceBlock,
  AdminStats,
  Customer,
  Payment,
  PaymentMethod,
  Booking,
  BookingStatus,
  Car,
  CarInput,
  DateRange,
  Paged,
  User,
} from "./types";

const TOKEN_KEY = "driveeasy.token";

// NOTE: localStorage keeps the demo simple but is readable by any XSS. For production, prefer
// an httpOnly, SameSite cookie issued by the API (and add CSRF protection).
export const tokenStore = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (t: string) => {
    try {
      localStorage.setItem(TOKEN_KEY, t);
    } catch {
      /* storage unavailable */
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable */
    }
  },
};

export interface FieldError {
  field: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details: FieldError[] = [],
  ) {
    super(message);
  }
  /** Message plus per-field problems, ready to show in the UI. */
  get full(): string {
    return this.details.length
      ? this.details.map((d) => d.message).join(". ")
      : this.message;
  }
}

async function request<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const token = tokenStore.get();
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? "GET",
      headers: {
        ...(init.body !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      "Cannot reach the server. Check your connection and try again.",
    );
  }
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const e = json?.error;
    throw new ApiError(
      res.status,
      e?.message ?? `Request failed (${res.status})`,
      Array.isArray(e?.details) ? e.details : [],
    );
  }
  return json as T;
}

const qs = (
  params: Record<string, string | number | boolean | undefined | null>,
) => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : "";
};

export const api = {
  register: (b: { name: string; email: string; password: string; phone?: string }) =>
    request<{ user: User; token: string }>("/auth/register", {
      method: "POST",
      body: b,
    }),
  login: (b: { email: string; password: string }) =>
    request<{ user: User; token: string }>("/auth/login", {
      method: "POST",
      body: b,
    }),
  me: () => request<{ user: User }>("/auth/me"),

  listCars: (params: Record<string, string | number | boolean | undefined>) =>
    request<Paged<Car>>(`/cars${qs(params)}`),
  getCar: (id: string) => request<{ car: Car }>(`/cars/${id}`),
  carAvailability: (id: string) =>
    request<{ booked: DateRange[] }>(`/cars/${id}/availability`),
  createCar: (b: CarInput) =>
    request<{ car: Car }>("/cars", { method: "POST", body: b }),
  updateCar: (id: string, b: Partial<CarInput>) =>
    request<{ car: Car }>(`/cars/${id}`, { method: "PUT", body: b }),
  deleteCar: (id: string) => request<void>(`/cars/${id}`, { method: "DELETE" }),

  createBooking: (b: { carId: string; startDate: string; endDate: string; withDriver?: boolean; promoCode?: string }) =>
    request<{ booking: Booking }>("/bookings", { method: "POST", body: b }),
  myBookings: () => request<{ items: Booking[] }>("/bookings/mine"),
  allBookings: () => request<{ items: Booking[] }>("/bookings"),
  cancelBooking: (id: string) =>
    request<{ booking: Booking }>(`/bookings/${id}/cancel`, {
      method: "PATCH",
    }),
  setBookingStatus: (id: string, status: BookingStatus) =>
    request<{ booking: Booking }>(`/bookings/${id}/status`, {
      method: "PATCH",
      body: { status },
    }),

  config: () =>
    request<{ driverFeePerDay: number; lateFeeMultiplier: number; maxRentalDays: number }>("/config"),
  quote: (p: { carId: string; startDate: string; endDate: string; withDriver: boolean; promo: string }) =>
    request<{ quote: Quote }>(`/bookings/quote${qs(p)}`),
  requestExtension: (id: string, b: { newEndDate: string; note: string }) =>
    request<{ booking: Booking }>(`/bookings/${id}/extension-request`, { method: "POST", body: b }),
  carReviews: (carId: string) =>
    request<{ items: PublicReview[] }>(`/cars/${carId}/reviews`),
  myReviewedIds: () =>
    request<{ items: { bookingId: string; rating: number }[] }>("/bookings/mine/reviews"),
  createReview: (bookingId: string, b: { rating: number; comment: string }) =>
    request<unknown>(`/bookings/${bookingId}/review`, { method: "POST", body: b }),
  inspections: (bookingId: string) =>
    request<{ items: Inspection[] }>(`/bookings/${bookingId}/inspections`),
  saveInspection: (
    bookingId: string,
    b: Pick<Inspection, "kind" | "fuelLevel" | "odometer" | "notes" | "damages" | "photos">,
  ) =>
    request<{ inspection: Inspection }>(`/bookings/${bookingId}/inspections`, { method: "POST", body: b }),

  // ---- drivers ----
  drivers: () => request<{ items: Driver[] }>("/drivers"),
  createDriver: (b: DriverInput) =>
    request<{ driver: Driver }>("/drivers", { method: "POST", body: b }),
  updateDriver: (
    id: string,
    b: Partial<Pick<Driver, "name" | "phone" | "licenseNumber" | "licenseExpiry" | "active">>,
  ) => request<{ driver: Driver }>(`/drivers/${id}`, { method: "PUT", body: b }),
  deleteDriver: (id: string) =>
    request<void>(`/drivers/${id}`, { method: "DELETE" }),
  driverTrail: (id: string, hours: number) =>
    request<{ points: GeoPoint[] }>(`/drivers/${id}/trail?hours=${hours}`),
  assignDriver: (bookingId: string, driverId: string | null) =>
    request<{ booking: Booking }>(`/bookings/${bookingId}/driver`, {
      method: "PATCH",
      body: { driverId },
    }),
  addBlock: (carId: string, b: Omit<MaintenanceBlock, "id">) =>
    request<{ car: Car }>(`/cars/${carId}/blocks`, { method: "POST", body: b }),
  removeBlock: (carId: string, blockId: string) =>
    request<{ car: Car }>(`/cars/${carId}/blocks/${blockId}`, {
      method: "DELETE",
    }),

  // ---- the signed-in driver ----
  driverMe: () =>
    request<{ driver: Driver; bookings: Booking[] }>("/driver/me"),
  sendLocation: (p: {
    lat: number;
    lng: number;
    speed: number | null;
    heading: number | null;
    accuracy: number | null;
  }) => request<void>("/driver/location", { method: "POST", body: p }),
  driverSetStatus: (id: string, status: "active" | "completed") =>
    request<{ booking: Booking }>(`/driver/bookings/${id}/status`, {
      method: "PATCH",
      body: { status },
    }),

  // ---- admin: bookings ----
  extendBooking: (id: string, newEndDate: string) =>
    request<{ booking: Booking }>(`/bookings/${id}/extend`, { method: "POST", body: { newEndDate } }),
  decideExtension: (id: string, approve: boolean, reason = "") =>
    request<{ booking: Booking }>(`/bookings/${id}/extension`, { method: "PATCH", body: { approve, reason } }),
  releaseDeposit: (id: string, b: { deduction: number; reason: string }) =>
    request<{ booking: Booking }>(`/bookings/${id}/deposit/release`, { method: "POST", body: b }),

  // ---- admin: maintenance ----
  maintenance: (carId?: string) => request<{ items: Maintenance[] }>(`/maintenance${carId ? `?carId=${carId}` : ''}`),
  createMaintenance: (b: Omit<Maintenance, 'id' | 'createdAt'>) =>
    request<{ maintenance: Maintenance }>('/maintenance', { method: 'POST', body: b }),
  updateMaintenance: (id: string, b: Partial<Omit<Maintenance, 'id' | 'carId' | 'createdAt'>>) =>
    request<{ maintenance: Maintenance }>(`/maintenance/${id}`, { method: 'PUT', body: b }),
  deleteMaintenance: (id: string) => request<void>(`/maintenance/${id}`, { method: 'DELETE' }),

  // ---- admin: promos, reviews, calendar, messages ----
  promos: () => request<{ items: Promo[] }>("/promos"),
  createPromo: (b: Omit<Promo, "id" | "used" | "createdAt">) =>
    request<{ promo: Promo }>("/promos", { method: "POST", body: b }),
  updatePromo: (id: string, b: Partial<Omit<Promo, "id" | "code" | "used" | "createdAt">>) =>
    request<{ promo: Promo }>(`/promos/${id}`, { method: "PUT", body: b }),
  deletePromo: (id: string) => request<void>(`/promos/${id}`, { method: "DELETE" }),
  adminReviews: () => request<{ items: AdminReview[] }>("/reviews"),
  setReviewHidden: (id: string, hidden: boolean) =>
    request<unknown>(`/reviews/${id}`, { method: "PATCH", body: { hidden } }),
  calendar: (from: string, to: string) =>
    request<{ cars: CalendarCar[] }>(`/admin/calendar${qs({ from, to })}`),
  messages: () => request<{ items: MessageLog[] }>("/admin/messages?limit=200"),

  // ---- admin ----
  stats: () => request<AdminStats>("/admin/stats"),
  customers: () => request<{ items: Customer[] }>("/admin/customers"),
  payments: () => request<{ items: Payment[] }>("/payments"),
  recordPayment: (
    bookingId: string,
    b: { amount: number; method: PaymentMethod; note: string; kind?: "rental" | "deposit" },
  ) =>
    request<{ payment: Payment }>(`/bookings/${bookingId}/payments`, {
      method: "POST",
      body: b,
    }),
  refundPayment: (id: string) =>
    request<{ payment: Payment }>(`/payments/${id}/refund`, {
      method: "PATCH",
    }),
  /** Sends the file's raw bytes; the server checks the real format. Returns the stored URL. */
  uploadImage: async (file: File, folder: "cars" | "inspections" = "cars"): Promise<string> => {
    const token = tokenStore.get();
    let res: Response;
    try {
      res = await fetch(`/api/uploads?folder=${folder}`, {
        method: "POST",
        headers: {
          "Content-Type": file.type,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: file,
      });
    } catch {
      throw new ApiError(0, "Cannot reach the server.");
    }
    const json = await res.json().catch(() => null);
    if (!res.ok)
      throw new ApiError(
        res.status,
        res.status === 413
          ? "That image is larger than 5 MB"
          : (json?.error?.message ?? "Upload failed"),
      );
    return json.url as string;
  },
};
