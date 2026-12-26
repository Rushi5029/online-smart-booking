import express from 'express';
import SeatInventory from '../models/SeatInventory.js';
import { releaseExpiredLocks } from '../utils/seatLock.js';
import {
  getAllStations,
  getAllTrainsFast,
  getTrainFast,
  getTrainsAtStation,
} from '../utils/trainCatalog.js';

const router = express.Router();

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const parseTimeToMinutes = (hhmm) => {
  if (!hhmm || hhmm === 'START' || hhmm === 'END') return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
};

const formatMinutesToHhmm = (totalMinutes) => {
  const m = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

const parseDurationMins = (dur = '') => {
  const h = dur.match(/(\d+)\s*h/i);
  const m = dur.match(/(\d+)\s*m/i);
  return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0);
};

// Computes exact travel hours & minutes between two stops (supports overnight day offsets)
const computeSegmentMeta = (train, fromCode, toCode) => {
  const stops = train.stops || [];
  let fIdx = fromCode ? stops.findIndex((s) => s.code === fromCode) : 0;
  let tIdx = toCode ? stops.findIndex((s) => s.code === toCode) : stops.length - 1;
  if (fIdx === -1) fIdx = 0;
  if (tIdx === -1) tIdx = stops.length - 1;
  if (fIdx >= tIdx) {
    fIdx = 0;
    tIdx = stops.length - 1;
  }

  const fromStop = stops[fIdx];
  const toStop = stops[tIdx];
  const isFullRoute = fIdx === 0 && tIdx === stops.length - 1;

  const depTime = fromStop.departure && fromStop.departure !== 'END' ? fromStop.departure : train.departureTime;
  const arrTime = toStop.arrival && toStop.arrival !== 'START' ? toStop.arrival : train.arrivalTime;
  const depMins = parseTimeToMinutes(depTime);
  const arrMins = parseTimeToMinutes(arrTime);

  let dayDiff = Math.max(0, (Number(toStop.day) || 1) - (Number(fromStop.day) || 1));
  let durationMins = parseDurationMins(train.duration);
  let segmentDuration = train.duration;

  if (!isFullRoute && depMins !== null && arrMins !== null) {
    let diff = dayDiff * 24 * 60 + arrMins - depMins;
    if (diff <= 0) {
      diff += 24 * 60;
      dayDiff += 1;
    }
    durationMins = diff;
    const h = Math.floor(diff / 60);
    const m = diff % 60;
    segmentDuration = `${h}h ${String(m).padStart(2, '0')}m`;
  } else if (isFullRoute) {
    dayDiff = Number(train.arrivalDayOffset) || dayDiff;
  }

  const distanceSegment = Math.max(20, (Number(toStop.distanceKm) || 0) - (Number(fromStop.distanceKm) || 0));

  return {
    fIdx,
    tIdx,
    fromStop,
    toStop,
    depTime,
    arrTime,
    isFullRoute,
    segmentDayOffset: dayDiff,
    segmentDuration,
    segmentDurationMins: durationMins,
    segmentDistanceKm: isFullRoute ? train.distanceKm : distanceSegment,
    boardingPlatform: Number(train.platformOverride) || fromStop.platform || 1,
    arrivalPlatform: toStop.platform || 1,
  };
};

// Batch live availability lookup ONLY for the current page of trains
const attachAvailabilityBatch = async (trainList, journeyDate) => {
  if (!journeyDate || trainList.length === 0) return trainList;
  const now = new Date();
  const nums = trainList.map((t) => t.trainNumber);

  const occupiedDocs = await SeatInventory.find({
    trainNumber: { $in: nums },
    journeyDate,
    $or: [
      { status: 'booked' },
      { status: 'locked', lockExpiresAt: { $gt: now } },
    ],
  })
    .select('trainNumber classCode status')
    .lean();

  const statsMap = new Map();
  for (const doc of occupiedDocs) {
    const key = `${doc.trainNumber}|${doc.classCode}`;
    if (!statsMap.has(key)) statsMap.set(key, { booked: 0, locked: 0 });
    const entry = statsMap.get(key);
    if (doc.status === 'booked') entry.booked += 1;
    else if (doc.status === 'locked') entry.locked += 1;
  }

  return trainList.map((trainObj) => ({
    ...trainObj,
    classes: trainObj.classes.map((cls) => {
      const totalSeats = cls.coaches.length * cls.seatsPerCoach;
      const stats = statsMap.get(`${trainObj.trainNumber}|${cls.code}`) || { booked: 0, locked: 0 };
      return {
        ...cls,
        totalSeats,
        bookedSeats: stats.booked,
        lockedSeats: stats.locked,
        availableSeats: Math.max(0, totalSeats - stats.booked - stats.locked),
      };
    }),
  }));
};

// GET /api/trains/stations — All 3,000+ / 5,000+ unique Indian railway stations (instant from memory)
router.get('/stations', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const all = getAllStations();
  if (!q) {
    return res.json({ count: all.length, stations: all });
  }
  const matches = all
    .filter((s) => `${s.code} ${s.name} ${s.city}`.toLowerCase().includes(q))
    .slice(0, 40);
  return res.json({ count: matches.length, stations: matches });
});

