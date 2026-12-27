// Shared helpers for the place collectors (OpenStreetMap + Mapillary).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const DATA_FILE = path.join(ROOT, 'src', 'data', 'places.json');
export const PHOTO_DIR = path.join(ROOT, 'public', 'photos');
/** Hand-edited, per-district content: settings, place edits, own photos (see readme.md). */
export const CONTENT_DIR = path.join(ROOT, 'content');

/**
 * JSON that people edit by hand (content/*.json): allows line (//) and block comments and trailing commas.
 * "//" inside strings (URLs) is left alone.
 */
export function parseJsonc(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 1;
    } else out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

export const readJsonc = (file, fallback) => (fs.existsSync(file) ? parseJsonc(fs.readFileSync(file, 'utf8')) : fallback);

/** content/site.config.json (or --config=path/to/other.json). */
export function loadConfig() {
  const file = process.argv.find((a) => a.startsWith('--config='));
  const configPath = file ? path.resolve(file.split('=')[1]) : path.join(CONTENT_DIR, 'site.config.json');
  return readJsonc(configPath);
}

/** Places from the previous run, by id — so re-collecting keeps photos already found. */
export function previousPlaces() {
  try {
    return new Map(JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')).places.map((p) => [p.id, p]));
  } catch {
    return new Map();
  }
}

/** Minimal .env loader (no dependency). */
export function loadEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

export function distanceMeters(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function boundsFromCircle(center, radius) {
  const dLat = radius / 111320;
  const dLng = radius / (111320 * Math.cos((center.lat * Math.PI) / 180));
  return {
    south: center.lat - dLat,
    north: center.lat + dLat,
    west: center.lng - dLng,
    east: center.lng + dLng,
  };
}

// ---------------------------------------------------------------- categories

export const CATEGORY_LIST = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'categories.json'), 'utf8'));
export const CATEGORIES = CATEGORY_LIST.map((c) => c.key);

// Maps OSM tags to a category. Only categories present in src/data/categories.json are collected —
// delete a category there to drop those places from the site (e.g. 'health', 'stay').
export function categoryFromOsm(tags) {
  const { amenity, shop, tourism, leisure, office, craft, healthcare } = tags;
  if (['cafe'].includes(amenity) || ['bakery', 'pastry', 'confectionery', 'coffee', 'tea', 'chocolate'].includes(shop)) return 'cafe';
  if (['bar', 'pub', 'biergarten', 'nightclub'].includes(amenity)) return 'drink';
  if (['restaurant', 'fast_food', 'food_court', 'ice_cream'].includes(amenity)) return 'eat';
  if (['hotel', 'hostel', 'guest_house', 'apartment', 'motel'].includes(tourism)) return 'stay';
  if (
    healthcare ||
    ['pharmacy', 'doctors', 'dentist', 'clinic', 'hospital', 'veterinary'].includes(amenity) ||
    ['hairdresser', 'beauty', 'optician', 'massage', 'cosmetics', 'chemist', 'medical_supply', 'hearing_aids', 'tattoo'].includes(shop) ||
    ['fitness_centre', 'sports_centre'].includes(leisure)
  ) return 'health';
  if (
    ['arts_centre', 'theatre', 'cinema', 'library', 'community_centre', 'place_of_worship', 'school', 'kindergarten', 'social_centre', 'social_facility', 'music_school', 'events_venue'].includes(amenity) ||
    ['gallery', 'museum', 'artwork', 'attraction'].includes(tourism) ||
    ['park', 'playground'].includes(leisure)
  ) return 'culture';
  if (shop || amenity === 'marketplace') return 'shop';
  if (office || craft || amenity) return 'services';
  return null;
}

export const titleCase = (s) =>
  String(s || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

// ------------------------------------------------------------ opening hours

/**
 * Normalised opening hours: list of periods {d, o, c}
 *   d = weekday (0 = Sunday), o/c = minutes from that day's midnight
 *   (c may exceed 1440 for places that close after midnight).
 */
const OSM_DAYS = { Su: 0, Mo: 1, Tu: 2, We: 3, Th: 4, Fr: 5, Sa: 6 };
const toMin = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export function parseOsmOpeningHours(raw) {
  if (!raw) return null;
  const value = raw.trim();
  if (value === '24/7') return [0, 1, 2, 3, 4, 5, 6].map((d) => ({ d, o: 0, c: 1440 }));
  const byDay = new Map();
  try {
    const rules = value
      .split(';')
      .flatMap((r) => r.split(/(?<=\d|off),\s*(?=(?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)\b)/));
    for (const ruleRaw of rules) {
      let rule = ruleRaw.trim().replace(/^PH\s*,\s*/, '').replace(/\s+open$/, '');
      if (/^\d{1,2}:\d{2}\s*-/.test(rule)) rule = `Mo-Su ${rule}`;
      if (!rule || /^(PH|SH)\b/.test(rule)) continue;
      const m = rule.match(/^((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*[-,]\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))*)(?:\s*,\s*PH)?\s+(.+)$/);
      if (!m) return null;
      const days = new Set();
      for (const part of m[1].split(',')) {
        const [a, b] = part.split('-').map((x) => x.trim());
        if (!(a in OSM_DAYS)) return null;
        if (b) {
          if (!(b in OSM_DAYS)) return null;
          let d = OSM_DAYS[a];
          for (;;) {
            days.add(d);
            if (d === OSM_DAYS[b]) break;
            d = (d + 1) % 7;
          }
        } else days.add(OSM_DAYS[a]);
      }
      const spec = m[2].trim();
      if (spec === 'off' || spec === 'closed') {
        days.forEach((d) => byDay.set(d, []));
        continue;
      }
      const ranges = [];
      for (const r of spec.split(',')) {
        const t = r.trim().match(/^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\+?$/);
        if (!t) return null;
        const o = toMin(t[1]);
        let c = toMin(t[2]);
        if (c <= o) c += 1440;
        ranges.push({ o, c });
      }
      days.forEach((d) => byDay.set(d, ranges));
    }
  } catch {
    return null;
  }
  if (!byDay.size) return null;
  const periods = [];
  for (const [d, ranges] of byDay) for (const r of ranges) periods.push({ d, ...r });
  return periods.sort((a, b) => a.d - b.d || a.o - b.o);
}

// ------------------------------------------------------------------- output

/** Raw collected data → src/data/places.json (edits from content/ are applied later, by prepare.mjs). */
export function writePlaces(config, places, source, attribution) {
  places.sort((a, b) => a.name.localeCompare(b.name));
  const out = {
    area: { center: config.center, radiusMeters: config.radiusMeters },
    source,
    attribution,
    collectedAt: new Date().toISOString(),
    places,
  };
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(out, null, 2));
  const counts = {};
  places.forEach((p) => (counts[p.category] = (counts[p.category] || 0) + 1));
  console.log(`\nSaved ${places.length} places to ${path.relative(ROOT, DATA_FILE)}`);
  console.table(counts);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Photo picked from the place's own website (collect-websites) — Mapillary leaves those alone. */
export const isWebsitePhoto = (p) => Boolean(p.photo && /-web\.webp$/.test(p.photo));
