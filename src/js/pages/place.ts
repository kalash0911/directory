// Place page (place/<slug>/, generated from src/layouts/place.hbs).
// The static HTML already holds name, photo, address, contacts; here we add what changes over time
// or needs the browser: "open now", the weekly hours table, the map and the nearby cards.
import { $, area, byId, data, esc } from '../core';
import { nowIn, openStatus, weeklyHours } from '../hours';
import { createMap } from '../map';
import './content'; // site chrome, place dialog, [data-place-list] (nearby cards)

const place = byId.get(document.body.dataset.placeId || '');

if (place) {
  const status = openStatus(place, area.timeZone);
  const statusEl = $('[data-place-status]');
  if (status.state !== 'unknown') statusEl.innerHTML = `<span class="status status--${status.state}">${esc(status.label)}</span>`;
  else statusEl.remove();

  const week = weeklyHours(place);
  if (week) {
    const today = nowIn(area.timeZone).day;
    $('[data-place-hours]').innerHTML = `<table class="hours">${week
      .map((r) => `<tr${r.index === today ? ' class="is-today"' : ''}><th>${esc(r.day)}</th><td>${esc(r.hours)}</td></tr>`)
      .join('')}</table>`;
  }

  // Map: created when it scrolls into view; other pins open the quick-view dialog.
  const mapEl = $('[data-map]');
  new IntersectionObserver(
    (entries, obs) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      obs.disconnect();
      const map = createMap(mapEl, data, (id) => (location.hash = `place=${encodeURIComponent(id)}`), place);
      map.show(new Set(data.places.map((p) => p.id)));
      map.highlight(place.id);
    },
    { rootMargin: '300px' },
  ).observe(mapEl);
}
