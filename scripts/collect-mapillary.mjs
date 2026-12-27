// Place photos: street-level facade shots from Mapillary (free, CC BY-SA 4.0), for places
// without a photo from their own website (collect-websites).
//
//   1. put MAPILLARY_TOKEN=MLY|... into .env
//      (mapillary.com → Dashboard → Developers → your app → "Access Token")
//   2. npm run collect:mapillary                       places that have no Mapillary photo yet
//      npm run collect:mapillary -- --refresh          re-pick every place (e.g. after tuning the scoring)
//      npm run collect:mapillary -- --only=<id>,<id>   re-pick just these places
//      npm run photo:reject -- <id> [<id>…]            "this photo is bad": blocklist the current image
//                                                      of these places and pick the next best one
//
// Run it after collect:osm (it rewrites places.json).
// Places where nothing suitable is found get no photo (the site shows a placeholder);
// photo files no longer referenced by places.json are deleted at the end.
//
// How a photo is chosen:
//   1. geometry — images taken 6–40 m away whose camera points at the place; scored by angle,
//      distance, age, Mapillary's quality_score, daylight, and side-looking vs dashcam camera;
//   2. content — for the best few, Mapillary's own segmentation (detections) is checked:
//      a truck/car/bus or the recording car's bonnet in front, mostly sky or trees → worse;
//      building facade and shop signs → better.
// Places with a photo from their own website (collect-websites) are skipped — that photo wins.
// Rejected images live in content/photo-rejects.json ({ placeId: [imageId, …] }) and are never picked again.
// Photos → public/photos/<id>-mly.webp.
import fs from 'fs';
import path from 'path';
import { CONTENT_DIR, DATA_FILE, PHOTO_DIR, distanceMeters, isWebsitePhoto, loadConfig, loadEnv, readJsonc, sleep } from './lib.mjs';
import { coverage } from './mvt-area.mjs';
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

const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const argList = (name) =>
  args
    .filter((a) => a.startsWith(`--${name}=`))
    .flatMap((a) => a.slice(name.length + 3).split(','))
    .filter(Boolean);
const only = new Set(argList('only'));
const rejectMode = args.includes('--reject');
const rejectIds = rejectMode ? args.filter((a) => !a.startsWith('--')) : [];

const SEARCH_RADIUS = 40; // m
const MIN_DIST = 6; // m — closer shots are usually blurry close-ups
const MAX_ANGLE = 35; // ° between camera heading and the direction to the place
const CHECK_TOP = 6; // how many best geometric candidates get a content check
const FIELDS =
  'id,sequence,captured_at,compass_angle,computed_compass_angle,computed_geometry,geometry,is_pano,quality_score,thumb_1024_url,creator';
const REJECTS_FILE = path.join(CONTENT_DIR, 'photo-rejects.json');
const { timeZone = 'UTC' } = loadConfig();

const isMapillary = (p) => p.photoCredit?.some((c) => c.url?.includes('mapillary.com'));
const currentImageId = (p) => p.photoCredit?.map((c) => c.url?.match(/pKey=(\d+)/)?.[1]).find(Boolean);

// ---------- rejects ----------
const rejects = readJsonc(REJECTS_FILE, {});
const rejected = (placeId, imageId) => (rejects[placeId] || []).includes(String(imageId));

// ---------- geometry ----------
function bearing(from, to) {
  const toRad = (d) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(to.lng - from.lng)) * Math.cos(toRad(to.lat));
  const x =
    Math.cos(toRad(from.lat)) * Math.sin(toRad(to.lat)) -
    Math.sin(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.cos(toRad(to.lng - from.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

async function api(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `OAuth ${TOKEN}` }, signal: AbortSignal.timeout(30_000) }).catch(
      () => null,
    );
    if (res?.ok) return (await res.json()).data || [];
    if (res && (res.status === 401 || res.status === 403)) throw new Error(`Mapillary ${res.status}: check MAPILLARY_TOKEN`);
    await sleep(2000 * 2 ** attempt);
  }
  return null;
}

async function images(place) {
  const dLat = SEARCH_RADIUS / 111_320;
  const dLng = SEARCH_RADIUS / (111_320 * Math.cos((place.lat * Math.PI) / 180));
  const bbox = [place.lng - dLng, place.lat - dLat, place.lng + dLng, place.lat + dLat].map((n) => n.toFixed(6)).join(',');
  return (await api(`https://graph.mapillary.com/images?fields=${FIELDS}&bbox=${bbox}&limit=500`)) || [];
}

