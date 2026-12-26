import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import Train from '../models/Train.js';
import { TRAINS_DATA } from '../data/trainsData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALL_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const CLASS_LABELS = {
  '1A': 'AC First Class',
  '2A': 'AC 2 Tier',
  '3A': 'AC 3 Tier',
  SL: 'Sleeper',
  CC: 'AC Chair Car',
  EC: 'Exec. Chair Car',
};

let baseTrains = [];
let allTrains = [];
let trainByNumber = new Map();
let stationIndex = new Map(); // code -> Array<{ train, stopIdx }>
let stationsList = [];
let stationsLoaded = false;

const unpackTrain = (row) => {
  const [num, name, type, dep, arr, offset, duration, distanceKm, pantry, stopsRaw, classesRaw] = row;
  const stops = stopsRaw.map(([code, sName, arrival, departure, day, platform, km]) => ({
    code,
    name: sName,
    city: sName,
    arrival,
    departure,
    day,
    platform,
    distanceKm: km,
  }));
  const classes = classesRaw.map(([code, fare, coaches, seatsPerCoach]) => ({
    code,
    label: CLASS_LABELS[code] || code,
    fare,
    coaches,
    seatsPerCoach,
  }));
  const first = stops[0];
  const last = stops[stops.length - 1];
  return {
    trainNumber: String(num),
    name,
    type,
    source: { code: first.code, name: first.name, city: first.city },
    destination: { code: last.code, name: last.name, city: last.city },
    departureTime: dep,
    arrivalTime: arr,
    arrivalDayOffset: offset,
    duration,
    distanceKm,
    runningDays: ALL_DAYS,
    pantryAvailable: Boolean(pantry),
    delayMinutes: 0,
    liveStatus: 'On Time',
    platformOverride: null,
    statusNote: '',
    stops,
    classes,
  };
};

const rebuildIndexes = () => {
  trainByNumber = new Map();
  stationIndex = new Map();
  const sMap = new Map();

  for (const train of allTrains) {
    trainByNumber.set(train.trainNumber, train);
    const stops = train.stops || [];
    for (let i = 0; i < stops.length; i += 1) {
      const s = stops[i];
      if (!s || !s.code) continue;
      if (!sMap.has(s.code)) {
        sMap.set(s.code, { code: s.code, name: s.name, city: s.city || s.name });
      }
      if (!stationIndex.has(s.code)) {
        stationIndex.set(s.code, []);
      }
      stationIndex.get(s.code).push({ train, stopIdx: i });
    }
  }

  stationsList = Array.from(sMap.values()).sort((a, b) => a.name.localeCompare(b.name));
};

export const loadBaseCatalog = () => {
  if (stationsLoaded) return allTrains.length;
  const catalogPath = path.resolve(__dirname, '../data/allIndiaTrains.json');
  if (fs.existsSync(catalogPath)) {
    const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
    baseTrains = raw.map(unpackTrain);
    console.log(`[CATALOG] Loaded ${baseTrains.length} All-India trains from compact catalog.`);
  } else {
    baseTrains = [...TRAINS_DATA];
    console.log(`[CATALOG] Loaded ${baseTrains.length} curated flagship trains.`);
  }
  allTrains = [...baseTrains];
  rebuildIndexes();
  stationsLoaded = true;
  return allTrains.length;
};

// Merges any custom/added/edited/delayed trains persisted in DB over the base catalog
export const syncCatalogOverrides = async () => {
  if (!stationsLoaded) loadBaseCatalog();
  const dbTrains = await Train.find().lean();
  const merged = new Map();
  for (const t of baseTrains) merged.set(t.trainNumber, t);
  for (const t of dbTrains) {
    const existing = merged.get(t.trainNumber);
    merged.set(t.trainNumber, existing ? { ...existing, ...t } : t);
  }
  allTrains = Array.from(merged.values());
  rebuildIndexes();
  return allTrains.length;
};

export const getCatalogCount = () => {
  if (!stationsLoaded) loadBaseCatalog();
  return allTrains.length;
};

export const getAllStations = () => {
  if (!stationsLoaded) loadBaseCatalog();
  return stationsList;
};

export const getAllTrainsFast = () => {
  if (!stationsLoaded) loadBaseCatalog();
  return allTrains;
};

export const getTrainFast = (trainNumber) => {
  if (!stationsLoaded) loadBaseCatalog();
  return trainByNumber.get(String(trainNumber).trim()) || null;
};

export const getTrainsAtStation = (stationCode) => {
  if (!stationsLoaded) loadBaseCatalog();
  return stationIndex.get(String(stationCode).trim().toUpperCase()) || [];
};

export const removeTrainFromCatalog = (trainNumber) => {
  const num = String(trainNumber).trim();
  baseTrains = baseTrains.filter((t) => t.trainNumber !== num);
  allTrains = allTrains.filter((t) => t.trainNumber !== num);
  rebuildIndexes();
};

// Single source of truth for segment fare calculation across trains, seats, and bookings routes
export const calcSegmentFare = (train, fullClassFare, fromCode, toCode) => {
  const stops = train?.stops || [];
  if (stops.length < 2 || (!fromCode && !toCode)) {
    return Math.round(Number(fullClassFare || 0) / 5) * 5;
  }

  const fCode = String(fromCode || '').trim().toUpperCase();
  const tCode = String(toCode || '').trim().toUpperCase();
  let fIdx = fCode ? stops.findIndex((s) => s.code === fCode) : 0;
  let tIdx = tCode ? stops.findIndex((s) => s.code === tCode) : stops.length - 1;
  if (fIdx === -1) fIdx = 0;
  if (tIdx === -1) tIdx = stops.length - 1;
  if (fIdx >= tIdx) {
    fIdx = 0;
    tIdx = stops.length - 1;
  }

  const isFullRoute = fIdx === 0 && tIdx === stops.length - 1;
  if (isFullRoute) {
    return Math.round(Number(fullClassFare || 0) / 5) * 5;
  }

  const fromStop = stops[fIdx];
  const toStop = stops[tIdx];
  const segmentDistanceKm = Math.max(20, (Number(toStop.distanceKm) || 0) - (Number(fromStop.distanceKm) || 0));
  const fullDistance = Math.max(25, Number(train.distanceKm) || segmentDistanceKm);
  const fareRatio = Math.max(0.25, Math.min(1, segmentDistanceKm / fullDistance));
  return Math.round((Number(fullClassFare || 0) * fareRatio) / 5) * 5;
};
