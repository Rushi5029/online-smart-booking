import mongoose from 'mongoose';
import { createDualModel } from '../config/localStore.js';

const seatInventorySchema = new mongoose.Schema(
  {
    trainNumber: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    journeyDate: {
      type: String, // YYYY-MM-DD
      required: true,
      index: true,
    },
    coach: {
      type: String, // e.g., B1, A1, S1, C1
      required: true,
      uppercase: true,
      trim: true,
    },
    classCode: {
      type: String, // e.g., 3A, 2A, SL, CC
      required: true,
      uppercase: true,
      trim: true,
    },
    seatNumber: {
      type: Number,
      required: true,
    },
    seatLabel: {
      type: String, // e.g., B1-12
      required: true,
    },
    berthType: {
      type: String,
      enum: ['LB', 'MB', 'UB', 'SL', 'SU', 'WS', 'MS', 'AS'], // Lower/Middle/Upper/Side Lower/Side Upper/Window/Middle/Aisle
      default: 'LB',
    },
    status: {
      type: String,
      enum: ['available', 'locked', 'booked'],
      default: 'available',
      index: true,
    },
    lockedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    lockedByName: {
      type: String,
      default: null,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    lockExpiresAt: {
      type: Date,
      default: null,
      index: true,
    },
    bookedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
    pnr: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

// Guarantees only ONE document can ever exist per train + date + coach + seatNumber
seatInventorySchema.index(
  { trainNumber: 1, journeyDate: 1, coach: 1, seatNumber: 1 },
  { unique: true }
);

const MongooseSeatInventory = mongoose.model('SeatInventory', seatInventorySchema);
export default createDualModel('seats', MongooseSeatInventory, {
  berthType: 'LB',
  status: 'available',
  lockedBy: null,
  lockedByName: null,
  lockedAt: null,
  lockExpiresAt: null,
  bookedBy: null,
  bookingId: null,
  pnr: null,
});
