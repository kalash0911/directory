// Place dialog — quick view: opened by #place=<id> in the URL (map pins), closed by Esc / backdrop / ×.
// Cards link to the place's own page instead (place/<slug>/).
import { CATEGORY_MAP } from './categories';
import { $, area, byId, categoryBadge, esc, index, media, pageUrl, placeUrl, walkLabel } from './core';
import { nowIn, openStatus, weeklyHours } from './hours';
import type { Place } from './types';

const hostname = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

function render(p: Place) {
  const c = CATEGORY_MAP[p.category];
  const status = openStatus(p, area.timeZone);
  const week = weeklyHours(p);
  const today = nowIn(area.timeZone).day;
  const dist = index.get(p.id)!.distance;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;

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

  const credit = p.photo && p.photoCredit?.length
    ? `<p class="photo-credit">Photo: ${p.photoCredit
        .map((a) => `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.name)}</a>`)
        .join(', ')}</p>`
    : '';

  const body = $('[data-dialog-body]');
  body.innerHTML = `
    <button class="dialog-close" type="button" data-close aria-label="Close">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
    </button>
    ${media(p, 'dialog-media')}
    <div class="dialog-content">
      <div class="card__top">${categoryBadge(p)}</div>
      <h2 id="dialog-title">${esc(p.name)}</h2>
      <p class="dialog-type">${esc(p.type)}</p>
      ${status.state !== 'unknown' ? `<p><span class="status status--${status.state}">${esc(status.label)}</span></p>` : ''}
      ${p.description ? `<p class="dialog-desc">${esc(p.description)}</p>` : ''}
      ${p.tags.length ? `<ul class="tags">${p.tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <ul class="info">${rows.join('')}</ul>
      <h3>Opening hours</h3>
      ${hours}
      <div class="dialog-actions">
        <a class="btn" href="${placeUrl(p)}">Open page</a>
        <a class="btn btn--ghost" href="${esc(directions)}" target="_blank" rel="noopener">Directions</a>
        ${p.mapsUrl ? `<a class="btn btn--ghost" href="${esc(p.mapsUrl)}" target="_blank" rel="noopener">Open in Google Maps</a>` : ''}
        <a class="btn btn--ghost" href="${pageUrl('map', undefined, `#place=${encodeURIComponent(p.id)}`)}" data-show-on-map>Show on map</a>
      </div>
      ${credit}
    </div>`;
  body.style.setProperty('--cat', c.color);
}

interface DialogOptions {
  /** Called when a place opens (id) or the dialog closes (null) — e.g. to highlight a map marker. */
  onChange?: (id: string | null) => void;
  /** Handle "Show on map" in place (pages with a map). Without it the button links to the map page. */
  onShowOnMap?: (p: Place) => void;
}

const placeFromHash = () => {
  const m = location.hash.match(/^#place=(.+)$/);
  return m ? byId.get(decodeURIComponent(m[1])) : undefined;
};

/** Wires the <dialog data-dialog> (templates/dialog.html) to #place=<id>. */
export function setupDialog({ onChange, onShowOnMap }: DialogOptions = {}) {
  const dialog = $<HTMLDialogElement>('[data-dialog]');
  if (!dialog) return;

  const sync = () => {
    const p = placeFromHash();
    if (p) {
      render(p);
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
      onChange?.(p.id);
    } else if (dialog.open) dialog.close();
  };

  dialog.addEventListener('close', () => {
    if (location.hash.startsWith('#place=')) history.pushState(null, '', location.pathname + location.search);
    onChange?.(null);
  });

  dialog.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t === dialog || t.closest('[data-close]')) dialog.close();
    if (t.closest('[data-show-on-map]') && onShowOnMap) {
      e.preventDefault();
      const p = placeFromHash();
      dialog.close();
      if (p) onShowOnMap(p);
    }
  });

  window.addEventListener('hashchange', sync);
  sync();
}
