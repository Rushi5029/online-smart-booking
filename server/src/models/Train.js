import mongoose from 'mongoose';
import { createDualModel } from '../config/localStore.js';

const stopSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    arrival: { type: String, required: true }, // "08:32" or "START"
    departure: { type: String, required: true }, // "17:00" or "END"
    day: { type: Number, default: 1 },
    platform: { type: Number, default: 1 },
    distanceKm: { type: Number, default: 0 },
  },
  { _id: false }
);

const classInfoSchema = new mongoose.Schema(
  {
    code: { type: String, required: true }, // 1A, 2A, 3A, SL, CC, EC
    label: { type: String, required: true },
    fare: { type: Number, required: true },
    coaches: [{ type: String, required: true }], // e.g., ["A1", "A2"]
    seatsPerCoach: { type: Number, default: 24 },
  },
  { _id: false }
);

const trainSchema = new mongoose.Schema(
  {
    trainNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ['Rajdhani', 'Shatabdi', 'Vande Bharat', 'Duronto', 'Superfast', 'Mail/Express', 'Garib Rath'],
      default: 'Superfast',
    },
    source: {
      code: { type: String, required: true, uppercase: true },
      name: { type: String, required: true },
      city: { type: String, required: true },
    },
    destination: {
      code: { type: String, required: true, uppercase: true },
      name: { type: String, required: true },
      city: { type: String, required: true },
    },
    departureTime: { type: String, required: true }, // "17:00"
    arrivalTime: { type: String, required: true }, // "08:32"
    arrivalDayOffset: { type: Number, default: 0 },
    duration: { type: String, required: true }, // "15h 32m"
    distanceKm: { type: Number, required: true },
    runningDays: [{ type: String, enum: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] }],
    pantryAvailable: { type: Boolean, default: true },
    delayMinutes: { type: Number, default: 0 },
    liveStatus: {
      type: String,
      enum: ['On Time', 'Delayed', 'Platform Changed', 'Cancelled'],
      default: 'On Time',
    },
    platformOverride: { type: Number, default: null },
    statusNote: { type: String, default: '' },
    stops: [stopSchema],
    classes: [classInfoSchema],
  },
  { timestamps: true }
);

trainSchema.index({ 'stops.code': 1 });

const MongooseTrain = mongoose.model('Train', trainSchema);
export default createDualModel('trains', MongooseTrain, {
  pantryAvailable: true,
  delayMinutes: 0,
  liveStatus: 'On Time',
  platformOverride: null,
  statusNote: '',
  stops: [],
  classes: [],
});
