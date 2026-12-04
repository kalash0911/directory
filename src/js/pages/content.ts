// Content pages (guide, articles, getting here, about): shared chrome + place lists inside the text.
//
// A place list is declared in the HTML and filled from places.json:
//   <div class="cards cards--inline" data-place-list data-cat="cafe" data-q="bakery" data-limit="3"></div>
//   <div class="cards cards--inline" data-place-list data-ids="osm-node-1,osm-node-2"></div>
// data-open="1" keeps only places open now; places with a photo are preferred.
// A place shown in one list isn't repeated in the next list on the same page (except data-ids).
import { byId, card, data, index, isCategory, isOpenNow, matchesQuery, topFirst } from '../core';
import { setupDialog } from '../dialog';
import { initSite } from '../site';
import type { Place } from '../types';

initSite();
setupDialog();

const shown = new Set<string>();

function placesFor(el: HTMLElement): Place[] {
  const { ids, cat, q, limit, open } = el.dataset;
  if (ids) return ids.split(',').map((id) => byId.get(id.trim())).filter((p): p is Place => !!p);
  const list = data.places
    .filter(
      (p) =>
        (!isCategory(cat ?? null) || p.category === cat) &&
        (!q || q.split('|').some((term) => matchesQuery(p, term))) &&
        (open !== '1' || isOpenNow(p)) &&
        !shown.has(p.id),
    )
    .sort(
      (a, b) =>
        Number(!!b.photo) - Number(!!a.photo) || index.get(a.id)!.distance - index.get(b.id)!.distance,
    );
  return topFirst(list).slice(0, Number(limit) || 3);
}

document.querySelectorAll<HTMLElement>('[data-place-list]').forEach((el) => {
  const list = placesFor(el);
  list.forEach((p) => shown.add(p.id));
  el.innerHTML = list.map(card).join('');
  // Hide the whole block (heading included) if the data has nothing for it.
  if (!list.length) (el.closest('[data-place-block]') as HTMLElement | null)?.setAttribute('hidden', '');
});
