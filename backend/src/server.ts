import { createApp } from './app.js';
import { config } from './config/index.js';
import { connectDb, disconnectDb } from './models.js';
import { seedIfEmpty } from './seed.js';
import { startScheduler } from './services/scheduler.js';
import { startKeepAlive } from './services/keepAlive.js';

try {
  await connectDb();
} catch (e) {
  console.error(`[db] Could not connect to MongoDB at ${config.mongoUri.replace(/\/\/[^@]*@/, '//***@')}\n`, (e as Error).message);
  process.exit(1);
}
console.log('[db] connected to MongoDB');
if (await seedIfEmpty()) console.log(`[db] empty database: added the demo cars and an admin (${config.adminEmail})`);
console.log(config.cloudinary.enabled ? '[storage] photos go to Cloudinary' : '[storage] Cloudinary is not configured: photos are saved on this machine (fine for development only)');
if (!config.smtp.enabled) console.log('[notify] SMTP is not configured: emails are logged, not sent');
if (!config.twilio.enabled) console.log('[notify] Twilio is not configured: SMS are logged, not sent');

const stopScheduler = startScheduler();
let stopKeepAlive = () => {};
const server = createApp().listen(config.port, () => {
  console.log(`[server] API listening on http://localhost:${config.port}/api (${config.env})`);
  stopKeepAlive = startKeepAlive();
});

const shutdown = (sig: string) => {
  console.log(`[server] ${sig} received, shutting down`);
  stopScheduler();
  stopKeepAlive();
  server.close(() => void disconnectDb().then(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));