// GET /api/trains/upcoming?station=NDLS&limit=10 — O(1) indexed live departure board + Top 3 alerts
router.get('/upcoming', (req, res) => {
  try {
    const stationCode = String(req.query.station || 'NDLS').trim().toUpperCase();
    const limit = Math.min(Number(req.query.limit) || 10, 20);

    const entries = getTrainsAtStation(stationCode);

    const now = new Date();
    const istOffsetMin = 330;
    const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
    const nowIstMin = (utcMinutes + istOffsetMin) % (24 * 60);

    const departures = [];
    for (const { train, stopIdx } of entries) {
      const stop = train.stops[stopIdx];
      if (!stop || stop.departure === 'END' || stopIdx === train.stops.length - 1) continue;

      const scheduledDepMin = parseTimeToMinutes(stop.departure);
      if (scheduledDepMin === null) continue;

      const delayMinutes = Number(train.delayMinutes) || 0;
      const expectedDepMin = scheduledDepMin + delayMinutes;
      const effectivePlatform = Number(train.platformOverride) || stop.platform || 1;

      let minsUntil = expectedDepMin - nowIstMin;
      let departsTomorrow = false;
      if (minsUntil < 0) {
        minsUntil += 24 * 60;
        departsTomorrow = true;
      }

      let status = minsUntil <= 60 ? 'Arriving Soon' : minsUntil <= 180 ? 'On Time' : 'Scheduled';
      if (train.liveStatus === 'Cancelled') status = 'Cancelled';
      else if (delayMinutes > 0 || train.liveStatus === 'Delayed') status = `Delayed +${delayMinutes}m`;
      else if (train.liveStatus === 'Platform Changed') status = 'Platform Changed';

      departures.push({
        trainNumber: train.trainNumber,
        name: train.name,
        type: train.type,
        fromStation: { code: stop.code, name: stop.name, city: stop.city },
        destination: train.destination,
        scheduledDeparture: stop.departure,
        departureTime: formatMinutesToHhmm(expectedDepMin),
        arrivalTime: stop.arrival,
        platform: effectivePlatform,
        platformChanged: Boolean(train.platformOverride && train.platformOverride !== stop.platform),
        delayMinutes,
        liveStatus: train.liveStatus || 'On Time',
        statusNote: train.statusNote || '',
        minsUntil,
        departsTomorrow,
        status,
        startingFare: Math.min(...train.classes.map((c) => c.fare)),
      });
    }

    departures.sort((a, b) => a.minsUntil - b.minsUntil);
    res.json({
      station: stationCode,
      serverTimeIst: formatMinutesToHhmm(nowIstMin),
      totalDepartures: departures.length,
      nextAlerts: departures.filter((d) => d.status !== 'Cancelled').slice(0, 3),
      departures: departures.slice(0, limit),
    });
  } catch (err) {
    console.error('[UPCOMING TRAINS]', err);
    res.status(500).json({ message: 'Failed to load upcoming trains.' });
  }
});

