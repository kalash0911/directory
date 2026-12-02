import rawData from '../data/places.json';
import { CATEGORIES, CATEGORY_MAP } from './categories';
import { openStatus, weeklyHours, nowIn } from './hours';
import { FEATURED } from './featured';
import { createMap, type DirectoryMap } from './map';
import type { CategoryKey, Dataset, Place } from './types';

const data = rawData as unknown as Dataset;
const { area } = data;
const PAGE_SIZE = 24;
const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/');

// ------------------------------------------------------------------ helpers

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector(sel) as T;

const esc = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss');

function distance(p: { lat: number; lng: number }) {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(p.lat - area.center.lat);
  const dLng = rad(p.lng - area.center.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(area.center.lat)) * Math.cos(rad(p.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const walkLabel = (m: number) => (m < 60 ? 'On the square' : `${Math.max(1, Math.round(m / 80))} min walk`);

const initials = (name: string) =>
  name
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

const hostname = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

const photoUrl = (p: Place) => (p.photo ? `${BASE}${p.photo}` : null);

// Precompute search text + distance once.
const index = new Map(
  data.places.map((p) => [
    p.id,
    {
      text: normalize([p.name, p.type, p.address, p.tags.join(' '), CATEGORY_MAP[p.category]?.label].join(' ')),
      distance: distance(p),
    },
  ]),
);
const byId = new Map(data.places.map((p) => [p.id, p]));

// TOP places from featured.ts → place id : position in the list.
const featuredRank = new Map<string, number>();
FEATURED.forEach((entry, i) => {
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
const isFeatured = (p: Place) => featuredRank.has(p.id);

// -------------------------------------------------------------------- state

const state = {
  category: null as CategoryKey | null,
  query: '',
  openNow: false,
  sort: 'name' as 'name' | 'distance' | 'rating',
  limit: PAGE_SIZE,
};

let map: DirectoryMap | null = null;

function filtered(): Place[] {
  const q = normalize(state.query.trim());
  const terms = q.split(/\s+/).filter(Boolean);
  const list = data.places.filter((p) => {
    if (state.category && p.category !== state.category) return false;
    if (terms.length) {
      const text = index.get(p.id)!.text;
      if (!terms.every((t) => text.includes(t))) return false;
    }
    if (state.openNow) {
      const s = openStatus(p, area.timeZone).state;
      if (s !== 'open' && s !== 'closing') return false;
    }
    return true;
  });
  const dist = (p: Place) => index.get(p.id)!.distance;
  if (state.sort === 'distance') list.sort((a, b) => dist(a) - dist(b));
  else if (state.sort === 'rating')
    list.sort(
      (a, b) =>
        (b.rating ?? -1) - (a.rating ?? -1) ||
        (b.ratingCount ?? 0) - (a.ratingCount ?? 0) ||
        a.name.localeCompare(b.name),
    );
  else list.sort((a, b) => a.name.localeCompare(b.name));

  // TOP places go first, in the order from featured.ts; the rest keep the chosen sort.
  const top = list.filter(isFeatured).sort((a, b) => featuredRank.get(a.id)! - featuredRank.get(b.id)!);
  return top.length ? [...top, ...list.filter((p) => !isFeatured(p))] : list;
}

// ---------------------------------------------------------------- rendering

function categoryBadge(p: Place) {
  const c = CATEGORY_MAP[p.category];
  return `<span class="badge" style="--cat:${c.color}">${c.icon}${esc(c.short)}</span>`;
}

function statusPill(p: Place) {
  const s = openStatus(p, area.timeZone);
  if (s.state === 'unknown') return '';
  return `<span class="status status--${s.state}">${esc(s.label)}</span>`;
}

function media(p: Place, cls: string) {
  const c = CATEGORY_MAP[p.category];
  const url = photoUrl(p);
  if (url) {
    // Cards get the 480px version (photos/<id>-sm.webp) with the 900px one for wide/retina slots;
    // the dialog always uses the 900px photo.
    const img =
      cls === 'card__media' && url.endsWith('.webp')
        ? `<img src="${esc(url.replace(/\.webp$/, '-sm.webp'))}" srcset="${esc(url.replace(/\.webp$/, '-sm.webp'))} 480w, ${esc(url)} 900w" sizes="(max-width: 480px) 50vw, (max-width: 1024px) 33vw, 260px" alt="" loading="lazy" decoding="async">`
        : `<img src="${esc(url)}" alt="" loading="lazy" decoding="async">`;
    return `<div class="${cls}">${img}</div>`;
  }
  return `<div class="${cls} ${cls}--placeholder" style="--cat:${c.color}">
    <span class="placeholder__icon">${c.icon}</span>
    <span class="placeholder__initials">${esc(initials(p.name))}</span>
  </div>`;
}

function rating(p: Place) {
  if (p.rating == null) return '';
  const price = p.priceLevel ? ` · ${'€'.repeat(p.priceLevel)}` : '';
  return `<span class="rating"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/></svg>${p.rating.toFixed(1)}<small>(${p.ratingCount ?? 0})</small>${price}</span>`;
}

const topLabel = `<span class="top-label"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/></svg>Top</span>`;

function card(p: Place) {
  const top = isFeatured(p);
  return `<article class="card${top ? ' card--top' : ''}" data-id="${esc(p.id)}">
    <a class="card__link" href="#place=${encodeURIComponent(p.id)}" aria-label="${esc(p.name)}${top ? ' (Top place)' : ''}">
      ${top ? topLabel : ''}
      ${media(p, 'card__media')}
      <div class="card__body">
        <div class="card__top">${categoryBadge(p)}${rating(p)}</div>
        <h3 class="card__title">${esc(p.name)}</h3>
        <p class="card__type">${esc(p.type)}</p>
        <p class="card__meta">${esc(p.address || walkLabel(index.get(p.id)!.distance))}</p>
        ${statusPill(p)}
      </div>
    </a>
  </article>`;
}

function renderChips(counts: Record<string, number>) {
  const total = data.places.length;
  const chips = [
    `<button type="button" class="chip${state.category ? '' : ' is-active'}" data-cat="" aria-pressed="${!state.category}">All <span>${total}</span></button>`,
    ...CATEGORIES.filter((c) => counts[c.key]).map(
      (c) =>
        `<button type="button" class="chip${state.category === c.key ? ' is-active' : ''}" data-cat="${c.key}" style="--cat:${c.color}" aria-pressed="${state.category === c.key}">${c.icon}${esc(c.short)} <span>${counts[c.key]}</span></button>`,
    ),
  ];
  $('[data-chips]').innerHTML = chips.join('');
}

/** Scroll the chip row horizontally so the active chip is fully visible (outside the edge fade). */
function revealActiveChip(smooth = true) {
  const row = $('[data-chips]');
  const chip = row.querySelector<HTMLElement>('.chip.is-active');
  if (!chip) return;
  const fade = 40; // keep clear of the edge fades
  const left = chip.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
  const right = left + chip.offsetWidth;
  let target: number | null = null;
  if (left < row.scrollLeft + fade) target = left - fade;
  else if (right > row.scrollLeft + row.clientWidth - fade) target = right - row.clientWidth + fade;
  if (target !== null) row.scrollTo({ left: Math.max(0, target), behavior: smooth ? 'smooth' : 'auto' });
}

// ------------------------------------------------- chip row: manual scrolling

const chipsRow = $('[data-chips]');
const chipsWrap = $('[data-chips-wrap]');

/** Toggle edge fades + arrows depending on whether there is more content on each side. */
function updateChipEdges() {
  const max = chipsRow.scrollWidth - chipsRow.clientWidth;
  const hasPrev = chipsRow.scrollLeft > 2;
  const hasNext = chipsRow.scrollLeft < max - 2;
  chipsWrap.classList.toggle('is-overflowing', max > 2);
  chipsWrap.classList.toggle('has-prev', hasPrev);
  chipsWrap.classList.toggle('has-next', hasNext);
  $<HTMLButtonElement>('[data-chips-prev]').disabled = !hasPrev;
  $<HTMLButtonElement>('[data-chips-next]').disabled = !hasNext;
}

chipsRow.addEventListener('scroll', updateChipEdges, { passive: true });
new ResizeObserver(updateChipEdges).observe(chipsRow);

// Arrow buttons scroll by ~70% of the visible width.
const scrollChips = (dir: 1 | -1) =>
  chipsRow.scrollBy({ left: dir * chipsRow.clientWidth * 0.7, behavior: 'smooth' });
$('[data-chips-prev]').addEventListener('click', () => scrollChips(-1));
$('[data-chips-next]').addEventListener('click', () => scrollChips(1));

// Mouse wheel: vertical wheel scrolls the row horizontally while it can still move.
chipsRow.addEventListener(
  'wheel',
  (e) => {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // trackpad horizontal swipe works natively
    const max = chipsRow.scrollWidth - chipsRow.clientWidth;
    if (max <= 0) return;
    const atStart = chipsRow.scrollLeft <= 0 && e.deltaY < 0;
    const atEnd = chipsRow.scrollLeft >= max - 1 && e.deltaY > 0;
    if (atStart || atEnd) return; // let the page scroll
    e.preventDefault();
    chipsRow.scrollLeft += e.deltaY;
  },
  { passive: false },
);

// Drag to scroll with the mouse (touch already scrolls natively).
let drag: { x: number; left: number; moved: boolean } | null = null;
chipsRow.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 0) return;
  drag = { x: e.clientX, left: chipsRow.scrollLeft, moved: false };
});
window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  if (!drag.moved && Math.abs(dx) < 5) return;
  drag.moved = true;
  chipsRow.classList.add('is-dragging');
  chipsRow.scrollLeft = drag.left - dx;
});
window.addEventListener('pointerup', () => {
  if (!drag) return;
  const moved = drag.moved;
  drag = null;
  chipsRow.classList.remove('is-dragging');
  // Swallow the click that follows a drag so it doesn't select a chip.
  // The click (if any) fires synchronously right after pointerup, so drop the guard on the next tick.
  if (moved) {
    const swallow = (ev: Event) => ev.stopPropagation();
    chipsRow.addEventListener('click', swallow, { capture: true });
    setTimeout(() => chipsRow.removeEventListener('click', swallow, { capture: true }), 0);
  }
});

