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

Pages (`src/*.html`, every file is built as its own page; shared parts in `src/templates/`):

```
index.html               home: search, quick links, categories, featured places, map preview, guides, FAQ
places.html              directory: search, category chips, "open now", sort, cards + map (?q= &cat= &open=1)
map.html                 full-screen map with category filter (?cat= &open=1)
guide.html               guide index; guide-*.html — articles with live place lists from the data
visit.html               getting here: transport, market hours, parking, FAQ
about.html               about, data & photo sources, add your business, privacy
```

Scripts:

```
scripts/                 data collectors (Node): collect-osm, collect-mapillary
src/data/places.json     generated data
src/js/core.ts           data, search, card rendering, TOP places
src/js/dialog.ts         place dialog (#place=<id> in the URL, works on every page)
src/js/chips.ts          scrollable category chip row
src/js/site.ts           shared page chrome: nav, mobile menu, footer credits
src/js/pages/*.ts        one entry script per page type (home, places, map, content)
src/js/hours.ts          "open now" logic in the district's time zone
src/js/map.ts            Leaflet map
src/js/featured.ts       TOP places
src/styles/              SCSS: base/ (variables, globals), layout/, components/, sections/
```

In guide pages, a list of places is declared right in the HTML, e.g.
`<div class="cards cards--inline" data-place-list data-cat="cafe" data-q="bakery|cheese" data-limit="3"></div>`
(see `src/js/pages/content.ts`).