const position = (img) => {
  const [lng, lat] = (img.computed_geometry || img.geometry)?.coordinates || [];
  return lng == null ? null : { lat, lng };
};

/** Travel direction of each image, from its neighbours in the same sequence (capture order). */
function motionDirections(list) {
  const bySeq = new Map();
  for (const img of list) if (img.sequence && position(img)) bySeq.set(img.sequence, [...(bySeq.get(img.sequence) || []), img]);
  const dir = new Map();
  for (const seq of bySeq.values()) {
    seq.sort((a, b) => a.captured_at - b.captured_at);
    for (let i = 0; i < seq.length; i++) {
      const a = position(seq[Math.max(0, i - 1)]);
      const b = position(seq[Math.min(seq.length - 1, i + 1)]);
      if (distanceMeters(a, b) > 1) dir.set(seq[i].id, bearing(a, b));
    }
  }
  return dir;
}

const hourFormat = new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hourCycle: 'h23' });
const localHour = (ms) => Number(hourFormat.format(new Date(ms)));

/** All usable images, best first (lower score = better). */
function candidates(place, list) {
  const now = Date.now();
  const motion = motionDirections(list);
  const out = [];
  for (const img of list) {
    if (img.is_pano || !img.thumb_1024_url || rejected(place.id, img.id)) continue;
    const cam = position(img);
    if (!cam) continue;
    const dist = distanceMeters(cam, place);
    if (dist < MIN_DIST || dist > SEARCH_RADIUS) continue;
    const heading = img.computed_compass_angle ?? img.compass_angle;
    if (heading == null) continue;
    const angle = angleDiff(heading, bearing(cam, place));
    if (angle > MAX_ANGLE) continue;
    const years = (now - img.captured_at) / (365 * 24 * 3600 * 1000);
    // looking straight at it, ~15 m away, recent
    let score = angle / MAX_ANGLE + Math.abs(dist - 15) / 25 + Math.min(years, 10) * 0.1;
    // Mapillary's own image quality estimate (0…1, sharpness/exposure); unknown → neutral
    score += (0.5 - (img.quality_score ?? 0.5)) * 1.2;
    // dark: night shots are blurry and the shop is closed
    const hour = localHour(img.captured_at);
    if (hour >= 20 || hour < 6) score += 0.8;
    // camera looking along the direction of travel (dashcam) shows the street, not the facade
    const travel = motion.get(img.id);
    if (travel != null) {
      const side = angleDiff(heading, travel); // ~90° = side-looking camera
      if (side < 40 || side > 140) score += 1.5;
    }
    out.push({ img, score, dist, angle });
  }
  return out.sort((a, b) => a.score - b.score);
}

// ---------- content (Mapillary segmentation) ----------
async function contentScore(imageId) {
  const dets = await api(`https://graph.mapillary.com/${imageId}/detections?fields=value,geometry`);
  if (!dets) return { score: 0, note: 'no detections' };
  const share = {};
  for (const d of dets) share[d.value] = (share[d.value] || 0) + coverage(d.geometry);
  const sum = (test) => Object.entries(share).reduce((s, [k, v]) => (test(k) ? s + v : s), 0);
  const vehicles = sum((k) => k.startsWith('object--vehicle--'));
  const ego = sum((k) => k === 'void--ego-vehicle');
  const sky = sum((k) => k === 'nature--sky');
  const green = sum((k) => k === 'nature--vegetation');
  const building = sum((k) => k === 'construction--structure--building');
  const shopSign = sum((k) => k === 'object--sign--store');
  const ground = sum((k) => /^construction--flat--(road|sidewalk|crosswalk|parking|driveway|bike-lane|service-lane)/.test(k) || k.startsWith('marking--'));

  let score = 0;
  score += vehicles * 4; // a parked van in front of the shop is the #1 problem
  score += ego * 3; // the recording car's bonnet / interior
  score += Math.max(0, sky - 0.3) * 3; // looking up / over the street
  score += Math.max(0, green - 0.35) * 2.5; // a tree instead of the facade
  score += Math.max(0, ground - 0.25) * 2.5; // looking down the street: mostly asphalt
  score -= Math.min(building, 0.6) * 1.5; // facade visible
  score -= Math.min(shopSign * 20, 1) * 0.6; // a shop sign (even small) is a strong hint we see the shop
  const pct = (v) => `${Math.round(v * 100)}%`;
  return { score, note: `veh ${pct(vehicles)} ego ${pct(ego)} sky ${pct(sky)} green ${pct(green)} ground ${pct(ground)} bld ${pct(building)} sign ${pct(shopSign)}` };
}

