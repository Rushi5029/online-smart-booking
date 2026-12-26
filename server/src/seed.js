import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { connectDB } from './config/db.js';
import Train from './models/Train.js';
import User from './models/User.js';
import { TRAINS_DATA } from './data/trainsData.js';

export const seedTrains = async () => {
  let inserted = 0;
  for (const train of TRAINS_DATA) {
    const res = await Train.findOneAndUpdate(
      { trainNumber: train.trainNumber },
      { $set: train },
      { upsert: true, new: false }
    );
    if (!res) inserted += 1;
  }
  console.log(`[SEED] Synced ${TRAINS_DATA.length} IRCTC trains (${inserted} newly added).`);

  // Seed default demo admin account in non-production environments only
  if (process.env.NODE_ENV !== 'production') {
    const adminEmail = 'admin@onlinesmartbooking.in';
    const exists = await User.findOne({ email: adminEmail }).lean();
    if (!exists) {
      const passwordHash = await bcrypt.hash('admin123', 10);
      await User.create({
        name: 'OSB Admin',
        email: adminEmail,
        passwordHash,
        phone: '',
        role: 'admin',
      });
      console.log(`[SEED] Dev Admin ready: ${adminEmail} / admin123`);
    }
  }
};

// Allow running directly via `npm run seed`
const isDirectRun = process.argv[1] && process.argv[1].endsWith('seed.js');
if (isDirectRun) {
  connectDB()
    .then(async () => {
      await seedTrains();
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
