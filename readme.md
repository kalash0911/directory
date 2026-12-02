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

Places come from `src/data/places.json`, which is produced by one of two collectors. Both read
the area from [scripts/area.config.json](scripts/area.config.json) (center, radius, name, city,
time zone, Google search queries).

### Google Maps (Places API)

1. In Google Cloud, enable **Places API (New)** and create an API key.
2. Copy `.env.example` to `.env` and set `GOOGLE_MAPS_API_KEY=...`.
3. Run:

```sh
npm run collect:google              # with photos (saved to public/photos/)
npm run collect:google -- --no-photos
```

The collector runs a Text Search for every query in `googleQueries`, restricted to the area.
Any query that hits Google's 60-result limit is split into 4 smaller areas and searched again,
so dense streets are covered completely. You get the name, type, address, phone, website,
rating, price level, opening hours, description and a photo for each place.

Google Places is billed per request. One run for this area costs roughly 30–100 searches plus
one photo request per place.

### OpenStreetMap (no key)

```sh
npm run collect:osm
```

This is free, needs no key, and doesn't include ratings or photos.

## Another district

Copy `scripts/area.config.json`, change `name`, `city`, `center`, `radiusMeters` and
`timeZone`, then run a collector with `--config=path/to/config.json`. Update the hero text and
the "About" section in `src/index.html`.

## Structure

```
scripts/            data collectors (Node, no extra dependencies)
src/data/           places.json — generated data
src/js/main.ts      filters, cards, detail dialog, URL (#place=<id>)
src/js/hours.ts     "open now" logic in the district's time zone
src/js/map.ts       Leaflet map
src/js/categories.ts category names, colours, icons
src/styles/layout/_directory.scss  site styles
```
