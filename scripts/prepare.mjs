// Builds everything the site needs from the collected data + hand-edited content. Runs automatically
// from vite.config.js before `npm run dev` / `npm run build` (and again in dev when content/ changes).
//
//   src/data/places.json      raw data from the collectors (OpenStreetMap + Mapillary) — not edited by hand
//   content/site.config.json  district settings (name, centre, radius, site URL…)
//   content/places.json       manual edits, hidden places, added places, TOP places
//   content/photos/           own photos (any JPG/PNG/WebP), referenced from content/places.json
//
// Output (all generated, git-ignored):
//   src/data/site-data.json   final data the browser code imports
//   src/place/<slug>/index.html  one static page per place, from src/layouts/place.hbs
//   public/photos/custom/     own photos converted to WebP (2 sizes)
//   public/sitemap.xml, public/robots.txt
import fs from 'fs';
import path from 'path';
import Handlebars from 'handlebars';
import { fileURLToPath } from 'url';
import {
  CATEGORY_LIST,
  CONTENT_DIR,
  DATA_FILE,
  PHOTO_DIR,
  ROOT,
  distanceMeters,
  parseOsmOpeningHours,
  readJsonc,
} from './lib.mjs';
import { saveWebp } from './photos.mjs';

const SRC = path.join(ROOT, 'src');
const OUT_DATA = path.join(SRC, 'data', 'site-data.json');
const PAGES_DIR = path.join(SRC, 'place');
const LAYOUT = path.join(SRC, 'layouts', 'place.hbs');
const PARTIALS_DIR = path.join(SRC, 'templates');
const CUSTOM_PHOTO_DIR = path.join(PHOTO_DIR, 'custom');
const NEARBY = 6;

const EDITABLE = [
  'name', 'type', 'category', 'description', 'address', 'phone', 'website',
  'lat', 'lng', 'tags', 'photo', 'photoCredit', 'hours', 'slug',
];

const readJson = readJsonc; // content files may contain comments
const isMeta = (key) => key.startsWith('_');

/** "Café Günther & Co." → "cafe-gunther-co" */
export function slugify(s) {
  return String(s)
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '') || 'place';
}

const walkLabel = (m) => (m < 60 ? 'On the square' : `${Math.max(1, Math.round(m / 80))} min walk`);

// ------------------------------------------------------------------ merging

/** Applies one edit (fields from content/places.json) to a place. Returns warnings. */
function applyEdit(place, edit, ctx) {
  const warnings = [];
  for (const [key, value] of Object.entries(edit)) {
    if (isMeta(key) || key === 'hidden' || key === 'id') continue;
    if (!EDITABLE.includes(key)) {
      warnings.push(`unknown field "${key}"`);
      continue;
    }
    if (key === 'hours') {
      // OSM opening_hours syntax, e.g. "Mo-Fr 08:00-18:00; Sa 09:00-14:00"
      place.hoursRaw = value || null;
      place.hours = parseOsmOpeningHours(value);
      place.hoursText = null;
      if (value && !place.hours) warnings.push(`couldn't read hours "${value}" — shown as text`);
    } else if (key === 'photo') {
      ctx.photos.push({ place, file: value });
    } else if (key === 'photoCredit') {
      place.photoCredit = !value
        ? null
        : typeof value === 'string'
          ? [{ name: value, url: '' }]
          : [].concat(value).map((c) => ({ name: c.name || '', url: c.url || '' }));
    } else if (key === 'category' && !ctx.categories.has(value)) {
      warnings.push(`unknown category "${value}" (use: ${[...ctx.categories].join(', ')})`);
    } else {
      place[key] = value;
    }
  }
  return warnings;
}

/** Own photo from content/photos → public/photos/custom/<name>.webp (+ -sm). Re-converted only when changed. */
async function convertPhoto(file) {
  const src = path.join(CONTENT_DIR, 'photos', file);
  if (!fs.existsSync(src)) return null;
  const name = slugify(path.basename(file, path.extname(file)));
  const out = path.join(CUSTOM_PHOTO_DIR, `${name}.webp`);
  if (!fs.existsSync(out) || fs.statSync(out).mtimeMs < fs.statSync(src).mtimeMs) {
    fs.mkdirSync(CUSTOM_PHOTO_DIR, { recursive: true });
    await saveWebp(`custom/${name}`, fs.readFileSync(src));
  }
  return `photos/custom/${name}.webp`;
}

/** Removes "{{" so place texts can never be read as template syntax by the Handlebars plugin. */
const defuse = (v) =>
  typeof v === 'string' ? v.replace(/\{\{|\}\}/g, (m) => m.split('').join(' ')) : Array.isArray(v) ? v.map(defuse) : v;

