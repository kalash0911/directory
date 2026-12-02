import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CATEGORY_MAP } from './categories';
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
): DirectoryMap {
  const { center, radiusMeters } = data.area;
  const map = L.map(el, { scrollWheelZoom: false, zoomControl: true }).setView(
    [center.lat, center.lng],
    16,
  );

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    className: 'map-tiles',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  const areaCircle = L.circle([center.lat, center.lng], {
    radius: radiusMeters,
    color: '#1b1a17',
    weight: 1,
    dashArray: '4 6',
    fill: false,
    interactive: false,
  }).addTo(map);
  const fitArea = () => map.fitBounds(areaCircle.getBounds(), { padding: [12, 12] });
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
  const markers = new Map<string, L.CircleMarker>();

  for (const place of data.places) {
    const color = CATEGORY_MAP[place.category]?.color || '#333';
    const marker = L.circleMarker([place.lat, place.lng], {
      radius: 6,
      color: '#fff',
      weight: 1.5,
      fillColor: color,
      fillOpacity: 0.95,
    });
    marker.bindTooltip(place.name, { direction: 'top', offset: [0, -6] });
    marker.on('click', () => onSelect(place.id));
    markers.set(place.id, marker);
  }

  let highlighted: string | null = null;

  return {
    show(ids) {
      layer.clearLayers();
      ids.forEach((id) => markers.get(id)?.addTo(layer));
    },
    highlight(id) {
      if (highlighted) markers.get(highlighted)?.setStyle({ radius: 6, weight: 1.5 });
      highlighted = id;
      const m = id ? markers.get(id) : null;
      if (m) {
        m.setStyle({ radius: 10, weight: 3 });
        m.bringToFront();
      }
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
