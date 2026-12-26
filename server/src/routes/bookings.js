import express from 'express';
import crypto from 'crypto';
import Train from '../models/Train.js';
import SeatInventory from '../models/SeatInventory.js';
import Booking from '../models/Booking.js';
import { requireAuth } from '../middleware/auth.js';
import { getTrainFast } from '../utils/trainCatalog.js';
import {
  generatePNR,
  generateOtp,
  hashOtp,
  verifyOtpHash,
  releaseExpiredLocks,
} from '../utils/seatLock.js';
import { sendOtpEmail, sendTicketConfirmationEmail } from '../utils/emailService.js';

const router = express.Router();

const emitRoomUpdate = (req, trainNumber, journeyDate, coach, payload) => {
  const io = req.app.get('io');
  if (!io) return;
  io.to(`${trainNumber}:${journeyDate}:${coach}`).emit('seats:updated', {
    trainNumber,
    journeyDate,
    coach,
    ...payload,
  });
};

// POST /api/bookings/initiate — Validate lock, save passenger & payment details, send 6-digit OTP to user's login email
router.post('/initiate', requireAuth, async (req, res) => {
  try {
    const {
      trainNumber,
      journeyDate,
      coach,
      fromCode,
      toCode,
      passengers,
      quota = 'General',
      paymentMethod = 'UPI',
      paymentDetailsLabel = '',
    } = req.body;

    if (!trainNumber || !journeyDate || !coach || !Array.isArray(passengers) || passengers.length === 0) {
      return res.status(400).json({ message: 'Train, journey date, coach, and passenger details are required.' });
    }

    for (const p of passengers) {
      if (!p.name || !String(p.name).trim() || !p.age || !p.gender || !p.seatNumber) {
        return res.status(400).json({ message: 'Please complete name, age, gender, and seat for every passenger.' });
      }
    }

    const seatNumbers = passengers.map((p) => Number(p.seatNumber));
    const normalizedCoach = String(coach).trim().toUpperCase();

    await releaseExpiredLocks({ trainNumber, journeyDate, coach: normalizedCoach });

    const train = getTrainFast(String(trainNumber).trim());
    if (!train) return res.status(404).json({ message: 'Train not found.' });

    const classInfo = train.classes.find((c) => c.coaches.includes(normalizedCoach));
    if (!classInfo) return res.status(404).json({ message: 'Coach not found for this train.' });

    const now = new Date();
    const seats = await SeatInventory.find({
      trainNumber: train.trainNumber,
      journeyDate,
      coach: normalizedCoach,
      seatNumber: { $in: seatNumbers },
    }).lean();

    if (seats.length !== seatNumbers.length) {
      return res.status(404).json({ message: 'One or more selected seats could not be found.' });
    }

    // Verify ALL seats are STILL locked by this exact user and not expired
    for (const seat of seats) {
      if (seat.status !== 'locked' || String(seat.lockedBy) !== String(req.user._id)) {
        return res.status(409).json({
          code: 'LOCK_LOST',
          message: `Seat ${seat.seatLabel} is no longer locked by you (it may have expired after 10 minutes). Please re-select your seat.`,
        });
      }
      if (!seat.lockExpiresAt || new Date(seat.lockExpiresAt).getTime() <= now.getTime()) {
        return res.status(410).json({
          code: 'LOCK_EXPIRED',
          message: `Your 10-minute seat lock on ${seat.seatLabel} has expired. The seat is now available to other users.`,
        });
      }
    }

    const fromStop =
      train.stops.find((s) => s.code === String(fromCode || '').toUpperCase()) || train.stops[0];
    const toStop =
      train.stops.find((s) => s.code === String(toCode || '').toUpperCase()) ||
      train.stops[train.stops.length - 1];

    const normalizedQuota = ['General', 'Tatkal', 'Ladies'].includes(quota) ? quota : 'General';
    const distanceSegment = Math.max(50, toStop.distanceKm - fromStop.distanceKm);
    const fareRatio =
      fromCode || toCode ? Math.max(0.3, Math.min(1, distanceSegment / Math.max(50, train.distanceKm))) : 1;
    const farePerSeat = Math.round((classInfo.fare * fareRatio) / 5) * 5;
    const baseFare = farePerSeat * seatNumbers.length;
    const quotaSurcharge = normalizedQuota === 'Tatkal' ? Math.round(Math.min(400, farePerSeat * 0.25)) * seatNumbers.length : 0;
    const taxableFare = baseFare + quotaSurcharge;
    const gstAmount = classInfo.code === 'SL' ? 0 : Math.round(taxableFare * 0.05);
    const totalFare = taxableFare + gstAmount;
    const boardingPlatform = Number(train.platformOverride) || fromStop.platform || 1;

    const earliestLockExpiry = seats.reduce(
      (min, s) => (new Date(s.lockExpiresAt) < min ? new Date(s.lockExpiresAt) : min),
      new Date(seats[0].lockExpiresAt)
    );

    const otpExpiryMins = Number(process.env.OTP_EXPIRY_MINUTES) || 10;
    const otpExpiresAt = new Date(
      Math.min(earliestLockExpiry.getTime(), now.getTime() + otpExpiryMins * 60 * 1000)
    );

    const otp = generateOtp();
    const otpHash = hashOtp(otp);
    const seatByNum = new Map(seats.map((s) => [s.seatNumber, s]));

    // Cancel any previous pending_otp booking by this user for the same train/date/coach
    await Booking.updateMany(
      {
        user: req.user._id,
        trainNumber: train.trainNumber,
        journeyDate,
        coach: normalizedCoach,
        status: 'pending_otp',
      },
      { $set: { status: 'expired' } }
    );

    const pnr = generatePNR();
    const paymentRef = `OSB-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const booking = await Booking.create({
      pnr,
      user: req.user._id,
      userEmail: req.user.email,
      trainNumber: train.trainNumber,
      trainName: train.name,
      trainType: train.type,
      journeyDate,
      fromStation: {
        code: fromStop.code,
        name: fromStop.name,
        departure: fromStop.departure === 'END' ? train.departureTime : fromStop.departure,
      },
      toStation: {
        code: toStop.code,
        name: toStop.name,
        arrival: toStop.arrival === 'START' ? train.arrivalTime : toStop.arrival,
      },
      classCode: classInfo.code,
      classLabel: classInfo.label,
      coach: normalizedCoach,
      quota: normalizedQuota,
      quotaSurcharge,
      platform: boardingPlatform,
      seatNumbers,
      passengers: passengers.map((p) => {
        const s = seatByNum.get(Number(p.seatNumber));
        return {
          name: String(p.name).trim(),
          age: Number(p.age),
          gender: p.gender,
          berthPreference: p.berthPreference || 'No Preference',
          seatNumber: s.seatNumber,
          seatLabel: s.seatLabel,
          berthType: s.berthType,
        };
      }),
      baseFare,
      gstAmount,
      totalFare,
      paymentMethod,
      paymentDetailsLabel: String(paymentDetailsLabel || paymentMethod).slice(0, 60),
      paymentRef,
      status: 'pending_otp',
      otpHash,
      otpExpiresAt,
      lockExpiresAt: earliestLockExpiry,
    });

    const minutesLeft = Math.max(1, Math.ceil((otpExpiresAt.getTime() - now.getTime()) / 60000));
    const mailResult = await sendOtpEmail({
      to: req.user.email,
      passengerName: req.user.name,
      otp,
      pnr,
      trainLabel: `${train.trainNumber} — ${train.name}`,
      seats: seats.map((s) => s.seatLabel).join(', '),
      journeyDate,
      expiresMinutes: minutesLeft,
    });

    return res.status(201).json({
      message:
        mailResult.deliveredVia === 'smtp'
          ? `A 6-digit OTP has been sent to ${req.user.email}.`
          : `OTP generated for ${req.user.email}. (Dev mode: SMTP not configured yet — check server console or banner.)`,
      bookingId: booking._id,
      pnr: booking.pnr,
      sentToEmail: req.user.email,
      lockExpiresAt: earliestLockExpiry,
      otpExpiresAt,
      totalFare,
      baseFare,
      quota: normalizedQuota,
      quotaSurcharge,
      platform: boardingPlatform,
      gstAmount,
      deliveredVia: mailResult.deliveredVia,
      devPreviewOtp: mailResult.devPreviewOtp, // ALWAYS null in production or when real SMTP is configured
    });
  } catch (err) {
    console.error('[INITIATE BOOKING]', err);
    return res.status(500).json({ message: 'Failed to initiate payment and send OTP.' });
  }
});

// POST /api/bookings/verify-otp — Verify OTP & permanently occupy seats
router.post('/verify-otp', requireAuth, async (req, res) => {
  try {
    const { bookingId, otp } = req.body;
    if (!bookingId || !otp) {
      return res.status(400).json({ message: 'Booking reference and 6-digit OTP are required.' });
    }

    const booking = await Booking.findOne({ _id: bookingId, user: req.user._id });
    if (!booking) {
      return res.status(404).json({ message: 'Booking session not found.' });
    }
    if (booking.status === 'confirmed') {
      return res.json({ message: 'Booking already confirmed.', booking });
    }
    if (booking.status !== 'pending_otp') {
      return res.status(410).json({ message: 'This booking session is no longer active.' });
    }

    const now = new Date();
    if (!booking.lockExpiresAt || booking.lockExpiresAt <= now || !booking.otpExpiresAt || booking.otpExpiresAt <= now) {
      booking.status = 'expired';
      await booking.save();
      await releaseExpiredLocks({
        trainNumber: booking.trainNumber,
        journeyDate: booking.journeyDate,
        coach: booking.coach,
      });
      return res.status(410).json({
        code: 'LOCK_EXPIRED',
        message: 'Your 10-minute seat lock has expired. The seat(s) have been released to other users.',
      });
    }

    if (booking.otpAttempts >= 5) {
      return res.status(429).json({
        message: 'Too many invalid OTP attempts. Please resend a new OTP.',
      });
    }

    const isValid = verifyOtpHash(String(otp).trim(), booking.otpHash);
    if (!isValid) {
      booking.otpAttempts += 1;
      await booking.save();
      return res.status(400).json({
        message: `Invalid OTP. Please check ${booking.userEmail} and try again. (${5 - booking.otpAttempts} attempt(s) left)`,
      });
    }

    // Atomically flip ONLY seats still locked by this exact user within window -> booked
    const updateRes = await SeatInventory.updateMany(
      {
        trainNumber: booking.trainNumber,
        journeyDate: booking.journeyDate,
        coach: booking.coach,
        seatNumber: { $in: booking.seatNumbers },
        status: 'locked',
        lockedBy: req.user._id,
        lockExpiresAt: { $gt: now },
      },
      {
        $set: {
          status: 'booked',
          bookedBy: req.user._id,
          bookingId: booking._id,
          pnr: booking.pnr,
          lockedBy: null,
          lockedByName: null,
          lockedAt: null,
          lockExpiresAt: null,
        },
      }
    );

    if (updateRes.modifiedCount !== booking.seatNumbers.length) {
      booking.status = 'expired';
      await booking.save();
      return res.status(410).json({
        code: 'LOCK_EXPIRED',
        message: 'Seat lock expired right before confirmation. Please re-select your seat.',
      });
    }

    booking.status = 'confirmed';
    booking.otpHash = null;
    booking.confirmedAt = now;
    await booking.save();

    emitRoomUpdate(req, booking.trainNumber, booking.journeyDate, booking.coach, {
      reason: 'booked',
      seatNumbers: booking.seatNumbers,
      seatLabels: booking.passengers.map((p) => p.seatLabel),
      actorId: String(req.user._id),
    });

    // Fire confirmation email asynchronously
    sendTicketConfirmationEmail({ to: req.user.email, booking }).catch((err) =>
      console.error('[CONFIRM EMAIL]', err.message)
    );

    return res.json({
      message: `Payment verified! Seat(s) permanently booked under PNR ${booking.pnr}.`,
      booking,
    });
  } catch (err) {
    console.error('[VERIFY OTP]', err);
    return res.status(500).json({ message: 'Failed to verify OTP.' });
  }
});

// POST /api/bookings/resend-otp — Resend OTP if 10-minute lock is still valid
router.post('/resend-otp', requireAuth, async (req, res) => {
  try {
    const { bookingId } = req.body;
    const booking = await Booking.findOne({ _id: bookingId, user: req.user._id, status: 'pending_otp' });
    if (!booking) {
      return res.status(404).json({ message: 'Active pending booking not found.' });
    }

    const now = new Date();
    if (!booking.lockExpiresAt || booking.lockExpiresAt <= now) {
      booking.status = 'expired';
      await booking.save();
      return res.status(410).json({ message: 'Your 10-minute seat lock has expired.' });
    }

    const otp = generateOtp();
    booking.otpHash = hashOtp(otp);
    booking.otpAttempts = 0;
    booking.otpExpiresAt = booking.lockExpiresAt;
    await booking.save();

    const minsLeft = Math.max(1, Math.ceil((booking.lockExpiresAt.getTime() - now.getTime()) / 60000));
    const mailResult = await sendOtpEmail({
      to: req.user.email,
      passengerName: req.user.name,
      otp,
      pnr: booking.pnr,
      trainLabel: `${booking.trainNumber} — ${booking.trainName}`,
      seats: booking.passengers.map((p) => p.seatLabel).join(', '),
      journeyDate: booking.journeyDate,
      expiresMinutes: minsLeft,
    });

    return res.json({
      message: `A fresh OTP has been sent to ${req.user.email}.`,
      deliveredVia: mailResult.deliveredVia,
      devPreviewOtp: mailResult.devPreviewOtp,
    });
  } catch (err) {
    console.error('[RESEND OTP]', err);
    return res.status(500).json({ message: 'Failed to resend OTP.' });
  }
});

// GET /api/bookings/my
router.get('/my', requireAuth, async (req, res) => {
  try {
    const bookings = await Booking.find({
      user: req.user._id,
      status: { $in: ['confirmed', 'cancelled', 'pending_otp'] },
    })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ bookings });
  } catch (err) {
    console.error('[MY BOOKINGS]', err);
    res.status(500).json({ message: 'Failed to load your bookings.' });
  }
});

// GET /api/bookings/pnr/:pnr
router.get('/pnr/:pnr', async (req, res) => {
  try {
    const pnr = String(req.params.pnr).trim();
    const booking = await Booking.findOne({ pnr })
      .select('-otpHash -otpAttempts')
      .lean();
    if (!booking) {
      return res.status(404).json({ message: `No ticket found for PNR ${pnr}.` });
    }
    res.json({ booking });
  } catch (err) {
    console.error('[PNR LOOKUP]', err);
    res.status(500).json({ message: 'Failed to check PNR status.' });
  }
});

// POST /api/bookings/:id/cancel — Cancel a confirmed booking & free seats
router.post('/:id/cancel', requireAuth, async (req, res) => {
  try {
    const booking = await Booking.findOne({ _id: req.params.id, user: req.user._id });
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found.' });
    }
    if (booking.status !== 'confirmed') {
      return res.status(400).json({ message: 'Only confirmed bookings can be cancelled.' });
    }

    booking.status = 'cancelled';
    booking.cancelledAt = new Date();
    await booking.save();

    await SeatInventory.updateMany(
      {
        trainNumber: booking.trainNumber,
        journeyDate: booking.journeyDate,
        coach: booking.coach,
        seatNumber: { $in: booking.seatNumbers },
        bookingId: booking._id,
      },
      {
        $set: {
          status: 'available',
          bookedBy: null,
          bookingId: null,
          pnr: null,
          lockedBy: null,
          lockedByName: null,
          lockedAt: null,
          lockExpiresAt: null,
        },
      }
    );

    emitRoomUpdate(req, booking.trainNumber, booking.journeyDate, booking.coach, {
      reason: 'cancelled',
      seatNumbers: booking.seatNumbers,
    });

    res.json({ message: `Booking ${booking.pnr} cancelled and seats released.`, booking });
  } catch (err) {
    console.error('[CANCEL BOOKING]', err);
    res.status(500).json({ message: 'Failed to cancel booking.' });
  }
});

export default router;
