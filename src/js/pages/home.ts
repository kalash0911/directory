// Home page: category tiles, featured places, map preview.
import { $, card, data, index, isFeatured, renderTiles, topFirst } from '../core';
import { setupDialog } from '../dialog';
import { createMap, type DirectoryMap } from '../map';
import { initSite } from '../site';
import type { CategoryKey, Place } from '../types';

initSite();

let map: DirectoryMap | null = null;
setupDialog({ onChange: (id) => map?.highlight(id) });

renderTiles($('[data-category-tiles]'));

/**
 * Featured grid: TOP places (content/places.json → "featured"), then places with a photo and opening hours,
 * one per category in turn (closest to the square first), so the selection stays varied.
 * Only "visitor" categories — a dentist or an estate agent isn't a showcase.
 */
const SHOWCASE: CategoryKey[] = ['eat', 'cafe', 'drink', 'shop', 'culture'];
function pickFeatured(n: number): Place[] {
  const picked = topFirst(data.places.filter(isFeatured));
  const pool = data.places
    .filter((p) => !isFeatured(p) && p.photo && p.hours && SHOWCASE.includes(p.category))
    .sort((a, b) => index.get(a.id)!.distance - index.get(b.id)!.distance);
  const byCat = new Map<string, Place[]>();
  pool.forEach((p) => byCat.set(p.category, [...(byCat.get(p.category) || []), p]));
  while (picked.length < n && [...byCat.values()].some((l) => l.length)) {
    for (const list of byCat.values()) {
      const p = list.shift();
      if (p && picked.length < n) picked.push(p);
    }
  }
  return picked.slice(0, n);
}

$('[data-featured]').innerHTML = pickFeatured(6).map(card).join('');

// Map preview, created when it scrolls into view.
const mapEl = $('[data-map]');
new IntersectionObserver(
  (entries, obs) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    obs.disconnect();
    map = createMap(mapEl, data, (id) => (location.hash = `place=${encodeURIComponent(id)}`));
    map.show(new Set(data.places.map((p) => p.id)));
  },
  { rootMargin: '300px' },
).observe(mapEl);
