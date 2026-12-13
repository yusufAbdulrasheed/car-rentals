import express, { Router } from 'express';
import mongoose from 'mongoose';
import { config } from '../config/index.js';
import * as admins from '../controllers/admin.js';
import * as auth from '../controllers/auth.js';
import * as bookings from '../controllers/bookings.js';
import * as cars from '../controllers/cars.js';
import * as drivers from '../controllers/drivers.js';
import * as inspections from '../controllers/inspections.js';
import * as maintenance from '../controllers/maintenance.js';
import * as payments from '../controllers/payments.js';
import * as promos from '../controllers/promos.js';
import * as reviews from '../controllers/reviews.js';
import * as uploads from '../controllers/uploads.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { authLimiter, trackingLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import * as v from '../validators/index.js';

const router = Router();
const admin = [requireAuth, requireRole('admin')];
const driverOnly = [requireAuth, requireRole('driver')];
const idParam = validate(v.idParamSchema, 'params');

router.get('/health', (_req, res) => {
  const up = mongoose.connection.readyState === 1;
  res.status(up ? 200 : 503).json({ status: up ? 'ok' : 'database unavailable', uptime: process.uptime() });
});

router.get('/config', (_req, res) => {
  res.json({ driverFeePerDay: config.driverFeePerDay, lateFeeMultiplier: config.lateFeeMultiplier, maxRentalDays: config.maxRentalDays });
});

// ---- auth ----
router.post('/auth/register', authLimiter, validate(v.registerSchema), auth.register);
router.post('/auth/login', authLimiter, validate(v.loginSchema), auth.login);
router.get('/auth/me', requireAuth, auth.me);

// ---- cars ----
router.get('/cars', optionalAuth, validate(v.listCarsQuerySchema, 'query'), cars.listCars);
router.get('/cars/:id', optionalAuth, idParam, cars.getCar);
router.get('/cars/:id/availability', idParam, cars.carAvailability);
router.get('/cars/:id/reviews', idParam, reviews.carReviews);
router.post('/cars', ...admin, validate(v.createCarSchema), cars.createCar);
router.put('/cars/:id', ...admin, idParam, validate(v.updateCarSchema), cars.updateCar);
router.delete('/cars/:id', ...admin, idParam, cars.deleteCar);
router.post('/cars/:id/blocks', ...admin, idParam, validate(v.blockSchema), cars.addBlock);
router.delete('/cars/:id/blocks/:blockId', ...admin, validate(v.blockParamsSchema, 'params'), cars.removeBlock);

// ---- bookings: customers ----
router.get('/bookings/quote', validate(v.quoteQuerySchema, 'query'), bookings.quote);
router.post('/bookings', requireAuth, validate(v.createBookingSchema), bookings.createBooking);
router.get('/bookings/mine', requireAuth, bookings.myBookings);
router.get('/bookings/mine/reviews', requireAuth, reviews.myReviewedIds);
router.patch('/bookings/:id/cancel', requireAuth, idParam, bookings.cancelBooking);
router.post('/bookings/:id/extension-request', requireAuth, idParam, validate(v.extensionRequestSchema), bookings.requestExtension);
router.post('/bookings/:id/review', requireAuth, idParam, validate(v.reviewSchema), reviews.createReview);

// ---- bookings: staff ----
router.get('/bookings', ...admin, bookings.allBookings);
router.patch('/bookings/:id/status', ...admin, idParam, validate(v.bookingStatusSchema), bookings.updateBookingStatus);
router.patch('/bookings/:id/driver', ...admin, idParam, validate(v.assignDriverSchema), drivers.assign);
router.post('/bookings/:id/extend', ...admin, idParam, validate(v.extendSchema), bookings.extendBooking);
router.patch('/bookings/:id/extension', ...admin, idParam, validate(v.extensionDecisionSchema), bookings.decideExtension);
router.post('/bookings/:id/deposit/release', ...admin, idParam, validate(v.releaseDepositSchema), bookings.releaseDeposit);
router.post('/bookings/:id/payments', ...admin, idParam, validate(v.createPaymentSchema), payments.recordPayment);

// ---- inspections (staff, the assigned driver; the customer can read) ----
router.get('/bookings/:id/inspections', requireAuth, idParam, inspections.listInspections);
router.post('/bookings/:id/inspections', requireAuth, requireRole('admin', 'driver'), idParam, validate(v.inspectionSchema), inspections.saveInspection);

// ---- maintenance (admin) ----
router.get('/maintenance', ...admin, validate(v.maintenanceQuerySchema, 'query'), maintenance.listMaintenance);
router.post('/maintenance', ...admin, validate(v.maintenanceSchema), maintenance.createMaintenance);
router.put('/maintenance/:id', ...admin, idParam, maintenance.updateMaintenance);
router.delete('/maintenance/:id', ...admin, idParam, maintenance.deleteMaintenance);

// ---- drivers (admin) ----
router.get('/drivers', ...admin, trackingLimiter, drivers.listDrivers);
router.post('/drivers', ...admin, validate(v.createDriverSchema), drivers.createDriver);
router.put('/drivers/:id', ...admin, idParam, validate(v.updateDriverSchema), drivers.updateDriver);
router.delete('/drivers/:id', ...admin, idParam, drivers.deleteDriver);
router.get('/drivers/:id/trail', ...admin, trackingLimiter, idParam, validate(v.trailQuerySchema, 'query'), drivers.driverTrail);

// ---- the driver's own phone ----
router.get('/driver/me', ...driverOnly, drivers.driverMe);
router.post('/driver/location', ...driverOnly, trackingLimiter, validate(v.locationSchema), drivers.postLocation);
router.patch('/driver/bookings/:id/status', ...driverOnly, idParam, validate(v.driverStatusSchema), drivers.driverSetStatus);

// ---- payments (admin) ----
router.get('/payments', ...admin, payments.listPayments);
router.patch('/payments/:id/refund', ...admin, idParam, payments.refundPayment);

// ---- promo codes (admin) ----
router.get('/promos', ...admin, promos.listPromos);
router.post('/promos', ...admin, validate(v.createPromoSchema), promos.createPromo);
router.put('/promos/:id', ...admin, idParam, validate(v.updatePromoSchema), promos.updatePromo);
router.delete('/promos/:id', ...admin, idParam, promos.deletePromo);

// ---- reviews (admin moderation) ----
router.get('/reviews', ...admin, reviews.listReviews);
router.patch('/reviews/:id', ...admin, idParam, validate(v.reviewVisibilitySchema), reviews.setReviewHidden);

// ---- dashboard, calendar, message log (admin) ----
router.get('/admin/stats', ...admin, admins.stats);
router.get('/admin/customers', ...admin, admins.customers);
router.get('/admin/calendar', ...admin, validate(v.calendarQuerySchema, 'query'), admins.calendar);
router.get('/admin/messages', ...admin, validate(v.limitQuerySchema, 'query'), admins.messages);

// ---- image uploads: the raw image bytes are the request body ----
router.post(
  '/uploads',
  requireAuth,
  requireRole('admin', 'driver'),
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '5mb' }),
  validate(v.uploadQuerySchema, 'query'),
  uploads.uploadImage,
);

export default router;
