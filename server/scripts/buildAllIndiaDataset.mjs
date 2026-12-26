// Builds server/src/data/allIndiaTrains.json by merging:
// 1. Our 67 curated flagship IRCTC trains (including 19 modern Vande Bharat Express routes)
// 2. All ~5,100+ open DataMeet Indian Railways running trains & stops
//
// Usage: node server/scripts/buildAllIndiaDataset.mjs <path-to-folder-with-trains.json-and-schedules.json>

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { TRAINS_DATA } from '../src/data/trainsData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const inputDir = process.argv[2];
if (!inputDir) {
  console.error('Usage: node server/scripts/buildAllIndiaDataset.mjs <folder-with-trains-and-schedules-json>');
  process.exit(1);
}

const trainsPath = path.join(inputDir, 'trains.json');
const schedPath = path.join(inputDir, 'schedules.json');

console.log('[BUILD] Reading DataMeet trains.json & schedules.json...');
const rawTrains = JSON.parse(fs.readFileSync(trainsPath, 'utf8')).features;
const rawScheds = JSON.parse(fs.readFileSync(schedPath, 'utf8'));

const titleCase = (s = '') =>
  String(s)
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .trim();

const fmtTime = (t) => (!t || t === 'None' ? '' : String(t).slice(0, 5));

const mapType = (rawType = '', name = '') => {
  const hay = `${rawType} ${name}`.toUpperCase();
  if (hay.includes('VANDE BHARAT')) return 'Vande Bharat';
  if (hay.includes('RAJDHANI') || rawType === 'Raj') return 'Rajdhani';
  if (hay.includes('SHATABDI') || rawType === 'Shtb') return 'Shatabdi';
  if (hay.includes('DURONTO') || rawType === 'DRNT') return 'Duronto';
  if (hay.includes('GARIB RATH') || rawType === 'GR') return 'Garib Rath';
  if (rawType === 'SF' || hay.includes('SUPERFAST') || hay.includes('SF ')) return 'Superfast';
  return 'Mail/Express';
};

const calcFare = (code, km) => {
  const d = Math.max(50, Number(km) || 200);
  if (code === '1A') return Math.round((3.4 * d + 220) / 5) * 5;
  if (code === '2A') return Math.round((2.05 * d + 150) / 5) * 5;
  if (code === '3A') return Math.round((1.42 * d + 110) / 5) * 5;
  if (code === 'EC') return Math.round((2.9 * d + 180) / 5) * 5;
  if (code === 'CC') return Math.round((1.55 * d + 90) / 5) * 5;
  return Math.round((0.58 * d + 40) / 5) * 5;
};

// Group schedules by train_number
const schedMap = new Map();
for (const row of rawScheds) {
  const num = String(row.train_number || '').trim();
  if (!num) continue;
  if (!schedMap.has(num)) schedMap.set(num, []);
  schedMap.get(num).push(row);
}

const seen = new Set();
const compact = [];
let totalStops = 0;

// 1) Curated flagship trains FIRST (keeps all 19 Vande Bharat Express routes!)
for (const t of TRAINS_DATA) {
  seen.add(String(t.trainNumber));
  totalStops += t.stops.length;
  compact.push([
    t.trainNumber,
    t.name,
    t.type,
    t.departureTime,
    t.arrivalTime,
    t.arrivalDayOffset || 0,
    t.duration,
    t.distanceKm,
    t.pantryAvailable ? 1 : 0,
    t.stops.map((s) => [s.code, s.name, s.arrival, s.departure, s.day || 1, s.platform || 1, s.distanceKm || 0]),
    t.classes.map((c) => [c.code, c.fare, c.coaches, c.seatsPerCoach || 24]),
  ]);
}

