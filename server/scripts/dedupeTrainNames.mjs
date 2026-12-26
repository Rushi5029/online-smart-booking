import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const p = path.resolve(__dirname, '../src/data/allIndiaTrains.json');

const data = JSON.parse(fs.readFileSync(p, 'utf8'));

// 1) Clean obvious spacing issues like "TambaramEMU" or "EMU(12"
for (const t of data) {
  t[1] = String(t[1])
    .replace(/([a-z])(EMU|MEMU|DEMU|MMTS)/g, '$1 $2')
    .replace(/([A-Za-z0-9])\(/g, '$1 (')
    .replace(/\s+/g, ' ')
    .trim();
}

// 2) Count duplicates by lowercased name
const countByName = new Map();
for (const t of data) {
  const k = t[1].toLowerCase();
  countByName.set(k, (countByName.get(k) || 0) + 1);
}

// 3) Count name+route collisions
const countByNameRoute = new Map();
for (const t of data) {
  const k = t[1].toLowerCase();
  if (countByName.get(k) > 1) {
    const f = t[9][0][1];
    const to = t[9][t[9].length - 1][1];
    const rk = `${t[1]} (${f} – ${to})`.toLowerCase();
    countByNameRoute.set(rk, (countByNameRoute.get(rk) || 0) + 1);
  }
}

const used = new Set();
let renamed = 0;

for (const t of data) {
  const orig = t[1];
  const k = orig.toLowerCase();
  if (countByName.get(k) > 1) {
    const fName = t[9][0][1];
    const tName = t[9][t[9].length - 1][1];
    const withRoute = `${orig} (${fName} – ${tName})`;
    const dep = t[3] || (t[9][0][3] !== 'END' ? t[9][0][3] : '');
    let candidate = withRoute;

    const normOrig = orig.toLowerCase();
    const firstFromWord = fName.toLowerCase().split(' ')[0];
    const firstToWord = tName.toLowerCase().split(' ')[0];
    const sameEndpointsInName =
      firstFromWord.length >= 3 &&
      firstToWord.length >= 3 &&
      normOrig.includes(firstFromWord) &&
      normOrig.includes(firstToWord);

    if (sameEndpointsInName && dep) {
      candidate = `${orig} (${dep} Dep)`;
    } else if (countByNameRoute.get(withRoute.toLowerCase()) > 1 && dep) {
      candidate = `${orig} (${fName} – ${tName}, ${dep})`;
    }

    if (used.has(candidate.toLowerCase())) {
      candidate = `${candidate} #${t[0]}`;
    }
    t[1] = candidate;
    renamed += 1;
  }
  used.add(t[1].toLowerCase());
}

fs.writeFileSync(p, JSON.stringify(data), 'utf8');

const finalSet = new Set(data.map((t) => t[1].toLowerCase()));
console.log(`RENAMED: ${renamed} | TOTAL TRAINS: ${data.length} | UNIQUE NAMES: ${finalSet.size} | DUPLICATES: ${data.length - finalSet.size}`);
console.log('SAMPLE INTERCITY:', data.filter((t) => t[1].startsWith('Intercity Express')).slice(0, 4).map((t) => `${t[0]}: ${t[1]}`));
console.log('SAMPLE EMU:', data.filter((t) => t[1].startsWith('Chennai Beach Velachery EMU')).slice(0, 4).map((t) => `${t[0]}: ${t[1]}`));
