// Base map: OpenFreeMap vector tiles (free, no key, commercial use OK, data © OpenStreetMap),
// rendered with MapLibre GL inside Leaflet and recoloured to the site's paper palette.
// MapLibre is large, so it is loaded lazily — markers show immediately, the base map fades in.
import type L from 'leaflet';
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
// Vite bundles MapLibre's tile worker (and its shared chunk) into one file and gives us its URL —
// MapLibre can't find the worker by itself once Vite has moved the library.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

// Mirrors base/_variables.scss.
const C = {
  paper: '#f3ede2',
  land: '#f3ede2',
  building: '#ece4d6',
  buildingLine: '#e4dac9',
  park: '#dfe5cc',
  water: '#cbd9dc',
  road: '#fffdf8',
  roadCasing: '#e6dccb',
  rail: '#ddd2bf',
  label: '#8f877a',
  labelStrong: '#5d574e',
  waterLabel: '#6f8d94',
};

// Layers dropped for a calmer map: boundaries, shields, airports, glaciers, shaded relief.
const HIDE = /^(boundary|highway-shield|road_shield|airport|aeroway|landcover_(ice|glacier)|label_(country|state))/;

const paint = (l: LayerSpecification, props: Record<string, unknown>) => {
  l.paint = { ...(l.paint as object), ...props } as never;
};

function recolor(style: StyleSpecification): StyleSpecification {
  style.layers = style.layers.filter((l) => !HIDE.test(l.id) && l.type !== 'raster' && l.type !== 'hillshade');

  for (const l of style.layers) {
    const id = l.id;
    if (l.type === 'background') paint(l, { 'background-color': C.paper });
    else if (id === 'park' || id === 'landcover_wood') paint(l, { 'fill-color': C.park, 'fill-opacity': 1 });
    else if (id === 'water') paint(l, { 'fill-color': C.water });
    else if (id === 'waterway') paint(l, { 'line-color': C.water });
    else if (id === 'landuse_residential') paint(l, { 'fill-color': C.land });
    else if (id === 'building') paint(l, { 'fill-color': C.building, 'fill-outline-color': C.buildingLine });
    else if (l.type === 'line' && id.startsWith('railway'))
      paint(l, { 'line-color': id.endsWith('dashline') ? C.paper : C.rail });
    else if (l.type === 'line' && /casing/.test(id)) paint(l, { 'line-color': C.roadCasing });
    else if (l.type === 'line' && /^(highway|tunnel|road)/.test(id)) paint(l, { 'line-color': C.road });
    else if (l.type === 'symbol') {
      const water = id.startsWith('water');
      const place = id.startsWith('label_');
      paint(l, {
        'text-color': water ? C.waterLabel : place ? C.labelStrong : C.label,
        'text-halo-color': C.paper,
        'text-halo-width': 1.2,
        'text-halo-blur': 0,
      });
    }
  }
  return style;
}

/** Adds the recoloured vector base map under the markers. Falls back to plain OSM tiles on error. */
export async function addBaseMap(map: L.Map, Leaflet: typeof L) {
  try {
    const [maplibre, { maplibreGL }, style] = await Promise.all([
      import('maplibre-gl'),
      import('@maplibre/maplibre-gl-leaflet'),
      fetch(STYLE_URL).then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<StyleSpecification>;
      }),
      import('maplibre-gl/dist/maplibre-gl.css'),
    ]);
    maplibre.setWorkerUrl(workerUrl);
    const gl = maplibreGL({ style: recolor(style), attributionControl: false }).addTo(map);
    gl.getMaplibreMap().on('error', (e) => console.warn('[base map]', e.error?.message || e));
    map.attributionControl.addAttribution(
      '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a>',
    );
  } catch (err) {
    console.warn('[base map] falling back to raster tiles:', err);
    Leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      className: 'map-tiles',
    }).addTo(map);
  }
}
