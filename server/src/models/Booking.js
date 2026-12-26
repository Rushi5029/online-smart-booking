import mongoose from 'mongoose';
import { createDualModel } from '../config/localStore.js';

const passengerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    age: { type: Number, required: true, min: 1, max: 120 },
    gender: { type: String, enum: ['Male', 'Female', 'Other'], required: true },
    berthPreference: { type: String, default: 'No Preference' },
    seatNumber: { type: Number, required: true },
    seatLabel: { type: String, required: true },
    berthType: { type: String, required: true },
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    pnr: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    userEmail: {
      type: String,
      required: true,
      lowercase: true,
    },
    trainNumber: { type: String, required: true, index: true },
    trainName: { type: String, required: true },
    trainType: { type: String, default: 'Superfast' },
    journeyDate: { type: String, required: true }, // YYYY-MM-DD
    fromStation: {
      code: { type: String, required: true },
      name: { type: String, required: true },
      departure: { type: String, required: true },
    },
    toStation: {
      code: { type: String, required: true },
      name: { type: String, required: true },
      arrival: { type: String, required: true },
    },
    classCode: { type: String, required: true },
    classLabel: { type: String, required: true },
    coach: { type: String, required: true },
    quota: {
      type: String,
      enum: ['General', 'Tatkal', 'Ladies'],
      default: 'General',
    },
    quotaSurcharge: { type: Number, default: 0 },
    platform: { type: Number, default: 1 },
    seatNumbers: [{ type: Number, required: true }],
    passengers: [passengerSchema],
    baseFare: { type: Number, required: true },
    gstAmount: { type: Number, required: true },
    totalFare: { type: Number, required: true },
    paymentMethod: {
      type: String,
      enum: ['UPI', 'Card', 'NetBanking', 'Wallet'],
      default: 'UPI',
    },
    paymentDetailsLabel: { type: String, default: '' },
    paymentRef: { type: String, default: '' },
    status: {
      type: String,
      enum: ['pending_otp', 'confirmed', 'expired', 'cancelled'],
      default: 'pending_otp',
      index: true,
    },
    otpHash: { type: String, default: null },
    otpExpiresAt: { type: Date, default: null },
    otpAttempts: { type: Number, default: 0 },
    lockExpiresAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const MongooseBooking = mongoose.model('Booking', bookingSchema);
export default createDualModel('bookings', MongooseBooking, {
  status: 'pending_otp',
  otpHash: null,
  otpExpiresAt: null,
  otpAttempts: 0,
  lockExpiresAt: null,
  confirmedAt: null,
  cancelledAt: null,
});
