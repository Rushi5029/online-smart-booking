import express from 'express';
import Train from '../models/Train.js';
import SeatInventory from '../models/SeatInventory.js';
import Booking from '../models/Booking.js';
import User from '../models/User.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { releaseExpiredLocks } from '../utils/seatLock.js';
import {
  getAllTrainsFast,
  getCatalogCount,
  getTrainFast,
  syncCatalogOverrides,
  removeTrainFromCatalog,
} from '../utils/trainCatalog.js';

const router = express.Router();

// Protect every admin route
router.use(requireAuth, requireAdmin);

const emitRoomUpdate = (io, trainNumber, journeyDate, coach, payload) => {
  if (!io) return;
  io.to(`${trainNumber}:${journeyDate}:${coach}`).emit('seats:updated', {
    trainNumber,
    journeyDate,
    coach,
    ...payload,
  });
};

// GET /api/admin/overview — Dashboard KPIs, active locks, recent bookings & searchable train slice
router.get('/overview', async (req, res) => {
  try {
    await releaseExpiredLocks();
    const now = new Date();
    const trainQ = String(req.query.trainQ || '').trim().toLowerCase();

    const [bookings, activeLocks, userCount] = await Promise.all([
      Booking.find().sort({ createdAt: -1 }).lean(),
      SeatInventory.find({ status: 'locked', lockExpiresAt: { $gt: now } })
        .sort({ lockExpiresAt: 1 })
        .lean(),
      User.countDocuments(),
    ]);

    const catalogTrains = getAllTrainsFast();
    const filteredTrains = trainQ
      ? catalogTrains.filter((t) =>
          `${t.trainNumber} ${t.name} ${t.source?.code} ${t.destination?.code}`.toLowerCase().includes(trainQ)
        )
      : catalogTrains;

    const confirmedBookings = bookings.filter((b) => b.status === 'confirmed');
    const cancelledBookings = bookings.filter((b) => b.status === 'cancelled');
    const totalRevenue = confirmedBookings.reduce((sum, b) => sum + Number(b.totalFare || 0), 0);

    res.json({
      stats: {
        totalRevenue,
        confirmedCount: confirmedBookings.length,
        cancelledCount: cancelledBookings.length,
        activeLockCount: activeLocks.length,
        trainCount: getCatalogCount(),
        userCount,
      },
      activeLocks: activeLocks.map((s) => ({
        _id: s._id,
        trainNumber: s.trainNumber,
        journeyDate: s.journeyDate,
        coach: s.coach,
        classCode: s.classCode,
        seatNumber: s.seatNumber,
        seatLabel: s.seatLabel,
        lockedByName: s.lockedByName || 'Passenger',
        lockedAt: s.lockedAt,
        lockExpiresAt: s.lockExpiresAt,
        remainingSeconds: Math.max(0, Math.ceil((new Date(s.lockExpiresAt).getTime() - now.getTime()) / 1000)),
      })),
      recentBookings: bookings.slice(0, 25).map((b) => ({
        _id: b._id,
        pnr: b.pnr,
        trainNumber: b.trainNumber,
        trainName: b.trainName,
        journeyDate: b.journeyDate,
        route: `${b.fromStation?.code} → ${b.toStation?.code}`,
        coach: b.coach,
        seats: b.passengers?.map((p) => p.seatLabel).join(', ') || '',
        userEmail: b.userEmail,
        totalFare: b.totalFare,
        status: b.status,
        paymentMethod: b.paymentMethod,
        createdAt: b.createdAt,
      })),
      trains: filteredTrains.slice(0, 60).map((t) => ({
        trainNumber: t.trainNumber,
        name: t.name,
        type: t.type,
        source: t.source,
        destination: t.destination,
        departureTime: t.departureTime,
        arrivalTime: t.arrivalTime,
        delayMinutes: t.delayMinutes || 0,
        platformOverride: t.platformOverride || null,
        liveStatus: t.liveStatus || 'On Time',
      })),
      totalTrainsMatched: filteredTrains.length,
    });
  } catch (err) {
    console.error('[ADMIN OVERVIEW]', err);
    res.status(500).json({ message: 'Failed to load admin overview.' });
  }
});

