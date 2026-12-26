import mongoose from 'mongoose';
import { enableLocalStore } from './localStore.js';

const isLocalUri = (uri) =>
  uri.includes('127.0.0.1') || uri.includes('localhost');

export const connectDB = async () => {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ritc_train_booking';
  mongoose.set('strictQuery', true);

  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: isLocalUri(uri) ? 2500 : 10000,
    });
    console.log(`[DB] Connected to MongoDB: ${conn.connection.host}/${conn.connection.name}`);
    return { mode: 'mongodb', conn };
  } catch (err) {
    const canFallback =
      process.env.NODE_ENV !== 'production' && isLocalUri(uri);

    if (!canFallback) {
      console.error('[DB] Failed to connect to MongoDB:', err.message);
      console.error('[DB] Set MONGODB_URI in server/.env to a valid MongoDB Atlas or local MongoDB URI.');
      throw err;
    }

    enableLocalStore();
    console.log('\n[DB] ---------------------------------------------------------------');
    console.log('[DB] Local MongoDB (127.0.0.1:27017) is not running on this PC.');
    console.log('[DB] Switched automatically to built-in persistent dev database');
    console.log('[DB] saved in server/.local-db/ so you can run the app right now!');
    console.log('[DB] (For MongoDB Atlas / Render deploy, set MONGODB_URI in .env)');
    console.log('[DB] ---------------------------------------------------------------\n');
    return { mode: 'local' };
  }
};

export const disconnectDB = async () => {
  try {
    await mongoose.disconnect();
  } catch {
    // ignore
  }
};
