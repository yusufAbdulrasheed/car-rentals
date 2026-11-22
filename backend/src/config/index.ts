import 'dotenv/config';

const env = process.env.NODE_ENV ?? 'development';
const isProd = env === 'production';

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret === 'change-me') {
  if (isProd) {
    throw new Error('JWT_SECRET must be set to a strong random value in production');
  }
  jwtSecret = 'dev-only-insecure-secret';
  console.warn('[config] JWT_SECRET not set — using an insecure development secret');
}

const num = (v: string | undefined, fallback: number) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : fallback);

// Cloudinary can be configured with the single CLOUDINARY_URL or with three separate values.
const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
const cloudKey = process.env.CLOUDINARY_API_KEY;
const cloudSecret = process.env.CLOUDINARY_API_SECRET;
const cloudinaryEnabled = !!process.env.CLOUDINARY_URL || !!(cloudName && cloudKey && cloudSecret);

export const config = {
  env,
  isProd,
  port: num(process.env.PORT, 4000),
  jwtSecret,
  jwtExpiresIn: (process.env.JWT_EXPIRES_IN ?? '1d') as `${number}${'s' | 'm' | 'h' | 'd'}`,
  corsOrigins: (process.env.CORS_ORIGIN ?? 'http://localhost:5173').split(',').map((s) => s.trim()),

  mongoUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/driveeasy',

  /** Where car and inspection photos live. Cloudinary when configured, otherwise a local folder (dev only). */
  cloudinary: { enabled: cloudinaryEnabled, cloudName, apiKey: cloudKey, apiSecret: cloudSecret, folder: process.env.CLOUDINARY_FOLDER ?? 'driveeasy' },
  localUploadDir: process.env.UPLOAD_DIR ?? './data/uploads',

  /** Extra charge per day when a customer asks for a driver (Naira). */
  driverFeePerDay: num(process.env.DRIVER_FEE_PER_DAY, 10000),
  /** A late day costs the car's daily rate times this (1.5 = 150%). */
  lateFeeMultiplier: num(process.env.LATE_FEE_MULTIPLIER, 1.5),
  /** The longest rental, including extensions. */
  maxRentalDays: num(process.env.MAX_RENTAL_DAYS, 90),

  adminEmail: process.env.ADMIN_EMAIL ?? 'admin@example.com',
  adminPassword: process.env.ADMIN_PASSWORD ?? 'Admin123!',

  /** Email goes out through SMTP (any provider). Without these, messages are only logged. */
  smtp: {
    enabled: !!process.env.SMTP_HOST,
    host: process.env.SMTP_HOST,
    port: num(process.env.SMTP_PORT, 587),
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.MAIL_FROM ?? 'DriveEasy <no-reply@example.com>',
  },
  /** SMS goes out through Twilio. Without these, messages are only logged. */
  twilio: {
    enabled: !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM),
    sid: process.env.TWILIO_ACCOUNT_SID,
    token: process.env.TWILIO_AUTH_TOKEN,
    from: process.env.TWILIO_FROM,
  },
  /** Staff alerts (new booking, extension request, overdue car) go here. */
  staffEmail: process.env.STAFF_EMAIL ?? process.env.ADMIN_EMAIL ?? 'admin@example.com',
  appName: 'DriveEasy',
} as const;