// GET /api/trains?from=NDLS&to=MMCT&date=YYYY-MM-DD&q=&classCode=&type=&sort=earliest&page=1&limit=20
router.get('/', async (req, res) => {
  try {
    const from = String(req.query.from || '').trim().toUpperCase();
    const to = String(req.query.to || '').trim().toUpperCase();
    const date = String(req.query.date || new Date().toISOString().slice(0, 10)).trim();
    const queryText = String(req.query.q || '').trim().toLowerCase();
    const classCode = String(req.query.classCode || '').trim().toUpperCase();
    const typeFilter = String(req.query.type || '').trim().toLowerCase();
    const sortBy = String(req.query.sort || 'earliest').trim().toLowerCase();
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));

    await releaseExpiredLocks({ journeyDate: date });

    let requestedDay = null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const parsed = new Date(`${date}T00:00:00Z`);
      requestedDay = DAY_NAMES[parsed.getUTCDay()];
    }

    // Use O(1) inverted station index when `from` or `to` is specified!
    let candidateEntries;
    if (from) {
      candidateEntries = getTrainsAtStation(from);
    } else if (to) {
      candidateEntries = getTrainsAtStation(to).map(({ train }) => ({ train, stopIdx: 0 }));
    } else {
      candidateEntries = getAllTrainsFast().map((train) => ({ train, stopIdx: 0 }));
    }

    const matched = [];
    for (const { train, stopIdx } of candidateEntries) {
      if (typeFilter && train.type.toLowerCase() !== typeFilter) continue;
      if (classCode && !train.classes.some((c) => c.code === classCode)) continue;

      if (queryText) {
        const hay = `${train.trainNumber} ${train.name} ${train.type} ${train.source.city} ${train.destination.city}`.toLowerCase();
        if (!hay.includes(queryText)) continue;
      }

      const seg = computeSegmentMeta(train, from, to);
      if (from || to) {
        const rawFIdx = from ? stopIdx : 0;
        const rawTIdx = to ? train.stops.findIndex((s) => s.code === to) : train.stops.length - 1;
        if (to && rawTIdx === -1) continue;
        if (rawFIdx >= rawTIdx) continue;
      }

      const fullDistance = Math.max(25, train.distanceKm);
      const fareRatio = !seg.isFullRoute ? Math.max(0.25, Math.min(1, seg.segmentDistanceKm / fullDistance)) : 1;
      const adjustedClasses = train.classes.map((cls) => ({
        ...cls,
        fare: Math.round((cls.fare * fareRatio) / 5) * 5,
      }));
      const minFare = Math.min(...adjustedClasses.map((c) => c.fare));

      matched.push({
        train,
        seg,
        adjustedClasses,
        depKey: seg.depTime,
        minFare,
        durationMins: seg.segmentDurationMins,
      });
    }

    // Sort BEFORE paginating
    if (sortBy === 'fastest') {
      matched.sort((a, b) => a.durationMins - b.durationMins);
    } else if (sortBy === 'cheapest') {
      matched.sort((a, b) => a.minFare - b.minFare);
    } else {
      matched.sort((a, b) => String(a.depKey).localeCompare(String(b.depKey)));
    }

    const total = matched.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const startIdx = (page - 1) * limit;
    const pageSlice = matched.slice(startIdx, startIdx + limit);

    const hydrated = pageSlice.map(({ train, seg, adjustedClasses }) => ({
      ...train,
      classes: adjustedClasses,
      segmentFrom: seg.fromStop,
      segmentTo: seg.toStop,
      segmentDeparture: seg.depTime,
      segmentArrival: seg.arrTime,
      segmentDuration: seg.segmentDuration,
      segmentDayOffset: seg.segmentDayOffset,
      isFullRoute: seg.isFullRoute,
      boardingPlatform: seg.boardingPlatform,
      arrivalPlatform: seg.arrivalPlatform,
      delayMinutes: Number(train.delayMinutes) || 0,
      liveStatus: train.liveStatus || 'On Time',
      statusNote: train.statusNote || '',
      segmentDistanceKm: seg.segmentDistanceKm,
      runsOnDay: !requestedDay || !train.runningDays?.length || train.runningDays.includes(requestedDay),
    }));

    const withAvail = await attachAvailabilityBatch(hydrated, date);

    if (sortBy === 'available') {
      withAvail.sort(
        (a, b) =>
          b.classes.reduce((s, c) => s + (c.availableSeats || 0), 0) -
          a.classes.reduce((s, c) => s + (c.availableSeats || 0), 0)
      );
    }

    res.json({
      date,
      from: from || null,
      to: to || null,
      total,
      count: withAvail.length,
      page,
      limit,
      totalPages,
      hasMore: page < totalPages,
      trains: withAvail,
    });
  } catch (err) {
    console.error('[GET TRAINS]', err);
    res.status(500).json({ message: 'Failed to search trains.' });
  }
});

// GET /api/trains/:trainNumber?date=YYYY-MM-DD&from=CODE&to=CODE
router.get('/:trainNumber', async (req, res) => {
  try {
    const trainNumber = String(req.params.trainNumber).trim();
    const date = String(req.query.date || new Date().toISOString().slice(0, 10)).trim();
    const from = String(req.query.from || '').trim().toUpperCase();
    const to = String(req.query.to || '').trim().toUpperCase();

    await releaseExpiredLocks({ trainNumber, journeyDate: date });

    const train = getTrainFast(trainNumber);
    if (!train) {
      return res.status(404).json({ message: `Train ${trainNumber} not found.` });
    }

    const seg = computeSegmentMeta(train, from, to);
    const fullDistance = Math.max(25, train.distanceKm);
    const fareRatio = !seg.isFullRoute ? Math.max(0.25, Math.min(1, seg.segmentDistanceKm / fullDistance)) : 1;
    const adjustedTrain = {
      ...train,
      classes: train.classes.map((cls) => ({
        ...cls,
        fare: Math.round((cls.fare * fareRatio) / 5) * 5,
      })),
      segmentFrom: seg.fromStop,
      segmentTo: seg.toStop,
      segmentDeparture: seg.depTime,
      segmentArrival: seg.arrTime,
      segmentDuration: seg.segmentDuration,
      segmentDayOffset: seg.segmentDayOffset,
      segmentDistanceKm: seg.segmentDistanceKm,
      isFullRoute: seg.isFullRoute,
      boardingPlatform: seg.boardingPlatform,
      arrivalPlatform: seg.arrivalPlatform,
    };

    const [enriched] = await attachAvailabilityBatch([adjustedTrain], date);
    res.json({ train: enriched, date });
  } catch (err) {
    console.error('[GET TRAIN]', err);
    res.status(500).json({ message: 'Failed to load train details.' });
  }
});

export default router;