async function buildData(site, raw, content, log) {
  const categories = new Set(CATEGORY_LIST.map((c) => c.key));
  const ctx = { photos: [], categories };
  const edits = Object.entries(content.edits || {}).filter(([id]) => !isMeta(id));
  const rawIds = new Set(raw.places.map((p) => p.id));

  let places = raw.places.map((p) => ({ ...p }));
  const byId = new Map(places.map((p) => [p.id, p]));

  // Hand-added places (sights, places missing on OpenStreetMap…)
  for (const add of (content.added || []).filter((a) => !isMeta(a.id || ''))) {
    const missing = ['id', 'name', 'category', 'lat', 'lng'].filter((k) => add[k] == null);
    if (missing.length) {
      log.warn(`content/places.json → added: "${add.name || add.id || '?'}" is missing ${missing.join(', ')} — skipped`);
      continue;
    }
    if (byId.has(add.id)) {
      log.warn(`content/places.json → added: id "${add.id}" already exists — skipped`);
      continue;
    }
    const place = {
      id: add.id, source: 'manual', name: add.name, category: add.category, type: '', address: null,
      lat: add.lat, lng: add.lng, phone: null, website: null, mapsUrl: null, hours: null, hoursText: null,
      hoursRaw: null, description: null, photo: null, photoCredit: null, tags: [], manual: true,
    };
    applyEdit(place, add, ctx).forEach((w) => log.warn(`added "${add.name}": ${w}`));
    places.push(place);
    byId.set(place.id, place);
  }

  // Edits + hidden places
  const hidden = new Set();
  for (const [id, edit] of edits) {
    const place = byId.get(id);
    if (!place) {
      if (!rawIds.has(id)) log.warn(`content/places.json → edits: "${id}" no longer exists in the data (closed or removed on OpenStreetMap)`);
      continue;
    }
    if (edit.hidden) hidden.add(id);
    applyEdit(place, edit, ctx).forEach((w) => log.warn(`edit "${id}": ${w}`));
  }

  // Own photos
  for (const { place, file } of ctx.photos) {
    if (!file) {
      place.photo = null;
      place.photoCredit = null;
      continue;
    }
    const photo = await convertPhoto(file);
    if (photo) {
      place.photo = photo;
      if (!edits.some(([id, e]) => id === place.id && e.photoCredit) && !place.manual) place.photoCredit = null;
    } else log.warn(`photo "${file}" (${place.name}) not found in content/photos`);
  }

  // Radius: shrinking it in site.config.json takes effect at once; growing it needs `npm run collect:osm`.
  places = places.filter((p) => {
    if (hidden.has(p.id)) return false;
    if (!ctx.categories.has(p.category)) return false; // category removed from categories.json
    p.distance = Math.round(distanceMeters(site.center, p));
    return p.manual || p.distance <= site.radiusMeters;
  });

  // The page and cards already write "Photo:" before the credit — don't repeat it.
  for (const p of places) {
    p.photoCredit?.forEach((c) => (c.name = c.name.replace(/^\s*(photo|foto)\s*:\s*/i, '')));
  }

  // Slugs: stable, unique. An edit can pin one ("slug": "…").
  const used = new Set();
  const sorted = [...places].sort((a, b) => Number(!b.slug) - Number(!a.slug) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  for (const p of sorted) {
    const base = slugify(p.slug || p.name);
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    p.slug = slug;
  }

  places = places.map((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, defuse(v)])));
  places.sort((a, b) => a.name.localeCompare(b.name));

  const featured = (content.featured || []).filter((f) => !isMeta(f));
  return {
    area: {
      slug: site.slug, name: site.name, city: site.city, country: site.country, timeZone: site.timeZone,
      center: site.center, radiusMeters: site.radiusMeters,
    },
    attribution: raw.attribution,
    collectedAt: raw.collectedAt,
    featured,
    places,
  };
}

// -------------------------------------------------------------------- pages

const SCHEMA_TYPE = {
  eat: 'Restaurant', cafe: 'CafeOrCoffeeShop', drink: 'BarOrPub', shop: 'Store',
  health: 'HealthAndBeautyBusiness', services: 'LocalBusiness', culture: 'Place', stay: 'LodgingBusiness',
};

const absolute = (site, rel) => `${site.siteUrl.replace(/\/$/, '')}/${rel.replace(/^\//, '')}`;
const hostname = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

function nearbyIds(place, places) {
  const others = places
    .filter((p) => p.id !== place.id)
    .map((p) => ({ p, d: distanceMeters(place, p) }))
    .sort((a, b) => a.d - b.d);
  const same = others.filter((o) => o.p.category === place.category).slice(0, NEARBY / 2);
  const rest = others.filter((o) => !same.includes(o)).slice(0, NEARBY - same.length);
  return [...same, ...rest].sort((a, b) => a.d - b.d).map((o) => o.p.id);
}

