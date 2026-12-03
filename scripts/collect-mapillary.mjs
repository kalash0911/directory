// Place photos: street-level facade shots from Mapillary (free, CC BY-SA 4.0) — the only photo source.
//
//   1. put MAPILLARY_TOKEN=MLY|... into .env
//      (mapillary.com → Dashboard → Developers → your app → "Access Token")
//   2. npm run collect:mapillary              places that have no Mapillary photo yet
//      npm run collect:mapillary -- --refresh re-pick every place (e.g. after tuning the scoring)
//
// Run it after collect:osm (it rewrites places.json).
// Places where nothing suitable is found get no photo (the site shows a placeholder);
// photo files no longer referenced by places.json are deleted at the end.
// For every place we look for images taken 6–40 m away whose camera points at the place,
// and pick the best by angle, distance and age. Photos → public/photos/<id>-mly.webp.
import fs from 'fs';
import path from 'path';
import { DATA_FILE, PHOTO_DIR, distanceMeters, loadEnv, sleep } from './lib.mjs';
import { saveWebp } from './photos.mjs';

loadEnv();
const TOKEN = process.env.MAPILLARY_TOKEN;
if (!TOKEN) {
  console.error(
    'Missing MAPILLARY_TOKEN. Get a free client token: mapillary.com → Dashboard → Developers → Register application,\n' +
      'then add MAPILLARY_TOKEN=MLY|... to .env (see .env.example).',
  );
  process.exit(1);
}

const refresh = process.argv.includes('--refresh');
const SEARCH_RADIUS = 40; // m
const MIN_DIST = 6; // m — closer shots are usually blurry close-ups
const MAX_ANGLE = 35; // ° between camera heading and the direction to the place
const FIELDS = 'id,sequence,captured_at,compass_angle,computed_compass_angle,computed_geometry,geometry,is_pano,thumb_1024_url,creator';

const isMapillary = (p) => p.photoCredit?.some((c) => c.url?.includes('mapillary.com'));

function bearing(from, to) {
  const toRad = (d) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(to.lng - from.lng)) * Math.cos(toRad(to.lat));
  const x =
    Math.cos(toRad(from.lat)) * Math.sin(toRad(to.lat)) -
    Math.sin(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.cos(toRad(to.lng - from.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

async function images(place) {
  const dLat = SEARCH_RADIUS / 111_320;
  const dLng = SEARCH_RADIUS / (111_320 * Math.cos((place.lat * Math.PI) / 180));
  const bbox = [place.lng - dLng, place.lat - dLat, place.lng + dLng, place.lat + dLat].map((n) => n.toFixed(6)).join(',');
  const url = `https://graph.mapillary.com/images?fields=${FIELDS}&bbox=${bbox}&limit=500`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `OAuth ${TOKEN}` } });
    if (res.ok) return (await res.json()).data || [];
    if (res.status === 401 || res.status === 403) throw new Error(`Mapillary ${res.status}: check MAPILLARY_TOKEN`);
    await sleep(2000 * 2 ** attempt);
  }
  return [];
}

/** Travel direction of each image, from its neighbours in the same sequence (capture order). */
function motionDirections(list) {
  const pos = (img) => {
    const [lng, lat] = (img.computed_geometry || img.geometry)?.coordinates || [];
    return lng == null ? null : { lat, lng };
  };
  const bySeq = new Map();
  for (const img of list) if (img.sequence && pos(img)) bySeq.set(img.sequence, [...(bySeq.get(img.sequence) || []), img]);
  const dir = new Map();
  for (const seq of bySeq.values()) {
    seq.sort((a, b) => a.captured_at - b.captured_at);
    for (let i = 0; i < seq.length; i++) {
      const a = seq[Math.max(0, i - 1)];
      const b = seq[Math.min(seq.length - 1, i + 1)];
      if (a !== b && distanceMeters(pos(a), pos(b)) > 1) dir.set(seq[i].id, bearing(pos(a), pos(b)));
    }
  }
  return dir;
}

function best(place, list) {
  const now = Date.now();
  const motion = motionDirections(list);
  let top = null;
  for (const img of list) {
    if (img.is_pano || !img.thumb_1024_url) continue;
    const [lng, lat] = (img.computed_geometry || img.geometry)?.coordinates || [];
    if (lng == null) continue;
    const cam = { lat, lng };
    const dist = distanceMeters(cam, place);
    if (dist < MIN_DIST || dist > SEARCH_RADIUS) continue;
    const heading = img.computed_compass_angle ?? img.compass_angle;
    if (heading == null) continue;
    const angle = angleDiff(heading, bearing(cam, place));
    if (angle > MAX_ANGLE) continue;
    const years = (now - img.captured_at) / (365 * 24 * 3600 * 1000);
    // lower is better: looking straight at it, ~15 m away, recent
    let score = angle / MAX_ANGLE + Math.abs(dist - 15) / 25 + Math.min(years, 10) * 0.1;
    // Camera looking along the direction of travel (dashcam) shows the street, not the facade → strong penalty.
    const travel = motion.get(img.id);
    if (travel != null) {
      const side = angleDiff(heading, travel); // ~90° = side-looking camera
      if (side < 40 || side > 140) score += 1.5;
    }
    if (!top || score < top.score) top = { img, score, dist, angle };
  }
  return top;
}

const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
const todo = data.places.filter((p) => refresh || !isMapillary(p));
console.log(`Looking for Mapillary photos for ${todo.length} of ${data.places.length} places…`);

fs.mkdirSync(PHOTO_DIR, { recursive: true });
let found = 0;
let done = 0;
for (const place of todo) {
  try {
    const pick = best(place, await images(place));
    if (pick) {
      const id = `${place.id}-mly`;
      const res = await fetch(pick.img.thumb_1024_url);
      if (res.ok) {
        place.photo = await saveWebp(id, Buffer.from(await res.arrayBuffer()));
        const author = pick.img.creator?.username || 'Mapillary contributor';
        place.photoCredit = [
          { name: `${author} / Mapillary, CC BY-SA 4.0`, url: `https://www.mapillary.com/app/?pKey=${pick.img.id}&focus=photo` },
        ];
        found++;
      }
    } else if (!isMapillary(place)) {
      place.photo = null;
      place.photoCredit = null;
    }
  } catch (e) {
    if (/MAPILLARY_TOKEN/.test(e.message)) throw e;
    console.warn(`  ${place.name}: ${e.message}`);
  }
  if (++done % 25 === 0) console.log(`  ${done}/${todo.length} checked, ${found} photos`);
  await sleep(150);
}

// Only Mapillary photos are kept (the only photo source).
for (const p of data.places) {
  if (p.photo && !isMapillary(p)) {
    p.photo = null;
    p.photoCredit = null;
  }
}
fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));

// Remove photo files nothing points to any more (old sources, re-picked places).
const keep = new Set();
for (const p of data.places) {
  if (!p.photo) continue;
  const base = path.basename(p.photo, '.webp');
  keep.add(`${base}.webp`).add(`${base}-sm.webp`);
}
let removed = 0;
for (const f of fs.readdirSync(PHOTO_DIR)) {
  if (!keep.has(f)) {
    fs.unlinkSync(path.join(PHOTO_DIR, f));
    removed++;
  }
}
if (removed) console.log(`Deleted ${removed} unused photo files.`);

const withPhoto = data.places.filter((p) => p.photo).length;
console.log(`\nMapillary photos added: ${found}. Places with a photo: ${withPhoto}/${data.places.length}`);
