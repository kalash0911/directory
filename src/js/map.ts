import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CATEGORY_MAP } from './categories';
import { esc, photoUrl } from './core';
import { addBaseMap } from './map-base';
import type { Dataset, Place } from './types';

export interface DirectoryMap {
  show(ids: Set<string>): void;
  highlight(id: string | null): void;
  focus(place: Place): void;
  refresh(): void;
}

export function createMap(
  el: HTMLElement,
  data: Dataset,
  onSelect: (id: string) => void,
  /** Start zoomed in on this place (place page) instead of framing the whole area. */
  initial?: Place,
): DirectoryMap {
  const { center, radiusMeters } = data.area;
  const map = L.map(el, { scrollWheelZoom: false, zoomControl: true, minZoom: 13, maxZoom: 19 }).setView(
    [center.lat, center.lng],
    16,
  );

  map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
  map.attributionControl.addAttribution('&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors');
  void addBaseMap(map, L);

  const areaCircle = L.circle([center.lat, center.lng], {
    radius: radiusMeters,
    color: '#1b1a17',
    opacity: 0.35,
    weight: 1.2,
    dashArray: '2 6',
    lineCap: 'round',
    fill: false,
    interactive: false,
  }).addTo(map);
  const fitArea = () =>
    initial ? map.setView([initial.lat, initial.lng], 17) : map.fitBounds(areaCircle.getBounds(), { padding: [12, 12] });
  fitArea();

  // Keep the area framed while layout settles, until the user takes over.
  let userMoved = false;
  ['mousedown', 'touchstart', 'wheel', 'keydown'].forEach((ev) =>
    el.addEventListener(ev, () => (userMoved = true), { once: true, passive: true }),
  );
  new ResizeObserver(() => {
    map.invalidateSize();
    if (!userMoved) fitArea();
  }).observe(el);

  // Enable wheel zoom only after the user interacts with the map.
  map.once('focus click', () => map.scrollWheelZoom.enable());

  const layer = L.layerGroup().addTo(map);
  const markers = new Map<string, L.Marker>();
  const byPlace = new Map(data.places.map((p) => [p.id, p]));

  // Each place is a small coloured dot (HTML, see components/_map-pin.scss). On hover — or when
  // highlighted from a card/dialog — it grows into a circle with the place's photo (or category icon).
  for (const place of data.places) {
    const cat = CATEGORY_MAP[place.category];
    const photo = photoUrl(place);
    const src = photo && esc(photo.replace(/\.webp$/, '-sm.webp'));
    const inner = src
      ? `<img class="pin__photo" alt="${esc(place.name)}" decoding="async" data-src="${src}">`
      : `<span class="pin__icon">${cat?.icon || ''}</span>`;
    const marker = L.marker([place.lat, place.lng], {
      icon: L.divIcon({
        className: 'pin-icon',
        iconSize: [0, 0],
        html: `<div class="pin" style="--cat:${cat?.color || '#333'}"><span class="pin__media">${inner}</span></div>`,
      }),
      keyboard: false,
      riseOnHover: true,
      riseOffset: 10000,
    });
    marker.bindTooltip(place.name, { direction: 'top', offset: [0, -50] });
    marker.on('mouseover', () => loadPhoto(marker));
    marker.on('click', () => onSelect(place.id));
    marker.on('add', () => place.id === highlighted && setActive(marker, true));
    markers.set(place.id, marker);
  }

  // Photos are fetched only when a pin is first opened (not 400 images on page load).
  function loadPhoto(marker: L.Marker) {
    marker.getElement()?.querySelectorAll<HTMLImageElement>('img[data-src]').forEach((img) => {
      if (!img.src) img.src = img.dataset.src!;
    });
  }

  function setActive(marker: L.Marker, on: boolean) {
    marker.getElement()?.querySelector('.pin')?.classList.toggle('is-active', on);
    marker.setZIndexOffset(on ? 20000 : 0);
    if (on) loadPhoto(marker);
  }

  let highlighted: string | null = null;

  return {
    show(ids) {
      layer.clearLayers();
      ids.forEach((id) => markers.get(id)?.addTo(layer));
    },
    highlight(id) {
      const prev = highlighted ? markers.get(highlighted) : null;
      if (prev) setActive(prev, false);
      highlighted = id && byPlace.has(id) ? id : null;
      const m = highlighted ? markers.get(highlighted) : null;
      if (m) setActive(m, true);
    },
    focus(place) {
      map.setView([place.lat, place.lng], Math.max(map.getZoom(), 17), { animate: true });
    },
    refresh() {
      map.invalidateSize();
      if (!userMoved) fitArea();
    },
  };
}
