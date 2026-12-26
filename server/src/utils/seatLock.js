import crypto from 'crypto';
import SeatInventory from '../models/SeatInventory.js';

export const getLockDurationMs = () => {
  const mins = Number(process.env.SEAT_LOCK_MINUTES) || 10;
  return mins * 60 * 1000;
};

// Map seat number to realistic Indian Railways berth / chair type
export const getBerthType = (classCode, seatNumber) => {
  if (classCode === 'CC' || classCode === 'EC') {
    const mod = ((seatNumber - 1) % 6) + 1;
    if (mod === 1 || mod === 6) return 'WS'; // Window
    if (mod === 2 || mod === 5) return 'MS'; // Middle
    return 'AS'; // Aisle
  }
  if (classCode === '1A') {
    return seatNumber % 2 === 1 ? 'LB' : 'UB';
  }
  if (classCode === '2A') {
    const mod = ((seatNumber - 1) % 6) + 1;
    if (mod === 1 || mod === 3) return 'LB';
    if (mod === 2 || mod === 4) return 'UB';
    if (mod === 5) return 'SL';
    return 'SU';
  }
  // 3A / SL standard 8-berth bay
  const mod = ((seatNumber - 1) % 8) + 1;
  if (mod === 1 || mod === 4) return 'LB';
  if (mod === 2 || mod === 5) return 'MB';
  if (mod === 3 || mod === 6) return 'UB';
  if (mod === 7) return 'SL';
  return 'SU';
};

export const generatePNR = () => {
  const digits = crypto.randomInt(1000000000, 9999999999);
  return String(digits);
};

export const generateOtp = () => {
  return String(crypto.randomInt(100000, 999999));
};

export const hashOtp = (otp) => {
  const secret = process.env.JWT_SECRET || 'ritc_otp_salt';
  return crypto.createHmac('sha256', secret).update(String(otp)).digest('hex');
};

export const verifyOtpHash = (otp, storedHash) => {
  if (!otp || !storedHash) return false;
  const candidate = hashOtp(otp);
  const a = Buffer.from(candidate, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

// Ensures all seats for a given train/date/coach exist in MongoDB (idempotent)
export const ensureCoachSeats = async (train, journeyDate, coachCode) => {
  let matchedClass = null;
  for (const cls of train.classes) {
    if (cls.coaches.includes(coachCode)) {
      matchedClass = cls;
      break;
    }
  }
  if (!matchedClass) return null;

  const existingCount = await SeatInventory.countDocuments({
    trainNumber: train.trainNumber,
    journeyDate,
    coach: coachCode,
  });

  if (existingCount >= matchedClass.seatsPerCoach) {
    return matchedClass;
  }

  const ops = [];
  for (let i = 1; i <= matchedClass.seatsPerCoach; i += 1) {
    ops.push({
      updateOne: {
        filter: {
          trainNumber: train.trainNumber,
          journeyDate,
          coach: coachCode,
          seatNumber: i,
        },
        update: {
          $setOnInsert: {
            trainNumber: train.trainNumber,
            journeyDate,
            coach: coachCode,
            classCode: matchedClass.code,
            seatNumber: i,
            seatLabel: `${coachCode}-${i}`,
            berthType: getBerthType(matchedClass.code, i),
            status: 'available',
          },
        },
        upsert: true,
      },
    });
  }

  if (ops.length > 0) {
    await SeatInventory.bulkWrite(ops, { ordered: false }).catch(() => {
      // Ignore concurrent duplicate-key upsert races
    });
  }

  return matchedClass;
};

// Releases any locks whose 10-minute timer has passed and returns affected rooms
export const releaseExpiredLocks = async (filter = {}) => {
  const now = new Date();
  const expiredQuery = {
    ...filter,
    status: 'locked',
    lockExpiresAt: { $ne: null, $lte: now },
  };

  const expiredSeats = await SeatInventory.find(expiredQuery)
    .select('trainNumber journeyDate coach seatNumber seatLabel')
    .lean();

  if (expiredSeats.length === 0) return [];

  const ids = expiredSeats.map((s) => s._id);
  await SeatInventory.updateMany(
    { _id: { $in: ids }, status: 'locked', lockExpiresAt: { $lte: now } },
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

  return expiredSeats;
};

export const formatRetryMessage = (msRemaining) => {
  const totalSec = Math.max(1, Math.ceil(msRemaining / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
};

export const serializeSeat = (seat, currentUserId) => {
  const now = Date.now();
  const isExpired =
    seat.status === 'locked' &&
    seat.lockExpiresAt &&
    new Date(seat.lockExpiresAt).getTime() <= now;

  const effectiveStatus = isExpired ? 'available' : seat.status;
  const lockedByMe =
    effectiveStatus === 'locked' &&
    currentUserId &&
    seat.lockedBy &&
    String(seat.lockedBy) === String(currentUserId);
  const bookedByMe =
    effectiveStatus === 'booked' &&
    currentUserId &&
    seat.bookedBy &&
    String(seat.bookedBy) === String(currentUserId);

  return {
    seatNumber: seat.seatNumber,
    seatLabel: seat.seatLabel,
    berthType: seat.berthType,
    coach: seat.coach,
    classCode: seat.classCode,
    status: effectiveStatus, // available | locked | booked
    lockedByMe: Boolean(lockedByMe),
    bookedByMe: Boolean(bookedByMe),
    lockExpiresAt: effectiveStatus === 'locked' ? seat.lockExpiresAt : null,
    remainingSeconds:
      effectiveStatus === 'locked' && seat.lockExpiresAt
        ? Math.max(0, Math.ceil((new Date(seat.lockExpiresAt).getTime() - now) / 1000))
        : 0,
  };
};
