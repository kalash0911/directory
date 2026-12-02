// Collects every business/service in the configured area from Google Places API (New).
//
//   1. put GOOGLE_MAPS_API_KEY=... into .env (Places API (New) must be enabled)
//   2. npm run collect:google            (add --no-photos to skip photo download)
//
// Strategy: for every query from area.config.json run Text Search restricted to the
// area rectangle; if a query returns the 60-result cap, the rectangle is split into
// four quadrants and searched again, so dense areas are covered completely.
import fs from 'fs';
import path from 'path';
import {
  PHOTO_DIR,
  boundsFromCircle,
  categoryFromGoogle,
  distanceMeters,
  googlePeriods,
  loadConfig,
  loadEnv,
  sleep,
  titleCase,
  writePlaces,
} from './lib.mjs';
import { saveWebp } from './photos.mjs';

loadEnv();
const KEY = process.env.GOOGLE_MAPS_API_KEY;
if (!KEY) {
  console.error('Missing GOOGLE_MAPS_API_KEY. Add it to .env (see .env.example).');
  process.exit(1);
}
const config = loadConfig();
const withPhotos = !process.argv.includes('--no-photos');
const MAX_DEPTH = 3;

const FIELDS = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.shortFormattedAddress',
  'places.location',
  'places.types',
  'places.primaryType',
  'places.primaryTypeDisplayName',
  'places.businessStatus',
  'places.rating',
  'places.userRatingCount',
  'places.priceLevel',
  'places.websiteUri',
  'places.nationalPhoneNumber',
  'places.internationalPhoneNumber',
  'places.regularOpeningHours',
  'places.googleMapsUri',
  'places.editorialSummary',
  'places.photos',
  'places.servesVegetarianFood',
  'places.outdoorSeating',
  'places.takeout',
  'places.delivery',
  'places.accessibilityOptions',
  'nextPageToken',
].join(',');

let requestCount = 0;

async function textSearch(query, rect, pageToken) {
  requestCount++;
  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': KEY,
      'X-Goog-FieldMask': FIELDS,
    },
    body: JSON.stringify({
      textQuery: query,
      languageCode: config.language || 'en',
      pageSize: 20,
      pageToken,
      locationRestriction: {
        rectangle: {
          low: { latitude: rect.south, longitude: rect.west },
          high: { latitude: rect.north, longitude: rect.east },
        },
      },
    }),
  });
  if (!res.ok) throw new Error(`Places API ${res.status}: ${await res.text()}`);
  return res.json();
}

async function searchArea(query, rect, found, depth = 0) {
  let token;
  let count = 0;
  do {
    const data = await textSearch(query, rect, token);
    for (const p of data.places || []) {
      found.set(p.id, p);
      count++;
    }
    token = data.nextPageToken;
    if (token) await sleep(300);
  } while (token);

  if (count >= 60 && depth < MAX_DEPTH) {
    const midLat = (rect.south + rect.north) / 2;
    const midLng = (rect.west + rect.east) / 2;
    const quads = [
      { south: rect.south, north: midLat, west: rect.west, east: midLng },
      { south: rect.south, north: midLat, west: midLng, east: rect.east },
      { south: midLat, north: rect.north, west: rect.west, east: midLng },
      { south: midLat, north: rect.north, west: midLng, east: rect.east },
    ];
    for (const q of quads) await searchArea(query, q, found, depth + 1);
  }
}

async function downloadPhoto(place) {
  const photo = place.photos?.[0];
  if (!photo) return null;
  // Already downloaded on a previous run → reuse, no API request.
  let photoPath = `photos/${place.id}.webp`;
  if (!fs.existsSync(path.join(PHOTO_DIR, `${place.id}.webp`))) {
    const url = `https://places.googleapis.com/v1/${photo.name}/media?maxWidthPx=900&key=${KEY}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    photoPath = await saveWebp(place.id, Buffer.from(await res.arrayBuffer()));
  }
  return {
    photo: photoPath,
    photoCredit: (photo.authorAttributions || []).map((a) => ({ name: a.displayName, url: a.uri })),
  };
}

function normalise(p) {
  const tags = [];
  if (p.servesVegetarianFood) tags.push('Vegetarian options');
  if (p.outdoorSeating) tags.push('Outdoor seating');
  if (p.takeout) tags.push('Takeaway');
  if (p.delivery) tags.push('Delivery');
  if (p.accessibilityOptions?.wheelchairAccessibleEntrance) tags.push('Wheelchair accessible');
  const priceMap = {
    PRICE_LEVEL_INEXPENSIVE: 1,
    PRICE_LEVEL_MODERATE: 2,
    PRICE_LEVEL_EXPENSIVE: 3,
    PRICE_LEVEL_VERY_EXPENSIVE: 4,
  };
  return {
    id: p.id,
    source: 'google',
    name: p.displayName?.text || 'Unnamed',
    category: categoryFromGoogle(p.primaryType, p.types),
    type: p.primaryTypeDisplayName?.text || titleCase(p.primaryType || p.types?.[0] || ''),
    address: p.shortFormattedAddress || p.formattedAddress || '',
    lat: p.location.latitude,
    lng: p.location.longitude,
    phone: p.internationalPhoneNumber || p.nationalPhoneNumber || null,
    website: p.websiteUri || null,
    mapsUrl: p.googleMapsUri || null,
    rating: p.rating ?? null,
    ratingCount: p.userRatingCount ?? null,
    priceLevel: priceMap[p.priceLevel] ?? null,
    hours: googlePeriods(p.regularOpeningHours),
    hoursText: p.regularOpeningHours?.weekdayDescriptions || null,
    description: p.editorialSummary?.text || null,
    photo: null,
    photoCredit: null,
    tags,
  };
}

const rect = boundsFromCircle(config.center, config.radiusMeters);
const found = new Map();
for (const q of config.googleQueries) {
  const before = found.size;
  await searchArea(q, rect, found);
  console.log(`"${q}": +${found.size - before} (total ${found.size})`);
}

const places = [];
for (const raw of found.values()) {
  if (raw.businessStatus && raw.businessStatus !== 'OPERATIONAL') continue;
  const loc = { lat: raw.location.latitude, lng: raw.location.longitude };
  if (distanceMeters(config.center, loc) > config.radiusMeters) continue;
  places.push(normalise(raw));
}

if (withPhotos) {
  fs.mkdirSync(PHOTO_DIR, { recursive: true });
  let i = 0;
  for (const place of places) {
    const raw = found.get(place.id);
    const photo = await downloadPhoto(raw).catch(() => null);
    if (photo) Object.assign(place, photo);
    if (++i % 25 === 0) console.log(`photos: ${i}/${places.length}`);
  }
}

console.log(`API requests: ${requestCount}`);
writePlaces(config, places, 'google', 'Data © Google');
