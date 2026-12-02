// Shared helpers for the place collectors (Google Places + OpenStreetMap).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const DATA_FILE = path.join(ROOT, 'src', 'data', 'places.json');
export const PHOTO_DIR = path.join(ROOT, 'public', 'photos');

export function loadConfig() {
  const file = process.argv.find((a) => a.startsWith('--config='));
  const configPath = file
    ? path.resolve(file.split('=')[1])
    : path.join(__dirname, 'area.config.json');
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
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

export const CATEGORIES = ['eat', 'cafe', 'drink', 'shop', 'health', 'services', 'culture', 'stay'];

const has = (list, value) => list.some((x) => (x.endsWith('*') ? value.startsWith(x.slice(0, -1)) : x === value) || (x.startsWith('*') && value.endsWith(x.slice(1))));

const GOOGLE_RULES = [
  ['cafe', ['cafe', 'coffee_shop', 'bakery', 'cafeteria', 'tea_house', 'dessert_shop', 'confectionery', 'pastry_shop', 'donut_shop', 'chocolate_shop', 'juice_shop', 'bagel_shop']],
  ['drink', ['bar', 'pub', 'wine_bar', 'night_club', 'cocktail_bar', 'bar_and_grill', 'beer_garden', 'brewery', 'lounge_bar', 'karaoke']],
  ['eat', ['restaurant', '*_restaurant', 'meal_takeaway', 'meal_delivery', 'food_court', 'ice_cream_shop', 'deli', 'diner', 'bistro', 'snack_bar', 'food']],
  ['stay', ['lodging', 'hotel', 'hostel', 'guest_house', 'bed_and_breakfast', 'motel', 'apartment_hotel']],
  ['health', ['pharmacy', 'drugstore', 'doctor', 'dentist', 'dental_clinic', 'hospital', 'medical_lab', 'physiotherapist', 'beauty_salon', 'hair_salon', 'hair_care', 'barber_shop', 'nail_salon', 'spa', 'massage', 'gym', 'fitness_center', 'yoga_studio', 'skin_care_clinic', 'chiropractor', 'veterinary_care', 'optician']],
  ['culture', ['art_gallery', 'museum', 'performing_arts_theater', 'movie_theater', 'library', 'church', 'mosque', 'synagogue', 'place_of_worship', 'school', 'primary_school', 'secondary_school', 'university', 'community_center', 'cultural_center', 'park', 'tourist_attraction', 'concert_hall', 'art_studio', 'event_venue', 'preschool']],
  ['shop', ['*_store', 'store', 'supermarket', 'market', 'grocery_store', 'shopping_mall', 'florist', 'butcher_shop', 'liquor_store', 'gift_shop', 'asian_grocery_store', 'food_store']],
];

export function categoryFromGoogle(primaryType, types = []) {
  for (const t of [primaryType, ...types].filter(Boolean)) {
    for (const [cat, list] of GOOGLE_RULES) if (has(list, t)) return cat;
  }
  return 'services';
}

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

export function googlePeriods(regularOpeningHours) {
  const periods = regularOpeningHours?.periods;
  if (!periods?.length) return null;
  // Open 24/7 is encoded as a single period without a close time.
  if (periods.length === 1 && !periods[0].close) {
    return [0, 1, 2, 3, 4, 5, 6].map((d) => ({ d, o: 0, c: 1440 }));
  }
  return periods
    .filter((p) => p.open && p.close)
    .map((p) => {
      const o = p.open.hour * 60 + (p.open.minute || 0);
      const dayDiff = (p.close.day - p.open.day + 7) % 7;
      const c = dayDiff * 1440 + p.close.hour * 60 + (p.close.minute || 0);
      return { d: p.open.day, o, c: c <= o ? c + 7 * 1440 : c };
    });
}

// ------------------------------------------------------------------- output

export function writePlaces(config, places, source, attribution) {
  places.sort((a, b) => a.name.localeCompare(b.name));
  const out = {
    area: {
      slug: config.slug,
      name: config.name,
      city: config.city,
      country: config.country,
      timeZone: config.timeZone,
      center: config.center,
      radiusMeters: config.radiusMeters,
    },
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
