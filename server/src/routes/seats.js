import express from 'express';
import jwt from 'jsonwebtoken';
import Train from '../models/Train.js';
import SeatInventory from '../models/SeatInventory.js';
import Booking from '../models/Booking.js';
import { requireAuth } from '../middleware/auth.js';
import { getTrainFast, calcSegmentFare } from '../utils/trainCatalog.js';
import {
  ensureCoachSeats,
  releaseExpiredLocks,
  getLockDurationMs,
  formatRetryMessage,
  serializeSeat,
} from '../utils/seatLock.js';

const router = express.Router();

const emitRoomUpdate = (req, trainNumber, journeyDate, coach, payload) => {
  const io = req.app.get('io');
  if (!io) return;
  const room = `${trainNumber}:${journeyDate}:${coach}`;
  io.to(room).emit('seats:updated', {
    trainNumber,
    journeyDate,
    coach,
    ...payload,
  });
};

// GET /api/seats/:trainNumber/:date/:coach
router.get('/:trainNumber/:date/:coach', requireAuth, async (req, res) => {
  try {
    const trainNumber = String(req.params.trainNumber).trim();
    const journeyDate = String(req.params.date).trim();
    const coach = String(req.params.coach).trim().toUpperCase();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(journeyDate)) {
      return res.status(400).json({ message: 'Invalid journey date. Expected YYYY-MM-DD.' });
    }

    const train = getTrainFast(trainNumber);
    if (!train) {
      return res.status(404).json({ message: 'Train not found.' });
    }

    const classInfo = await ensureCoachSeats(train, journeyDate, coach);
    if (!classInfo) {
      return res.status(404).json({ message: `Coach ${coach} not found on train ${trainNumber}.` });
    }

    // Automatically clear any locks whose 10-minute window has ended
    const expired = await releaseExpiredLocks({ trainNumber, journeyDate, coach });
    if (expired.length > 0) {
      emitRoomUpdate(req, trainNumber, journeyDate, coach, {
        reason: 'expired',
        seatNumbers: expired.map((s) => s.seatNumber),
      });
    }

    const seats = await SeatInventory.find({ trainNumber, journeyDate, coach })
      .sort({ seatNumber: 1 })
      .lean();

    const serialized = seats.map((s) => serializeSeat(s, req.user._id));
    const summary = serialized.reduce(
      (acc, s) => {
        acc[s.status] = (acc[s.status] || 0) + 1;
        if (s.lockedByMe) acc.lockedByMe += 1;
        return acc;
      },
      { available: 0, locked: 0, booked: 0, lockedByMe: 0, total: serialized.length }
    );

    const fromCode = String(req.query.from || '').trim().toUpperCase();
    const toCode = String(req.query.to || '').trim().toUpperCase();
    const segmentFare = calcSegmentFare(train, classInfo.fare, fromCode, toCode);

    res.json({
      trainNumber,
      trainName: train.name,
      journeyDate,
      coach,
      classCode: classInfo.code,
      classLabel: classInfo.label,
      fare: segmentFare,
      fullFare: classInfo.fare,
      lockDurationMinutes: Number(process.env.SEAT_LOCK_MINUTES) || 10,
      demoShortLockEnabled: process.env.NODE_ENV !== 'production',
      serverNow: new Date().toISOString(),
      summary,
      seats: serialized,
    });
  } catch (err) {
    console.error('[GET SEATS]', err);
    res.status(500).json({ message: 'Failed to load coach seats.' });
  }
});

