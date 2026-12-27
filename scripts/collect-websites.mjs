// Place photos from the places' own websites: the image the site itself offers for link previews
// (<meta property="og:image">, twitter:image or Schema.org "image"). No key needed.
//
//   npm run collect:websites               places with a website and no website photo yet
//   npm run collect:websites -- --refresh  check every website again
//   npm run collect:websites -- --only=<id>,<id>
//
// Run after collect:osm and before collect:mapillary: a website photo wins over a Mapillary photo,
// Mapillary fills the places that have no (usable) website image.
// Filters: robots.txt is respected; logos, icons, banners and flat graphics are skipped
// (min 400×250 px, aspect 0.6–2.4, enough detail). Credit "<domain>" links to the website.
// A bad picture: `npm run photo:reject -- <id>` (the place then gets a Mapillary photo instead).
// Photos → public/photos/<id>-web.webp.
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { CONTENT_DIR, DATA_FILE, PHOTO_DIR, isWebsitePhoto, readJsonc, sleep } from './lib.mjs';
import { saveWebp } from './photos.mjs';

const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const only = new Set(args.filter((a) => a.startsWith('--only=')).flatMap((a) => a.slice(7).split(',')));
const UA = 'Mozilla/5.0 (compatible; DistrictDirectoryBot/1.0; link preview)';
const BOT = 'DistrictDirectoryBot';
const REJECTS_FILE = path.join(CONTENT_DIR, 'photo-rejects.json');
const rejects = readJsonc(REJECTS_FILE, {});

async function get(url, accept) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: accept },
    redirect: 'follow',
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`${res.status}`);
  return res;
}

/** Minimal robots.txt check: rules of the "*" (or our) group, longest matching prefix wins. */
const robotsCache = new Map();
async function allowed(url) {
  const { origin, pathname } = new URL(url);
  if (!robotsCache.has(origin)) {
    let rules = [];
    try {
      const txt = await (await get(`${origin}/robots.txt`, 'text/plain')).text();
      let active = false;
      let lastWasAgent = false;
      for (const raw of txt.split(/\r?\n/)) {
        const line = raw.replace(/#.*/, '').trim();
        const [k, ...rest] = line.split(':');
        const v = rest.join(':').trim();
        if (!k) continue;
        const key = k.toLowerCase();
        if (key === 'user-agent') {
          if (!lastWasAgent) active = false;
          if (v === '*' || v.toLowerCase().includes(BOT.toLowerCase())) active = true;
          lastWasAgent = true;
          continue;
        }
        lastWasAgent = false;
        if (active && (key === 'allow' || key === 'disallow') && v) rules.push({ allow: key === 'allow', prefix: v.replace(/\*.*$/, '') });
      }
    } catch {
      rules = []; // no robots.txt → allowed
    }
    robotsCache.set(origin, rules);
  }
  let best = null;
  for (const r of robotsCache.get(origin)) if (pathname.startsWith(r.prefix) && (!best || r.prefix.length > best.prefix.length)) best = r;
  return !best || best.allow;
}

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#x2F;/gi, '/').replace(/&#47;/g, '/').replace(/&quot;/g, '"');

function imageUrls(html, base) {
  const urls = [];
  const head = html.slice(0, 300_000);
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const name = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    const content = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1];
    if (content && ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src'].includes(name)) urls.push(content);
  }
  for (const m of head.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    for (const im of m[1].matchAll(/"image"\s*:\s*(?:\[\s*)?(?:\{[^}]*?"url"\s*:\s*)?"([^"]+)"/g)) urls.push(im[1]);
  }
  const out = [];
  for (const u of urls) {
    try {
      const abs = new URL(decode(u.trim()), base).href;
      if (/^https?:/.test(abs) && !/\.(svg|ico)(\?|$)/i.test(abs) && !/logo|favicon|icon|placeholder|default/i.test(abs) && !out.includes(abs)) out.push(abs);
    } catch {
      /* bad url */
    }
  }
  return out;
}

/** Real photo, not a logo/icon/banner/flat graphic. */
async function usable(buf) {
  const img = sharp(buf);
  const { width = 0, height = 0, pages = 1 } = await img.metadata();
  if (width < 400 || height < 250 || pages > 1) return false;
  const ratio = width / height;
  if (ratio < 0.6 || ratio > 2.4) return false;
  const { entropy, channels } = await img.stats();
  const spread = channels.slice(0, 3).reduce((s, c) => s + c.stdev, 0) / 3;
  return entropy > 6 && spread > 35; // logos / text on a flat background have little detail
}

async function pickFromWebsite(place) {
  const site = place.website.startsWith('http') ? place.website : `https://${place.website}`;
  if (!(await allowed(site))) return { skip: 'robots.txt' };
  const res = await get(site, 'text/html');
  const html = await res.text();
  for (const url of imageUrls(html, res.url).slice(0, 4)) {
    try {
      if (!(await allowed(url))) continue;
      const buf = Buffer.from(await (await get(url, 'image/*')).arrayBuffer());
      if (await usable(buf)) return { buf, url };
    } catch {
      /* next */
    }
  }
  return { skip: 'no usable image' };
}

const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
const todo = data.places.filter(
  (p) => p.website && !(rejects[p.id] || []).includes('web') && (only.size ? only.has(p.id) : refresh || !isWebsitePhoto(p)),
);
console.log(`Checking ${todo.length} websites for a preview image…`);
fs.mkdirSync(PHOTO_DIR, { recursive: true });

let found = 0;
let done = 0;
const queue = [...todo];
async function worker() {
  for (let place = queue.shift(); place; place = queue.shift()) {
    try {
      const r = await pickFromWebsite(place);
      if (r.buf) {
        place.photo = await saveWebp(`${place.id}-web`, r.buf);
        const host = new URL(place.website.startsWith('http') ? place.website : `https://${place.website}`).hostname.replace(/^www\./, '');
        place.photoCredit = [{ name: host, url: place.website }];
        found++;
        if (only.size) console.log(`  ${place.name}: ${r.url}`);
      } else if (only.size) console.log(`  ${place.name}: ${r.skip}`);
    } catch (e) {
      if (only.size) console.log(`  ${place.name}: ${e.message}`);
    }
    if (++done % 25 === 0) console.log(`  ${done}/${todo.length} checked, ${found} photos`);
    await sleep(200);
  }
}
await Promise.all(Array.from({ length: 4 }, worker));

// a website photo that is gone (rejected) → drop it, Mapillary will fill the place
for (const p of data.places) {
  if (isWebsitePhoto(p) && (rejects[p.id] || []).includes('web')) {
    p.photo = null;
    p.photoCredit = null;
  }
}
fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
console.log(`\nWebsite photos added: ${found}. Places with a website photo: ${data.places.filter(isWebsitePhoto).length}`);