// POST /api/admin/locks/force-release — Force-release a stuck locked seat (or all locks)
router.post('/locks/force-release', async (req, res) => {
  try {
    const { trainNumber, journeyDate, coach, seatNumber, releaseAll } = req.body || {};
    const filter = { status: 'locked' };
    if (!releaseAll) {
      if (!trainNumber || !journeyDate || !coach || !seatNumber) {
        return res.status(400).json({ message: 'Seat details or releaseAll=true required.' });
      }
      filter.trainNumber = String(trainNumber).trim();
      filter.journeyDate = String(journeyDate).trim();
      filter.coach = String(coach).trim().toUpperCase();
      filter.seatNumber = Number(seatNumber);
    }

    const targets = await SeatInventory.find(filter)
      .select('trainNumber journeyDate coach seatNumber seatLabel lockedBy')
      .lean();

    if (targets.length === 0) {
      return res.json({ message: 'No active locked seats matched.', releasedCount: 0 });
    }

    await SeatInventory.updateMany(
      { _id: { $in: targets.map((t) => t._id) } },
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

    const io = req.app.get('io');
    const byRoom = new Map();
    for (const s of targets) {
      const key = `${s.trainNumber}:${s.journeyDate}:${s.coach}`;
      if (!byRoom.has(key)) byRoom.set(key, { ...s, seatNumbers: [], seatLabels: [] });
      byRoom.get(key).seatNumbers.push(s.seatNumber);
      byRoom.get(key).seatLabels.push(s.seatLabel);

      if (s.lockedBy) {
        await Booking.updateMany(
          {
            user: s.lockedBy,
            trainNumber: s.trainNumber,
            journeyDate: s.journeyDate,
            coach: s.coach,
            status: 'pending_otp',
          },
          { $set: { status: 'expired' } }
        );
      }
    }

    for (const grp of byRoom.values()) {
      emitRoomUpdate(io, grp.trainNumber, grp.journeyDate, grp.coach, {
        reason: 'released',
        seatNumbers: grp.seatNumbers,
        seatLabels: grp.seatLabels,
        adminForced: true,
      });
    }

    res.json({
      message: `Force-released ${targets.length} locked seat(s).`,
      releasedCount: targets.length,
    });
  } catch (err) {
    console.error('[ADMIN FORCE RELEASE]', err);
    res.status(500).json({ message: 'Failed to force-release seat lock.' });
  }
});

// POST /api/admin/trains — Add a new train route quickly
router.post('/trains', async (req, res) => {
  try {
    const {
      trainNumber,
      name,
      type = 'Superfast',
      sourceCode,
      sourceName,
      sourceCity,
      destCode,
      destName,
      destCity,
      departureTime,
      arrivalTime,
      arrivalDayOffset = 0,
      duration,
      distanceKm,
      fare = 1200,
      classCode = '3A',
      coachCode = 'B1',
    } = req.body || {};

    if (!trainNumber || !name || !sourceCode || !destCode || !departureTime || !arrivalTime) {
      return res.status(400).json({ message: 'Train number, name, source, destination, and timings are required.' });
    }

    const num = String(trainNumber).trim();
    const sCode = String(sourceCode).trim().toUpperCase();
    const dCode = String(destCode).trim().toUpperCase();
    const cCode = String(classCode).trim().toUpperCase();
    const dist = Number(distanceKm) || 500;

    const classLabels = {
      '1A': 'AC First Class',
      '2A': 'AC 2 Tier',
      '3A': 'AC 3 Tier',
      SL: 'Sleeper',
      CC: 'AC Chair Car',
      EC: 'Exec. Chair Car',
    };

    const existing = await Train.findOne({ trainNumber: num }).lean();
    if (existing) {
      return res.status(409).json({ message: `Train #${num} already exists.` });
    }

    const train = await Train.create({
      trainNumber: num,
      name: String(name).trim(),
      type,
      source: {
        code: sCode,
        name: sourceName || sCode,
        city: sourceCity || sourceName || sCode,
      },
      destination: {
        code: dCode,
        name: destName || dCode,
        city: destCity || destName || dCode,
      },
      departureTime,
      arrivalTime,
      arrivalDayOffset: Number(arrivalDayOffset) || 0,
      duration: duration || '8h 00m',
      distanceKm: dist,
      runningDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      pantryAvailable: true,
      stops: [
        {
          code: sCode,
          name: sourceName || sCode,
          city: sourceCity || sourceName || sCode,
          arrival: 'START',
          departure: departureTime,
          day: 1,
          platform: 1,
          distanceKm: 0,
        },
        {
          code: dCode,
          name: destName || dCode,
          city: destCity || destName || dCode,
          arrival: arrivalTime,
          departure: 'END',
          day: (Number(arrivalDayOffset) || 0) + 1,
          platform: 2,
          distanceKm: dist,
        },
      ],
      classes: [
        {
          code: cCode,
          label: classLabels[cCode] || cCode,
          fare: Number(fare) || 1200,
          coaches: [String(coachCode).trim().toUpperCase() || 'B1'],
          seatsPerCoach: 24,
        },
      ],
    });

    await syncCatalogOverrides();
    res.status(201).json({ message: `Train #${num} added successfully!`, train });
  } catch (err) {
    console.error('[ADMIN ADD TRAIN]', err);
    res.status(500).json({ message: 'Failed to add train.' });
  }
});

// PATCH /api/admin/trains/:trainNumber/status — Broadcast live delay, platform change, or note
router.patch('/trains/:trainNumber/status', async (req, res) => {
  try {
    const trainNumber = String(req.params.trainNumber).trim();
    const {
      delayMinutes = 0,
      platformOverride = null,
      liveStatus = 'On Time',
      statusNote = '',
    } = req.body || {};

    const delayNum = Math.max(0, Number(delayMinutes) || 0);
    const platNum = platformOverride === '' || platformOverride === null || platformOverride === undefined
      ? null
      : Math.max(1, Number(platformOverride) || 1);

    let computedStatus = liveStatus;
    if (liveStatus !== 'Cancelled') {
      if (delayNum > 0) computedStatus = 'Delayed';
      else if (platNum !== null) computedStatus = 'Platform Changed';
      else computedStatus = 'On Time';
    }

    const baseTrain = getTrainFast(trainNumber);
    if (!baseTrain) return res.status(404).json({ message: `Train #${trainNumber} not found.` });

    const updated = await Train.findOneAndUpdate(
      { trainNumber },
      {
        $set: {
          ...baseTrain,
          delayMinutes: delayNum,
          platformOverride: platNum,
          liveStatus: computedStatus,
          statusNote: String(statusNote || '').trim().slice(0, 120),
        },
      },
      { new: true, upsert: true }
    ).lean();

    await syncCatalogOverrides();

    const io = req.app.get('io');
    if (io) {
      io.emit('train:status-updated', {
        trainNumber: updated.trainNumber,
        name: updated.name,
        delayMinutes: updated.delayMinutes,
        platformOverride: updated.platformOverride,
        liveStatus: updated.liveStatus,
        statusNote: updated.statusNote,
      });
    }

    res.json({
      message: `Live status broadcasted for #${updated.trainNumber} (${updated.liveStatus}${delayNum ? ` +${delayNum}m` : ''}${platNum ? `, PF ${platNum}` : ''}).`,
      train: updated,
    });
  } catch (err) {
    console.error('[ADMIN TRAIN STATUS]', err);
    res.status(500).json({ message: 'Failed to update train live status.' });
  }
});

// POST /api/admin/trains/import — Bulk import / upsert trains from a JSON array
router.post('/trains/import', async (req, res) => {
  try {
    const incoming = Array.isArray(req.body?.trains) ? req.body.trains : Array.isArray(req.body) ? req.body : [];
    if (incoming.length === 0) {
      return res.status(400).json({ message: 'Provide a JSON array of train objects under "trains".' });
    }
    if (incoming.length > 500) {
      return res.status(400).json({ message: 'Maximum 500 trains per import batch.' });
    }

    let inserted = 0;
    let updated = 0;
    let skipped = 0;

    for (const raw of incoming) {
      if (!raw || !raw.trainNumber || !raw.name || !Array.isArray(raw.stops) || raw.stops.length < 2 || !Array.isArray(raw.classes) || raw.classes.length === 0) {
        skipped += 1;
        continue;
      }

      const first = raw.stops[0];
      const last = raw.stops[raw.stops.length - 1];
      const doc = {
        trainNumber: String(raw.trainNumber).trim(),
        name: String(raw.name).trim(),
        type: raw.type || 'Superfast',
        source: raw.source || { code: first.code, name: first.name, city: first.city || first.name },
        destination: raw.destination || { code: last.code, name: last.name, city: last.city || last.name },
        departureTime: raw.departureTime || first.departure || '06:00',
        arrivalTime: raw.arrivalTime || last.arrival || '18:00',
        arrivalDayOffset: Number(raw.arrivalDayOffset) || 0,
        duration: raw.duration || '12h 00m',
        distanceKm: Number(raw.distanceKm) || Number(last.distanceKm) || 500,
        runningDays: Array.isArray(raw.runningDays) && raw.runningDays.length ? raw.runningDays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        pantryAvailable: raw.pantryAvailable !== false,
        stops: raw.stops,
        classes: raw.classes,
      };

      const existing = await Train.findOneAndUpdate(
        { trainNumber: doc.trainNumber },
        { $set: doc },
        { upsert: true, new: false }
      );
      if (existing) updated += 1;
      else inserted += 1;
    }

    await syncCatalogOverrides();
    res.json({
      message: `Bulk import complete: ${inserted} added, ${updated} updated${skipped ? `, ${skipped} skipped` : ''}.`,
      inserted,
      updated,
      skipped,
    });
  } catch (err) {
    console.error('[ADMIN BULK IMPORT]', err);
    res.status(500).json({ message: 'Failed to import trains JSON.' });
  }
});

// DELETE /api/admin/trains/:trainNumber
router.delete('/trains/:trainNumber', async (req, res) => {
  try {
    const trainNumber = String(req.params.trainNumber).trim();
    const existing = getTrainFast(trainNumber);
    if (!existing) return res.status(404).json({ message: 'Train not found.' });

    if (typeof Train.deleteOne === 'function') {
      await Train.deleteOne({ trainNumber });
    }
    removeTrainFromCatalog(trainNumber);
    res.json({ message: `Train #${trainNumber} deleted.` });
  } catch (err) {
    console.error('[ADMIN DELETE TRAIN]', err);
    res.status(500).json({ message: 'Failed to delete train.' });
  }
});

export default router;