function renderTiles(counts: Record<string, number>) {
  $('[data-category-tiles]').innerHTML = CATEGORIES.filter((c) => counts[c.key])
    .map(
      (c) => `<li><button type="button" class="tile" data-cat="${c.key}" style="--cat:${c.color}">
        <span class="tile__icon">${c.icon}</span>
        <span class="tile__label">${esc(c.label)}</span>
        <span class="tile__count">${counts[c.key]}</span>
      </button></li>`,
    )
    .join('');
}

const counts: Record<string, number> = {};
data.places.forEach((p) => (counts[p.category] = (counts[p.category] || 0) + 1));

function render() {
  const list = filtered();
  const shown = list.slice(0, state.limit);
  $('[data-cards]').innerHTML = shown.map(card).join('');
  $('[data-empty]').hidden = list.length > 0;
  $('[data-more]').hidden = list.length <= state.limit;
  $('[data-more]').textContent = `Show more (${list.length - shown.length})`;

  const cat = state.category ? ` in ${CATEGORY_MAP[state.category].label}` : '';
  $('[data-results-meta]').textContent = list.length
    ? `${list.length} place${list.length === 1 ? '' : 's'}${cat}${state.openNow ? ' open now' : ''}`
    : '';

  renderChips(counts);
  updateChipEdges();
  map?.show(new Set(list.map((p) => p.id)));
}