function pageContext(site, place, data, catMap) {
  const cat = catMap[place.category];
  const url = absolute(site, `place/${place.slug}/`);
  const metaDescription =
    (place.description && place.description.slice(0, 155)) ||
    `${place.name}${place.type ? ` — ${place.type}` : ''} near ${site.name}, ${site.city}. Address, opening hours, contacts and map.`;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': SCHEMA_TYPE[place.category] || 'LocalBusiness',
    name: place.name,
    url,
    geo: { '@type': 'GeoCoordinates', latitude: place.lat, longitude: place.lng },
    ...(place.address && { address: { '@type': 'PostalAddress', streetAddress: place.address, addressCountry: site.country } }),
    ...(place.phone && { telephone: place.phone }),
    ...(place.website && { sameAs: place.website }),
    ...(place.hoursRaw && place.hours && { openingHours: place.hoursRaw }),
    ...(place.photo && { image: absolute(site, place.photo) }),
    ...(place.description && { description: place.description }),
  };
  return {
    site,
    place,
    cat: { ...cat, icon: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${cat.icon}</svg>` },
    url,
    metaDescription,
    ogImage: place.photo ? absolute(site, place.photo) : null,
    photoSm: place.photo?.endsWith('.webp') ? place.photo.replace(/\.webp$/, '-sm.webp') : null,
    initials: place.name.replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase(),
    walk: place.distance < 60 ? `On ${site.name}` : `${walkLabel(place.distance)} from ${site.name}`,
    phoneHref: place.phone ? place.phone.replace(/[^\d+]/g, '') : null,
    websiteLabel: place.website ? hostname(place.website) : null,
    directions,
    nearby: nearbyIds(place, data.places).join(','),
    hoursText: place.hoursRaw ? place.hoursRaw.replace(/"/g, '') : null,
    // JSON inside <script>: escape "<" so a text can't close the tag
    jsonLd: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
  };
}

function writeIfChanged(file, content) {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === content) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return true;
}

function buildPages(site, data) {
  const hbs = Handlebars.create();
  for (const f of fs.readdirSync(PARTIALS_DIR).filter((f) => f.endsWith('.html'))) {
    hbs.registerPartial(path.basename(f, '.html'), fs.readFileSync(path.join(PARTIALS_DIR, f), 'utf8'));
  }
  const template = hbs.compile(fs.readFileSync(LAYOUT, 'utf8'));
  const catMap = Object.fromEntries(CATEGORY_LIST.map((c) => [c.key, c]));

  const keep = new Set();
  let written = 0;
  for (const place of data.places) {
    keep.add(place.slug);
    const html = template(pageContext(site, place, data, catMap));
    if (writeIfChanged(path.join(PAGES_DIR, place.slug, 'index.html'), html)) written++;
  }
  // pages of places that are gone
  let removed = 0;
  if (fs.existsSync(PAGES_DIR)) {
    for (const dir of fs.readdirSync(PAGES_DIR)) {
      if (!keep.has(dir)) {
        fs.rmSync(path.join(PAGES_DIR, dir), { recursive: true, force: true });
        removed++;
      }
    }
  }
  return { written, removed };
}

function buildSitemap(site, data) {
  const pages = fs
    .readdirSync(SRC)
    .filter((f) => f.endsWith('.html') && !f.startsWith('zz-'))
    .map((f) => (f === 'index.html' ? '' : f));
  const urls = [...pages, ...data.places.map((p) => `place/${p.slug}/`)];
  const lastmod = (data.collectedAt || new Date().toISOString()).slice(0, 10);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${absolute(site, u)}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}
</urlset>
`;
  writeIfChanged(path.join(ROOT, 'public', 'sitemap.xml'), xml);
  writeIfChanged(path.join(ROOT, 'public', 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${absolute(site, 'sitemap.xml')}\n`);
}

// --------------------------------------------------------------------- main

export function loadSite() {
  const site = readJson(path.join(CONTENT_DIR, 'site.config.json'));
  // ads.on → templates render the ad slots (real AdSense when client is set, grey boxes when showPlaceholders)
  site.ads = { client: '', showPlaceholders: false, slots: {}, ...site.ads };
  site.ads.on = Boolean(site.ads.client || site.ads.showPlaceholders);
  return site;
}

/** public/ads.txt — required by AdSense; written only when a publisher id is set. */
function buildAdsTxt(site) {
  const file = path.join(ROOT, 'public', 'ads.txt');
  const pub = site.ads.client.replace(/^ca-/, '');
  if (pub) writeIfChanged(file, `google.com, ${pub}, DIRECT, f08c47fec0942fa0\n`);
  else if (fs.existsSync(file)) fs.unlinkSync(file);
}

export async function prepare({ quiet = false } = {}) {
  const started = Date.now();
  const log = { warn: (m) => console.warn(`[prepare] ⚠ ${m}`), info: (m) => !quiet && console.log(`[prepare] ${m}`) };
  const site = loadSite();
  const raw = readJson(DATA_FILE, { places: [], attribution: '', collectedAt: null });
  const content = readJson(path.join(CONTENT_DIR, 'places.json'), {});

  const data = await buildData(site, raw, content, log);
  writeIfChanged(OUT_DATA, JSON.stringify(data));
  const { written, removed } = buildPages(site, data);
  buildSitemap(site, data);
  buildAdsTxt(site);

  log.info(
    `${data.places.length} places → ${written} page(s) updated${removed ? `, ${removed} removed` : ''} (${Date.now() - started} ms)`,
  );
  return data;
}

// `node scripts/prepare.mjs`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await prepare();
}
