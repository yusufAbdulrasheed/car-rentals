# DriveEasy: Car Rental Platform

- **frontend/**: React + TypeScript (Vite, React Router, Leaflet for the live map)
- **backend/**: Node.js + Express 5 + TypeScript, **MongoDB** (Mongoose), **Cloudinary** photos, JWT auth, Joi validation, rate limiting

## Run it

You need Node 20+ and a MongoDB database.

```bash
# terminal 1: API
cd backend
cp .env.example .env        # then edit .env (see below)
npm install
npm run dev                 # http://localhost:4000/api

# terminal 2: website + admin panel
cd frontend
npm install
npm run dev                 # http://localhost:5173
```

On first start against an empty database the API creates an admin (`admin@example.com` / `Admin123!`, change it in `.env`) and 9 demo cars. The admin panel is at `/admin`.

### MongoDB

Set `MONGODB_URI` in `backend/.env`. Either a local server (`mongodb://127.0.0.1:27017/driveeasy`) or a free Atlas cluster (`mongodb+srv://user:password@cluster.mongodb.net/driveeasy`). In Atlas, add your IP address under *Network Access*.

No MongoDB handy? `npm run dev:memory` in `backend/` starts a throwaway one in memory (data is lost when you stop it). Then run the API with `MONGODB_URI=mongodb://127.0.0.1:27018/driveeasy`.

### Moving your existing data from the old JSON file

```bash
cd backend
npm run migrate:json                  # reads ./data/db.json
npm run migrate:json -- path/to/db.json
```

Ids are kept and it is safe to run twice. If Cloudinary is configured, photos that were uploaded to this machine are copied to Cloudinary and the cars are updated to the new addresses.

### Cloudinary (car and inspection photos)

Put `CLOUDINARY_URL` (or the three `CLOUDINARY_*` values) in `.env`. Photos are uploaded through the API (the secret never reaches the browser) into `driveeasy/cars` and `driveeasy/inspections`. When removed in the admin panel they are deleted from Cloudinary too. Without Cloudinary settings, photos are saved in `backend/data/uploads`. That is for development only, because many hosts wipe local files on every deploy.

### Email and SMS

- Email: set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` (any SMTP provider).
- SMS: set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`. Customers add a phone number when they register; Nigerian numbers written as `0803…` are converted to `+234…`.
- Until they are set, messages are not sent but are **logged**. See them under Admin → Messages.

## What it does

**Customers:** search by dates and filters, see live availability, price shown by the server (including promo code and optional driver), refundable deposit shown up front, bookings with payment status, extension requests, condition reports, reviews with star ratings.

**Admin panel (`/admin`):**

| Page | What for |
|---|---|
| Dashboard | revenue, bookings, outstanding money, deposits held, overdue cars, extension requests, charts |
| Bookings | every booking with filters; the *Manage* drawer handles payments, deposit, driver, extension, condition reports, cancel |
| Calendar | one row per car, 4 weeks at a time: bookings and workshop dates |
| Payments | received, outstanding, refunds, CSV export |
| Cars | add/edit/delete, photos (Cloudinary), deposit, service dates, listed/hidden |
| Drivers + Live map | driver accounts, assign to bookings, live GPS from the driver's phone with route history |
| Customers | spend and booking history |
| Promo codes | percent or fixed, minimum days, dates, usage limit |
| Reviews | hide or show customer reviews |
| Messages | log of every email and SMS |

**Drivers** sign in on the normal Sign in page and land on `/driver`: their trips, start/finish a trip, share their location, fill in a condition report with photos.

### Rules the server enforces

- Prices, days, discounts, deposits and late fees are always computed on the server.
- A car can never be double booked: availability is checked and the booking written while holding a short lock stored in MongoDB, so it also holds with several server processes.
- A driver can't have two overlapping bookings, and their licence must still be valid on the return date.
- Late return: each late day costs the daily rate × `LATE_FEE_MULTIPLIER` (default 1.5). A car that is overdue stays blocked until tomorrow.
- Extensions re-check the car and driver for the extra days, then add them to the total.
- A security deposit is not revenue until money is kept from it for damage or fees. Settling it returns the rest.
- Payments, deposit settlements, refunds and promo redemptions are atomic, so a double click can't do them twice.

## Scripts (backend)

| Command | |
|---|---|
| `npm run dev` | API with auto-reload |
| `npm run demo` | sample customers, drivers, bookings, reviews, promo codes (**never on a real database**) |
| `npm run simulate` | demo drivers drive around Lagos so you can watch the Live map |
| `npm run migrate:json` | import the old `data/db.json` |
| `npm run dev:memory` | throwaway in-memory MongoDB |

## Notes and limits

- Driver tracking works only while the driver's page is open and the screen is on. Continuous tracking needs a native app or a GPS unit in the car. Browsers only share location over HTTPS (or `localhost`).
- The JWT is kept in `localStorage` for simplicity. For production prefer an httpOnly cookie with CSRF protection.
- The dashboard totals are computed from all bookings in memory, which is fine for a small fleet. For tens of thousands of bookings, move them to aggregation queries.
- Not built: online card payments (payments are recorded by staff), password reset, automated tests.