// POST /api/seats/lock — Atomically lock 1..4 seats for 10 minutes (or 1 min in dev demo mode)
router.post('/lock', requireAuth, async (req, res) => {
  try {
    const trainNumber = String(req.body.trainNumber || '').trim();
    const journeyDate = String(req.body.journeyDate || '').trim();
    const coach = String(req.body.coach || '').trim().toUpperCase();
    const rawSeats = Array.isArray(req.body.seatNumbers) ? req.body.seatNumbers : [];
    const seatNumbers = [...new Set(rawSeats.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    const demoShortLock = Boolean(req.body.demoShortLock) && process.env.NODE_ENV !== 'production';

    if (!trainNumber || !journeyDate || !coach || seatNumbers.length === 0) {
      return res.status(400).json({ message: 'Train, date, coach, and at least one seat are required.' });
    }
    if (seatNumbers.length > 4) {
      return res.status(400).json({ message: 'You can lock at most 4 seats per booking.' });
    }

    const train = getTrainFast(trainNumber);
    if (!train) return res.status(404).json({ message: 'Train not found.' });

    const classInfo = await ensureCoachSeats(train, journeyDate, coach);
    if (!classInfo) return res.status(404).json({ message: `Coach ${coach} not found.` });

    const now = new Date();
    const lockDurationMs = demoShortLock ? 60 * 1000 : getLockDurationMs();
    const lockExpiresAt = new Date(now.getTime() + lockDurationMs);

    // Clear expired locks for these exact seats first
    await releaseExpiredLocks({ trainNumber, journeyDate, coach, seatNumber: { $in: seatNumbers } });

    const lockedSeats = [];
    let failedSeat = null;

    for (const seatNumber of seatNumbers) {
      // Atomic conditional update: succeeds ONLY if available, expired, or already locked by THIS user
      const updated = await SeatInventory.findOneAndUpdate(
        {
          trainNumber,
          journeyDate,
          coach,
          seatNumber,
          $or: [
            { status: 'available' },
            { status: 'locked', lockExpiresAt: { $lte: now } },
            { status: 'locked', lockedBy: req.user._id },
          ],
        },
        {
          $set: {
            status: 'locked',
            lockedBy: req.user._id,
            lockedByName: req.user.name,
            lockedAt: now,
            lockExpiresAt,
          },
        },
        { new: true }
      ).lean();

      if (!updated) {
        failedSeat = seatNumber;
        break;
      }
      lockedSeats.push(updated);
    }

    // Roll back seats acquired in this batch if any requested seat was taken by another user
    if (failedSeat !== null) {
      const rollbackIds = lockedSeats.map((s) => s._id);
      if (rollbackIds.length > 0) {
        await SeatInventory.updateMany(
          { _id: { $in: rollbackIds }, lockedBy: req.user._id, status: 'locked' },
          {
            $set: {
              status: 'available',
              lockedBy: null,
              lockedByName: null,
              lockedAt: null,
              lockExpiresAt: null,
            },
          }
        );
      }

      const conflicting = await SeatInventory.findOne({
        trainNumber,
        journeyDate,
        coach,
        seatNumber: failedSeat,
      }).lean();

      if (!conflicting) {
        return res.status(404).json({ message: `Seat ${coach}-${failedSeat} does not exist.` });
      }

      if (conflicting.status === 'booked') {
        return res.status(409).json({
          code: 'SEAT_BOOKED',
          seatNumber: failedSeat,
          seatLabel: conflicting.seatLabel,
          message: `Seat ${conflicting.seatLabel} is already booked. Please choose another seat.`,
        });
      }

      const msLeft = conflicting.lockExpiresAt
        ? Math.max(0, new Date(conflicting.lockExpiresAt).getTime() - Date.now())
        : lockDurationMs;

      return res.status(409).json({
        code: 'SEAT_LOCKED',
        seatNumber: failedSeat,
        seatLabel: conflicting.seatLabel,
        lockExpiresAt: conflicting.lockExpiresAt,
        retryAfterSeconds: Math.ceil(msLeft / 1000),
        message: `Seat ${conflicting.seatLabel} is already occupied by another passenger. Please try again in ${formatRetryMessage(msLeft)}.`,
      });
    }

    emitRoomUpdate(req, trainNumber, journeyDate, coach, {
      reason: 'locked',
      seatNumbers,
      seatLabels: lockedSeats.map((s) => s.seatLabel),
      actorId: String(req.user._id),
      lockExpiresAt,
    });

    return res.json({
      message: `Seat(s) locked for ${Math.round(lockDurationMs / 60000)} minute(s). Please complete passenger details & OTP verification.`,
      lockExpiresAt,
      lockDurationMinutes: Math.round(lockDurationMs / 60000),
      demoShortLock,
      seats: lockedSeats.map((s) => serializeSeat(s, req.user._id)),
    });
  } catch (err) {
    console.error('[LOCK SEATS]', err);
    return res.status(500).json({ message: 'Failed to lock seat(s). Please try again.' });
  }
});

// Shared helper to release locked seats for a user and broadcast via Socket.IO
export const releaseUserLockedSeats = async (io, userId, { trainNumber, journeyDate, coach, seatNumbers } = {}) => {
  const filter = {
    status: 'locked',
    lockedBy: userId,
  };
  if (trainNumber) filter.trainNumber = String(trainNumber).trim();
  if (journeyDate) filter.journeyDate = String(journeyDate).trim();
  if (coach) filter.coach = String(coach).trim().toUpperCase();
  if (Array.isArray(seatNumbers) && seatNumbers.length > 0) {
    const cleaned = seatNumbers.map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (cleaned.length > 0) filter.seatNumber = { $in: cleaned };
  }

  const matching = await SeatInventory.find(filter)
    .select('trainNumber journeyDate coach seatNumber seatLabel')
    .lean();

  if (matching.length === 0) return 0;

  await SeatInventory.updateMany(
    { _id: { $in: matching.map((m) => m._id) } },
    {
      $set: {
        status: 'available',
        lockedBy: null,
        lockedByName: null,
        lockedAt: null,
        lockExpiresAt: null,
      },
    }
  );

  // Also expire any pending_otp booking belonging to these released seats
  const byRoom = new Map();
  for (const s of matching) {
    const key = `${s.trainNumber}:${s.journeyDate}:${s.coach}`;
    if (!byRoom.has(key)) byRoom.set(key, { ...s, seats: [], seatLabels: [] });
    byRoom.get(key).seats.push(s.seatNumber);
    byRoom.get(key).seatLabels.push(s.seatLabel);
  }
  for (const group of byRoom.values()) {
    await Booking.updateMany(
      {
        user: userId,
        trainNumber: group.trainNumber,
        journeyDate: group.journeyDate,
        coach: group.coach,
        status: 'pending_otp',
      },
      { $set: { status: 'expired' } }
    );
    if (io) {
      io.to(`${group.trainNumber}:${group.journeyDate}:${group.coach}`).emit('seats:updated', {
        trainNumber: group.trainNumber,
        journeyDate: group.journeyDate,
        coach: group.coach,
        reason: 'released',
        seatNumbers: group.seats,
        seatLabels: group.seatLabels,
        actorId: String(userId),
      });
    }
  }

  return matching.length;
};

// POST /api/seats/release — Manually release user's own locked seats (or on Back/navigate away)
router.post('/release', requireAuth, async (req, res) => {
  try {
    const releasedCount = await releaseUserLockedSeats(req.app.get('io'), req.user._id, req.body || {});
    if (releasedCount === 0) {
      return res.json({ message: 'No active seat locks found to release.', releasedCount: 0 });
    }
    return res.json({
      message: `Released ${releasedCount} locked seat(s). They are now immediately available to other passengers.`,
      releasedCount,
    });
  } catch (err) {
    console.error('[RELEASE SEATS]', err);
    return res.status(500).json({ message: 'Failed to release seat(s).' });
  }
});

// POST /api/seats/release-beacon — Instant release when user closes/exits/refreshes browser tab
// Uses token inside JSON body because navigator.sendBeacon cannot attach Authorization headers.
router.post('/release-beacon', async (req, res) => {
  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ message: 'Invalid payload.' });
      }
    }

    const token = String(body?.token || '').trim();
    if (!token) return res.status(401).json({ message: 'Token required.' });

    const secret = process.env.JWT_SECRET || 'ritc_dev_jwt_secret_key';
    let payload;
    try {
      payload = jwt.verify(token, secret);
    } catch {
      return res.status(401).json({ message: 'Invalid token.' });
    }

    const releasedCount = await releaseUserLockedSeats(req.app.get('io'), payload.sub, {
      trainNumber: body.trainNumber,
      journeyDate: body.journeyDate,
      coach: body.coach,
      seatNumbers: body.seatNumbers,
    });

    return res.json({ releasedCount });
  } catch (err) {
    console.error('[RELEASE BEACON]', err);
    return res.status(500).json({ message: 'Failed to release seat(s).' });
  }
});

// GET /api/seats/my-locks — Current user's active locked seats
router.get('/my-locks', requireAuth, async (req, res) => {
  try {
    await releaseExpiredLocks();
    const now = new Date();
    const locks = await SeatInventory.find({
      status: 'locked',
      lockedBy: req.user._id,
      lockExpiresAt: { $gt: now },
    })
      .sort({ lockExpiresAt: 1 })
      .lean();

    // Group locks by train + journeyDate + coach
    const groups = new Map();
    for (const s of locks) {
      const key = `${s.trainNumber}|${s.journeyDate}|${s.coach}`;
      if (!groups.has(key)) {
        groups.set(key, {
          trainNumber: s.trainNumber,
          journeyDate: s.journeyDate,
          coach: s.coach,
          classCode: s.classCode,
          lockExpiresAt: s.lockExpiresAt,
          seats: [],
        });
      }
      groups.get(key).seats.push(serializeSeat(s, req.user._id));
    }

    res.json({ locks: Array.from(groups.values()) });
  } catch (err) {
    console.error('[MY LOCKS]', err);
    res.status(500).json({ message: 'Failed to fetch active seat locks.' });
  }
});

export default router;
