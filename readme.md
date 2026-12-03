# District Directory

A local guide site for one neighbourhood (currently **Yppenplatz, Vienna**). It lists every
restaurant, café, bar, shop, market stall and service in the area as cards, with category
filters, search, an "open now" filter, an interactive map and a detail view for each place.

## Run

Requires Node.js 18+.

```sh
npm i
npm run dev        # http://localhost:5173/directory/
npm run build      # static site in dist/
```

## Collecting places

Everything is free and may be stored: place data from OpenStreetMap, photos from Mapillary.
Both read the area from [scripts/area.config.json](scripts/area.config.json) (center, radius,
name, city, time zone).

```sh
npm run collect:osm         # places → src/data/places.json (no key needed)
npm run collect:mapillary   # facade photos → public/photos/ (needs MAPILLARY_TOKEN in .env)
```

- **OpenStreetMap** (ODbL): name, type, address, opening hours, phone, website.
- **Mapillary** (CC BY-SA 4.0): for every place, a street-level photo taken 6–40 m away with
  the camera pointing at the place. Author and licence are shown in the place dialog.
  Get a free token: mapillary.com → Dashboard → Developers → Register application →
  "Access Token", then put `MAPILLARY_TOKEN=MLY|...` into `.env` (see `.env.example`).
  Run it after `collect:osm`; add `--refresh` to re-pick every photo.

TOP places (always first in the list) are set in [src/js/featured.ts](src/js/featured.ts).

## Another district

Copy `scripts/area.config.json`, change `name`, `city`, `center`, `radiusMeters` and
`timeZone`, then run a collector with `--config=path/to/config.json`. Update the hero text and
the "About" section in `src/index.html`.

## Structure

```
scripts/            data collectors (Node)
src/data/           places.json — generated data
src/js/main.ts      filters, cards, detail dialog, URL (#place=<id>)
src/js/hours.ts     "open now" logic in the district's time zone
src/js/map.ts       Leaflet map
src/js/categories.ts category names, colours, icons
src/styles/          SCSS: base/ (variables, global), layout/, components/, sections/
```
