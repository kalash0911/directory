// Collects named businesses/services in the configured area from OpenStreetMap
// (Overpass API). Free, no key needed: npm run collect:osm
import {
  categoryFromOsm,
  distanceMeters,
  loadConfig,
  parseOsmOpeningHours,
  titleCase,
  writePlaces,
} from './lib.mjs';

const config = loadConfig();
const { lat, lng } = config.center;
const r = config.radiusMeters;
const keys = ['amenity', 'shop', 'tourism', 'leisure', 'office', 'craft', 'healthcare'];

const query = `[out:json][timeout:60];
(
${keys.map((k) => `  nwr["name"]["${k}"](around:${r},${lat},${lng});`).join('\n')}
);
out center tags;`;

const SKIP_AMENITY = new Set([
  'parking', 'bench', 'waste_basket', 'bicycle_parking', 'recycling', 'vending_machine',
  'toilets', 'drinking_water', 'parking_entrance', 'telephone', 'post_box', 'charging_station',
  'bicycle_rental', 'car_sharing', 'taxi', 'shelter', 'clock', 'fountain',
  'brothel', 'stripclub', 'swingerclub', 'love_hotel',
]);

const endpoints = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

async function runQuery() {
  for (const url of [...endpoints, ...endpoints]) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          'User-Agent': 'district-directory-collector/1.0',
        },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(90_000),
      });
      if (res.ok) return res.json();
      console.warn(`${url} -> ${res.status}`);
    } catch (e) {
      console.warn(`${url} -> ${e.message}`);
    }
  }
  throw new Error('All Overpass endpoints failed');
}

function typeLabel(t) {
  if (t.cuisine && ['restaurant', 'fast_food'].includes(t.amenity)) {
    const cuisine = titleCase(t.cuisine.split(';')[0]);
    return `${cuisine} ${t.amenity === 'fast_food' ? 'Fast Food' : 'Restaurant'}`;
  }
  const value = t.shop || t.amenity || t.tourism || t.leisure || t.healthcare || t.craft || t.office;
  const label = titleCase(value === 'yes' ? (t.shop ? 'shop' : 'office') : value);
  if (t.shop && !/shop|store|market|bakery|supermarket|butcher|kiosk|florist|optician|hairdresser|beauty/i.test(label))
    return `${label} Shop`;
  return label;
}

function address(t) {
  const street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
  const city = [t['addr:postcode'], t['addr:city']].filter(Boolean).join(' ');
  return [street, city].filter(Boolean).join(', ') || null;
}

const data = await runQuery();
const seen = new Set();
const places = [];

for (const el of data.elements) {
  const t = el.tags || {};
  if (SKIP_AMENITY.has(t.amenity) && !t.shop) continue;
  if (t.tourism === 'artwork' || t.shop === 'erotic' || t.shop === 'vending_machine') continue;
  const category = categoryFromOsm(t);
  if (!category) continue;
  const pos = el.type === 'node' ? { lat: el.lat, lng: el.lon } : { lat: el.center?.lat, lng: el.center?.lon };
  if (pos.lat == null || distanceMeters(config.center, pos) > r) continue;
  const dedupeKey = `${t.name.toLowerCase()}|${pos.lat.toFixed(4)}|${pos.lng.toFixed(4)}`;
  if (seen.has(dedupeKey)) continue;
  seen.add(dedupeKey);

  const tags = [];
  if (t.cuisine) tags.push(...t.cuisine.split(';').map((c) => titleCase(c.trim())));
  if (t['diet:vegan'] === 'yes' || t['diet:vegan'] === 'only') tags.push('Vegan options');
  if (t['diet:vegetarian'] === 'yes' || t['diet:vegetarian'] === 'only') tags.push('Vegetarian options');
  if (t.outdoor_seating === 'yes') tags.push('Outdoor seating');
  if (t.takeaway === 'yes' || t.takeaway === 'only') tags.push('Takeaway');
  if (t.wheelchair === 'yes') tags.push('Wheelchair accessible');

  const name = t.name;
  places.push({
    id: `osm-${el.type}-${el.id}`,
    source: 'osm',
    name,
    category,
    type: typeLabel(t),
    address: address(t),
    lat: pos.lat,
    lng: pos.lng,
    phone: t.phone || t['contact:phone'] || null,
    website: t.website || t['contact:website'] || null,
    mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${name}, ${address(t) || `${config.name}, ${config.city}`}`,
    )}`,
    rating: null,
    ratingCount: null,
    priceLevel: null,
    hours: parseOsmOpeningHours(t.opening_hours),
    hoursText: null,
    hoursRaw: t.opening_hours || null,
    description: t.description || null,
    photo: null,
    photoCredit: null,
    tags: [...new Set(tags)].slice(0, 6),
  });
}

writePlaces(config, places, 'osm', 'Data © OpenStreetMap contributors (ODbL)');
