import mongoose from 'mongoose';
import { createDualModel } from '../config/localStore.js';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address'],
    },
    passwordHash: {
      type: String,
      required: true,
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    savedTravellers: [
      {
        name: { type: String, required: true, trim: true },
        age: { type: Number, required: true },
        gender: { type: String, enum: ['Male', 'Female', 'Other'], default: 'Male' },
        berthPreference: { type: String, default: 'No Preference' },
      },
    ],
    resetOtpHash: { type: String, default: null },
    resetOtpExpiresAt: { type: Date, default: null },
    loginOtpHash: { type: String, default: null },
    loginOtpExpiresAt: { type: Date, default: null },
  },
  { timestamps: true }
);

function toSafeJSON() {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    phone: this.phone,
    role: this.role,
    savedTravellers: this.savedTravellers || [],
    createdAt: this.createdAt,
  };
}

userSchema.methods.toSafeJSON = toSafeJSON;

const MongooseUser = mongoose.model('User', userSchema);
export default createDualModel(
  'users',
  MongooseUser,
  {
    phone: '',
    role: 'user',
    savedTravellers: [],
    resetOtpHash: null,
    resetOtpExpiresAt: null,
    loginOtpHash: null,
    loginOtpExpiresAt: null,
  },
  { toSafeJSON }
);