// ------------------------------------------------------------------- dialog

const dialog = $<HTMLDialogElement>('[data-dialog]');

function renderDialog(p: Place) {
  const c = CATEGORY_MAP[p.category];
  const status = openStatus(p, area.timeZone);
  const week = weeklyHours(p);
  const today = nowIn(area.timeZone).day;
  const dist = index.get(p.id)!.distance;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}${
    p.source === 'google' ? `&destination_place_id=${encodeURIComponent(p.id)}` : ''
  }`;

  const rows: string[] = [];
  if (p.address)
    rows.push(
      `<li><span>Address</span><a href="${esc(p.mapsUrl || directions)}" target="_blank" rel="noopener">${esc(p.address)}</a></li>`,
    );
  rows.push(`<li><span>Distance</span>${esc(walkLabel(dist))} from ${esc(area.name)}</li>`);
  if (p.phone)
    rows.push(`<li><span>Phone</span><a href="tel:${esc(p.phone.replace(/[^\d+]/g, ''))}">${esc(p.phone)}</a></li>`);
  if (p.website)
    rows.push(
      `<li><span>Website</span><a href="${esc(p.website)}" target="_blank" rel="noopener">${esc(hostname(p.website))}</a></li>`,
    );

  const hours = week
    ? `<table class="hours">${week
        .map(
          (r) =>
            `<tr${r.index === today ? ' class="is-today"' : ''}><th>${esc(r.day)}</th><td>${esc(r.hours)}</td></tr>`,
        )
        .join('')}</table>`
    : p.hoursRaw
      ? `<p class="hours-raw">${esc(p.hoursRaw.replace(/"/g, ''))}</p>`
      : `<p class="muted">No opening hours listed.</p>`;

  const credit = p.photoCredit?.length
    ? `<p class="photo-credit">Photo: ${p.photoCredit
        .map((a) => `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.name)}</a>`)
        .join(', ')}</p>`
    : '';

  $('[data-dialog-body]').innerHTML = `
    <button class="dialog-close" type="button" data-close aria-label="Close">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
    </button>
    ${media(p, 'dialog-media')}
    <div class="dialog-content">
      <div class="card__top">${categoryBadge(p)}${rating(p)}</div>
      <h2 id="dialog-title">${esc(p.name)}</h2>
      <p class="dialog-type">${esc(p.type)}</p>
      ${status.state !== 'unknown' ? `<p><span class="status status--${status.state}">${esc(status.label)}</span></p>` : ''}
      ${p.description ? `<p class="dialog-desc">${esc(p.description)}</p>` : ''}
      ${p.tags.length ? `<ul class="tags">${p.tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <ul class="info">${rows.join('')}</ul>
      <h3>Opening hours</h3>
      ${hours}
      <div class="dialog-actions">
        <a class="btn" href="${esc(directions)}" target="_blank" rel="noopener">Directions</a>
        ${p.mapsUrl ? `<a class="btn btn--ghost" href="${esc(p.mapsUrl)}" target="_blank" rel="noopener">Open in Google Maps</a>` : ''}
        <button class="btn btn--ghost" type="button" data-show-on-map>Show on map</button>
      </div>
      ${credit}
    </div>`;
  ($('[data-dialog-body]').style as CSSStyleDeclaration).setProperty('--cat', c.color);
}

function openPlace(id: string) {
  const p = byId.get(id);
  if (!p) return;
  renderDialog(p);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  map?.highlight(id);
}

function closeDialog() {
  if (dialog.open) dialog.close();
}

function syncFromHash() {
  const m = location.hash.match(/^#place=(.+)$/);
  if (m) openPlace(decodeURIComponent(m[1]));
  else closeDialog();
}

dialog.addEventListener('close', () => {
  if (location.hash.startsWith('#place=')) history.pushState(null, '', location.pathname + location.search);
  map?.highlight(null);
});
dialog.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t === dialog || t.closest('[data-close]')) closeDialog();
  if (t.closest('[data-show-on-map]')) {
    const id = location.hash.match(/^#place=(.+)$/)?.[1];
    const p = id ? byId.get(decodeURIComponent(id)) : null;
    closeDialog();
    if (p) {
      setMapVisible(true);
      $('#directory').scrollIntoView({ behavior: 'smooth' });
      map?.focus(p);
      map?.highlight(p.id);
    }
  }
});
window.addEventListener('hashchange', syncFromHash);

// ------------------------------------------------------------------- events

function setCategory(cat: CategoryKey | null, smoothChips = true) {
  state.category = cat;
  state.limit = PAGE_SIZE;
  render();
  revealActiveChip(smoothChips);
}

$('[data-chips]').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-cat]');
  if (btn) setCategory((btn.dataset.cat as CategoryKey) || null);
});

$('[data-category-tiles]').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-cat]');
  if (!btn) return;
  // Instant chip scroll: Chrome cancels concurrent smooth scrolls, and the page is about to smooth-scroll.
  setCategory(btn.dataset.cat as CategoryKey, false);
  $('#directory').scrollIntoView({ behavior: 'smooth' });
});

let searchTimer = 0;
$<HTMLInputElement>('[data-search]').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    state.query = (e.target as HTMLInputElement).value;
    state.limit = PAGE_SIZE;
    render();
  }, 120);
});

$<HTMLInputElement>('[data-open-now]').addEventListener('change', (e) => {
  state.openNow = (e.target as HTMLInputElement).checked;
  state.limit = PAGE_SIZE;
  render();
});

const sortSelect = $<HTMLSelectElement>('[data-sort]');
if (!data.places.some((p) => p.rating != null)) sortSelect.querySelector('[value="rating"]')?.remove();
sortSelect.addEventListener('change', () => {
  state.sort = sortSelect.value as typeof state.sort;
  render();
});

$('[data-more]').addEventListener('click', () => {
  state.limit += PAGE_SIZE;
  render();
});

$('[data-reset]').addEventListener('click', () => {
  state.category = null;
  state.query = '';
  state.openNow = false;
  $<HTMLInputElement>('[data-search]').value = '';
  $<HTMLInputElement>('[data-open-now]').checked = false;
  render();
  revealActiveChip();
});

// Card hover ↔ map marker
const cardsEl = $('[data-cards]');
cardsEl.addEventListener('mouseover', (e) => {
  const c = (e.target as HTMLElement).closest<HTMLElement>('.card');
  if (c) map?.highlight(c.dataset.id || null);
});
cardsEl.addEventListener('mouseleave', () => map?.highlight(null));

// Mobile map toggle
const mapSwitch = $<HTMLButtonElement>('[data-map-switch]');
function setMapVisible(visible: boolean) {
  document.body.classList.toggle('show-map', visible);
  mapSwitch.setAttribute('aria-pressed', String(visible));
  mapSwitch.textContent = visible ? 'List' : 'Map';
  requestAnimationFrame(() => map?.refresh());
}
mapSwitch.addEventListener('click', () =>
  setMapVisible(!document.body.classList.contains('show-map')),
);
$('[data-nav-map]')?.addEventListener('click', () => setMapVisible(true));

// ------------------------------------------------------------------ startup

document.querySelectorAll('[data-area-name]').forEach((el) => (el.textContent = area.name));
document.querySelectorAll('[data-area-city]').forEach((el) => (el.textContent = area.city));
$('[data-total]').textContent = String(data.places.length);
$('[data-radius]').textContent = String(area.radiusMeters);

const updated = new Date(data.collectedAt).toLocaleDateString('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
$('[data-source-meta]').textContent = `${data.attribution}. Last updated ${updated}.`;
$('[data-footer-credits]').textContent = `${data.attribution} · Map © OpenStreetMap contributors`;

renderTiles(counts);
render();

// Map is initialised lazily when it scrolls near the viewport.
const mapEl = $('[data-map]');
new IntersectionObserver(
  (entries, obs) => {
    if (!entries.some((e) => e.isIntersecting) && !document.body.classList.contains('show-map')) return;
    obs.disconnect();
    map = createMap(mapEl, data, (id) => (location.hash = `place=${encodeURIComponent(id)}`));
    map.show(new Set(filtered().map((p) => p.id)));
  },
  { rootMargin: '400px' },
).observe($('[data-map-wrap]'));

// Refresh "open now" labels every minute.
setInterval(render, 60_000);

syncFromHash();