async function pick(place, list) {
  const top = candidates(place, list).slice(0, CHECK_TOP);
  let best = null;
  for (const c of top) {
    const content = await contentScore(c.img.id);
    const total = c.score + content.score;
    if (process.env.DEBUG_PHOTOS) console.log(`    ${c.img.id} geo ${c.score.toFixed(2)} content ${content.score.toFixed(2)} | ${content.note}`);
    if (!best || total < best.total) best = { ...c, total, note: content.note };
    await sleep(80);
  }
  return best;
}

// ---------- run ----------
const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));

if (rejectMode) {
  if (!rejectIds.length) {
    console.error('Usage: npm run photo:reject -- <placeId> [<placeId>…]');
    process.exit(1);
  }
  for (const id of rejectIds) {
    const place = data.places.find((p) => p.id === id);
    if (!place) {
      console.error(`Unknown place id: ${id}`);
      process.exit(1);
    }
    // website photo → never take one from that website again; Mapillary photo → blocklist that image
    const img = isWebsitePhoto(place) ? 'web' : currentImageId(place);
    if (img && !rejected(id, img)) rejects[id] = [...(rejects[id] || []), img];
    if (img === 'web') {
      place.photo = null;
      place.photoCredit = null;
    }
    only.add(id);
  }
  fs.writeFileSync(REJECTS_FILE, `${JSON.stringify(rejects, null, 2)}\n`);
  console.log(`Blocklisted the current photo of ${rejectIds.length} place(s) in content/photo-rejects.json.`);
}

const todo = data.places.filter(
  (p) => !isWebsitePhoto(p) && (only.size ? only.has(p.id) : refresh || !isMapillary(p) || rejected(p.id, currentImageId(p))),
);
console.log(`Looking for Mapillary photos for ${todo.length} of ${data.places.length} places…`);

fs.mkdirSync(PHOTO_DIR, { recursive: true });
let found = 0;
let done = 0;
const verbose = only.size > 0;
for (const place of todo) {
  try {
    const best = await pick(place, await images(place));
    if (best) {
      const id = `${place.id}-mly`;
      const res = await fetch(best.img.thumb_1024_url, { signal: AbortSignal.timeout(30_000) });
      if (res.ok) {
        place.photo = await saveWebp(id, Buffer.from(await res.arrayBuffer()));
        const author = best.img.creator?.username || 'Mapillary contributor';
        place.photoCredit = [
          { name: `${author} / Mapillary, CC BY-SA 4.0`, url: `https://www.mapillary.com/app/?pKey=${best.img.id}&focus=photo` },
        ];
        found++;
        if (verbose) console.log(`  ${place.name}: ${best.img.id} (${Math.round(best.dist)} m, ${Math.round(best.angle)}°, ${best.note})`);
      }
    } else if (!isMapillary(place) || rejected(place.id, currentImageId(place))) {
      place.photo = null;
      place.photoCredit = null;
      if (verbose) console.log(`  ${place.name}: nothing suitable — placeholder`);
    }
  } catch (e) {
    if (/MAPILLARY_TOKEN/.test(e.message)) throw e;
    console.warn(`  ${place.name}: ${e.message}`);
  }
  if (++done % 25 === 0) console.log(`  ${done}/${todo.length} checked, ${found} photos`);
  await sleep(150);
}

// Only Mapillary and website photos are kept (own photos come from content/ via prepare).
for (const p of data.places) {
  if (p.photo && !isMapillary(p) && !isWebsitePhoto(p)) {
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
for (const f of fs.readdirSync(PHOTO_DIR, { withFileTypes: true })) {
  // sub-folders (photos/custom — own photos from content/photos) are not ours to clean
  if (f.isFile() && !keep.has(f.name)) {
    fs.unlinkSync(path.join(PHOTO_DIR, f.name));
    removed++;
  }
}
if (removed) console.log(`Deleted ${removed} unused photo files.`);

const withPhoto = data.places.filter((p) => p.photo).length;
console.log(`\nMapillary photos added: ${found}. Places with a photo: ${withPhoto}/${data.places.length}`);
