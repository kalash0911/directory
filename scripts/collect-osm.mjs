// Collects named businesses/services in the configured area from OpenStreetMap
// (Overpass API). Free, no key needed: npm run collect:osm
import {
  CATEGORIES,
  categoryFromOsm,
  distanceMeters,
  loadConfig,
  parseOsmOpeningHours,
  previousPlaces,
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
const before = previousPlaces();
const seen = new Set();
const places = [];

for (const el of data.elements) {
  const t = el.tags || {};
  if (SKIP_AMENITY.has(t.amenity) && !t.shop) continue;
  if (t.tourism === 'artwork' || t.shop === 'erotic' || t.shop === 'vending_machine') continue;
  const category = categoryFromOsm(t);
  if (!category || !CATEGORIES.includes(category)) continue; // categories not in categories.json are not listed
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
  const id = `osm-${el.type}-${el.id}`;
  const old = before.get(id);
  places.push({
    id,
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
    hours: parseOsmOpeningHours(t.opening_hours),
    hoursText: null,
    hoursRaw: t.opening_hours || null,
    description: t.description || null,
    // keep the photo found last time (collect:mapillary only looks for places without one)
    photo: old?.photo ?? null,
    photoCredit: old?.photoCredit ?? null,
    tags: [...new Set(tags)].slice(0, 6),
  });
}

// Safety net for the automatic monthly run: an Overpass hiccup can return a partial result,
// which would wipe half the site. Refuse big drops unless --force.
if (before.size >= 20 && places.length < before.size * 0.7 && !process.argv.includes('--force')) {
  console.error(`Only ${places.length} places found (was ${before.size}) — looks like an incomplete answer from Overpass.\n` +
    'Nothing saved. Re-run later, or use --force if the drop is real (e.g. after making the radius smaller).');
  process.exit(1);
}

// Places that vanished from OpenStreetMap are simply not in the new list; report the changes.
const now = new Set(places.map((p) => p.id));
const gone = [...before.values()].filter((p) => !now.has(p.id));
const added = places.filter((p) => !before.has(p.id));
if (before.size) console.log(`Changes since last run: +${added.length} new, -${gone.length} gone`);
gone.slice(0, 20).forEach((p) => console.log(`  - ${p.name}`));
added.slice(0, 20).forEach((p) => console.log(`  + ${p.name}`));

writePlaces(config, places, 'osm', 'Data © OpenStreetMap contributors (ODbL)');
