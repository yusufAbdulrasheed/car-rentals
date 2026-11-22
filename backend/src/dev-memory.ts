/**
 * Development helper: starts a throwaway MongoDB in memory, so you can try the app without installing
 * MongoDB or creating an Atlas cluster. Everything is lost when you stop it.
 *
 *   npm run dev:memory            starts the database on port 27018 (first run downloads a MongoDB binary)
 *   npm run dev:memory -- --api   also starts the API against it
 *
 * Then, in another terminal, run the API or the demo against it:
 *   MONGODB_URI=mongodb://127.0.0.1:27018/driveeasy npm run dev
 */
import { MongoMemoryServer } from 'mongodb-memory-server';

const port = Number(process.env['MEMORY_MONGO_PORT'] ?? 27018);
const mongod = await MongoMemoryServer.create({ instance: { port } });
const uri = mongod.getUri('driveeasy');
console.log(`[dev-memory] MongoDB is running: ${uri}`);

if (process.argv.includes('--api')) {
  process.env['MONGODB_URI'] = uri;
  await import('./server.js');
} else {
  console.log('[dev-memory] set MONGODB_URI to that address in another terminal. Press Ctrl+C to stop.');
}

const stop = () => void mongod.stop().then(() => process.exit(0));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
