// Shared data + rendering helpers used by every page.
// site-data.json = collected data + edits from content/places.json, built by scripts/prepare.mjs.
import rawData from '../data/site-data.json';
import { CATEGORIES, CATEGORY_MAP } from './categories';
import { openStatus } from './hours';
import type { CategoryKey, Dataset, Place } from './types';

export const data = rawData as unknown as Dataset;
export const { area } = data;
export const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/');

// ------------------------------------------------------------------ helpers

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector(sel) as T;

export const esc = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss');

export const walkLabel = (m: number) => (m < 60 ? 'On the square' : `${Math.max(1, Math.round(m / 80))} min walk`);

const initials = (name: string) =>
  name
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

export const photoUrl = (p: Place) => (p.photo ? `${BASE}${p.photo}` : null);

/** The place's own page (generated from src/layouts/place.hbs). */
export const placeUrl = (p: Place) => `${BASE}place/${p.slug}/`;

/** Link to a page of the site, e.g. pageUrl('places', { cat: 'eat' }). */
export const pageUrl = (page: string, params?: Record<string, string>, hash = '') =>
  `${BASE}${page === 'home' ? '' : `${page}.html`}${params ? `?${new URLSearchParams(params)}` : ''}${hash}`;

// ------------------------------------------------------------------ indexes

/** Search text + distance from the square, computed once. */
export const index = new Map(
  data.places.map((p) => [
    p.id,
    {
      text: normalize([p.name, p.type, p.address, p.tags.join(' '), CATEGORY_MAP[p.category]?.label].join(' ')),
      distance: p.distance,
    },
  ]),
);
export const byId = new Map(data.places.map((p) => [p.id, p]));

export const counts: Record<string, number> = {};
data.places.forEach((p) => (counts[p.category] = (counts[p.category] || 0) + 1));

/** Matches the search query against name, type, address, tags and category. */
export function matchesQuery(p: Place, query: string) {
  const terms = normalize(query.trim()).split(/\s+/).filter(Boolean);
  const text = index.get(p.id)!.text;
  return terms.every((t) => text.includes(t));
}

export const isOpenNow = (p: Place) => {
  const s = openStatus(p, area.timeZone).state;
  return s === 'open' || s === 'closing';
};

// TOP places from content/places.json → "featured" → place id : position in the list.
export const featuredRank = new Map<string, number>();
data.featured.forEach((entry, i) => {
  const key = entry.trim();
  const byName = data.places.filter((p) => p.name.toLowerCase() === key.toLowerCase());
  const place = byId.get(key) ?? (byName.length === 1 ? byName[0] : undefined);
  if (place) {
    if (!featuredRank.has(place.id)) featuredRank.set(place.id, i);
  } else if (import.meta.env.DEV) {
    console.warn(
      byName.length > 1
        ? `[featured] "${key}" matches ${byName.length} places — use one of these ids: ${byName.map((p) => p.id).join(', ')}`
        : `[featured] "${key}" doesn't match any place id or name`,
    );
  }
});
export const isFeatured = (p: Place) => featuredRank.has(p.id);

/** TOP places first (in content/places.json → "featured" order), the rest keep their order. */
export function topFirst(list: Place[]) {
  const top = list.filter(isFeatured).sort((a, b) => featuredRank.get(a.id)! - featuredRank.get(b.id)!);
  return top.length ? [...top, ...list.filter((p) => !isFeatured(p))] : list;
}

// ---------------------------------------------------------------- rendering

export function categoryBadge(p: Place) {
  const c = CATEGORY_MAP[p.category];
  return `<span class="badge" style="--cat:${c.color}">${c.icon}${esc(c.short)}</span>`;
}

export function statusPill(p: Place) {
  const s = openStatus(p, area.timeZone);
  if (s.state === 'unknown') return '';
  return `<span class="status status--${s.state}">${esc(s.label)}</span>`;
}

export function media(p: Place, cls: string) {
  const c = CATEGORY_MAP[p.category];
  const url = photoUrl(p);
  if (url) {
    // Cards get the 480px version (photos/<id>-sm.webp) with the 900px one for wide/retina slots;
    // the dialog always uses the 900px photo.
    const img =
      cls === 'card__media' && url.endsWith('.webp')
        ? `<img src="${esc(url.replace(/\.webp$/, '-sm.webp'))}" srcset="${esc(url.replace(/\.webp$/, '-sm.webp'))} 480w, ${esc(url)} 900w" sizes="(max-width: 480px) 50vw, (max-width: 1024px) 33vw, 260px" alt="${esc(p.name)}" loading="lazy" decoding="async">`
        : `<img src="${esc(url)}" alt="${esc(p.name)}" loading="lazy" decoding="async">`;
    return `<div class="${cls}">${img}</div>`;
  }
  return `<div class="${cls} ${cls}--placeholder" style="--cat:${c.color}">
    <span class="placeholder__icon">${c.icon}</span>
    <span class="placeholder__initials">${esc(initials(p.name))}</span>
  </div>`;
}

const topLabel = `<span class="top-label"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/></svg>Top</span>`;

/** Place card — links to the place's own page. */
export function card(p: Place) {
  const top = isFeatured(p);
  return `<article class="card${top ? ' card--top' : ''}" data-id="${esc(p.id)}">
    <a class="card__link" href="${placeUrl(p)}" aria-label="${esc(p.name)}${top ? ' (Top place)' : ''}">
      ${top ? topLabel : ''}
      ${media(p, 'card__media')}
      <div class="card__body">
        <div class="card__top">${categoryBadge(p)}</div>
        <h3 class="card__title">${esc(p.name)}</h3>
        <p class="card__type">${esc(p.type)}</p>
        <p class="card__meta">${esc(p.address || walkLabel(index.get(p.id)!.distance))}</p>
        ${statusPill(p)}
      </div>
    </a>
  </article>`;
}

/** Category tiles (home) — each links to the places page filtered by that category. */
export function renderTiles(el: HTMLElement) {
  el.innerHTML = CATEGORIES.filter((c) => counts[c.key])
    .map(
      (c) => `<li><a class="tile" href="${pageUrl('places', { cat: c.key })}" style="--cat:${c.color}">
        <span class="tile__icon">${c.icon}</span>
        <span class="tile__label">${esc(c.label)}</span>
        <span class="tile__count">${counts[c.key]}</span>
      </a></li>`,
    )
    .join('');
}

export const isCategory = (v: string | null): v is CategoryKey => !!v && v in CATEGORY_MAP;