// 2) Merge every unique running train from DataMeet
for (const feat of rawTrains) {
  const p = feat.properties || {};
  const num = String(p.number || '').trim();
  if (!num || seen.has(num)) continue;

  const name = String(p.name || '').trim();
  if (!name) continue;

  const rawList = (schedMap.get(num) || []).sort(
    (a, b) =>
      (Number(a.day) || 1) - (Number(b.day) || 1) ||
      (fmtTime(a.departure) || fmtTime(a.arrival)).localeCompare(fmtTime(b.departure) || fmtTime(b.arrival))
  );

  const dist = Math.max(20, Number(p.distance) || 120);
  const dep = fmtTime(p.departure) || '06:00';
  const arr = fmtTime(p.arrival) || '18:00';
  const durH = Number(p.duration_h) || 0;
  const durM = Number(p.duration_m) || 0;
  const duration = durH || durM ? `${durH}h ${String(durM).padStart(2, '0')}m` : '4h 00m';

  let stops = [];
  if (rawList.length >= 2) {
    // Keep up to 16 evenly spaced stops per train (always keeping origin & destination)
    let picked = rawList;
    if (rawList.length > 16) {
      picked = [rawList[0]];
      const step = (rawList.length - 1) / 15;
      for (let i = 1; i < 15; i += 1) picked.push(rawList[Math.round(i * step)]);
      picked.push(rawList[rawList.length - 1]);
    }
    const maxIdx = picked.length - 1;
    stops = picked.map((row, idx) => {
      const code = String(row.station_code || '').trim().toUpperCase();
      const sName = titleCase(row.station_name || code);
      const aStr = idx === 0 ? 'START' : fmtTime(row.arrival) || fmtTime(row.departure) || arr;
      const dStr = idx === maxIdx ? 'END' : fmtTime(row.departure) || fmtTime(row.arrival) || dep;
      const pf = ((parseInt(num, 10) || 1) + idx) % 6 + 1;
      const km = Math.round((dist * idx) / maxIdx);
      return [code, sName, aStr, dStr, Number(row.day) || 1, pf, km];
    });
  } else {
    const fCode = String(p.from_station_code || '').trim().toUpperCase();
    const tCode = String(p.to_station_code || '').trim().toUpperCase();
    if (!fCode || !tCode || fCode === tCode) continue;
    stops = [
      [fCode, titleCase(p.from_station_name || fCode), 'START', dep, 1, ((parseInt(num, 10) || 1) % 5) + 1, 0],
      [tCode, titleCase(p.to_station_name || tCode), arr, 'END', durH >= 18 ? 2 : 1, (((parseInt(num, 10) || 1) + 1) % 5) + 1, dist],
    ];
  }

  stops = stops.filter((s, i) => s[0] && (i === 0 || s[0] !== stops[i - 1][0]));
  if (stops.length < 2) continue;

  const lastDay = stops[stops.length - 1][4] || 1;
  const offset = Math.max(0, lastDay - 1);
  const type = mapType(p.type || '', name);

  const classes = [];
  if (p.chair_car) classes.push(['CC', calcFare('CC', dist), ['C1', 'C2'], 25]);
  if (p.sleeper) classes.push(['SL', calcFare('SL', dist), ['S1', 'S2'], 24]);
  if (p.third_ac) classes.push(['3A', calcFare('3A', dist), ['B1'], 24]);
  if (p.second_ac) classes.push(['2A', calcFare('2A', dist), ['A1'], 24]);
  if (p.first_ac) classes.push(['1A', calcFare('1A', dist), ['H1'], 18]);

  if (classes.length === 0) {
    if (dist <= 300 && (type === 'Shatabdi' || p.type === 'DEMU' || p.type === 'MEMU')) {
      classes.push(['CC', calcFare('CC', dist), ['C1', 'C2'], 25]);
    } else {
      classes.push(['SL', calcFare('SL', dist), ['S1', 'S2'], 24]);
      classes.push(['3A', calcFare('3A', dist), ['B1'], 24]);
    }
  }

  seen.add(num);
  totalStops += stops.length;
  compact.push([
    num,
    name,
    type,
    dep,
    arr,
    offset,
    duration,
    dist,
    type === 'Rajdhani' || type === 'Shatabdi' || type === 'Duronto' || dist >= 400 ? 1 : 0,
    stops,
    classes,
  ]);
}

const outPath = path.resolve(__dirname, '../src/data/allIndiaTrains.json');
fs.writeFileSync(outPath, JSON.stringify(compact), 'utf8');
const stat = fs.statSync(outPath);
console.log(`[DONE] Wrote ${outPath}`);
console.log(`[STATS] TOTAL TRAINS: ${compact.length} | TOTAL STOPS: ${totalStops} | SIZE: ${(stat.size / (1024 * 1024)).toFixed(2)} MB`);
