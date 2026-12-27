# District Directory

A local guide site for one neighbourhood (currently **Yppenplatz, Vienna**). It lists every
restaurant, café, bar, shop, market stall and service in the area, with category filters,
search, an "open now" filter, an interactive map and **a page of its own for every place**.

The code is a template: the same project can run a site for any other district — see
[A site for another district](#a-site-for-another-district).

## Run

Requires Node.js 18.17+.

```sh
npm i
npm run dev        # http://localhost:5173/directory/
npm run build      # static site in dist/
```

## How it fits together

```
OpenStreetMap ─┐                                   content/  (edited by hand)
Mapillary ─────┴─► src/data/places.json ──┐        ├─ site.config.json   district settings, radius
               (npm run data:update,       │        ├─ places.json        edits, hidden/added/TOP places
                automatic every month)     │        └─ photos/            own photos
                                           ▼               │
                                  scripts/prepare.mjs ◄────┘   (runs by itself on dev / build)
                                           │
              ┌────────────────────────────┼──────────────────────────────┐
              ▼                            ▼                              ▼
   src/data/site-data.json    src/place/<slug>/index.html      public/sitemap.xml, robots.txt
   (what the pages read)      one page per place, from         public/photos/custom/ (own photos)
                              src/layouts/place.hbs
```

Everything under "generated" is git-ignored and rebuilt on every `dev` / `build` — never edit it.
In `npm run dev`, saving anything in `content/`, `src/layouts/` or `src/templates/` regenerates
the pages and reloads the browser.

## Content & settings

### District settings — `content/site.config.json`

| Field | Meaning |
| --- | --- |
| `siteName`, `brand.main` / `brand.accent` | Site name; logo text (`Yppenplatz` + grey `Wien`) |
| `tagline` | Text under the logo in the footer |
| `siteUrl` | Public address, used for links in the sitemap and in link previews |
| `basePath` | Folder the site lives in (`/directory/` on GitHub Pages; `/` on an own domain) |
| `name`, `city`, `country`, `timeZone` | District name, city, country; time zone for "open now" |
| `center` | Centre of the district (lat/lng) |
| **`radiusMeters`** | **How far around the centre places are included** |

Changing the radius: making it **smaller** applies immediately (places further away are
dropped). Making it **bigger** needs new data: run `npm run data:update` (or wait for the
monthly update). After making it much smaller, the collector refuses the first run as a
safety measure — run `npm run collect:osm -- --force` once.

### Editing places — `content/places.json`

Edits are applied on top of the collected data on every build, so they **survive the monthly
update**. Find a place's id on its page: "Suggest a change" link, or the quick-view address
`…#place=osm-node-1705493524`.
Files in `content/` may contain `//` comments and trailing commas — handy to switch an entry
off temporarily: `// "osm-node-1705493524",`.

```jsonc
{
  "featured": ["osm-node-1705493524", "16er Würstelstand"],   // TOP places: id or exact name, in order

  "edits": {
    "osm-node-1705493524": {
      "name": "AHi Bäckerei",
      "description": "Family bakery on the square since 1998.",
      "photo": "ahi-front.jpg",                     // file in content/photos/
      "photoCredit": "Photo: AHi Bäckerei",          // or { "name": "…", "url": "…" }
      "hours": "Mo-Fr 06:00-19:00; Sa 07:00-13:00",  // OpenStreetMap opening_hours syntax
      "phone": "+43 1 234 567",
      "website": "https://example.com",
      "tags": ["Takeaway", "Vegan options"],
      "category": "cafe",                            // eat cafe drink shop health services culture stay
      "slug": "ahi"                                  // address of the page: place/ahi/
    },
    "osm-node-3636472609": { "hidden": true }       // remove a place from the site
  },

  "added": [                                         // places that aren't on OpenStreetMap
    { "id": "custom-isisbrunnen", "name": "Isisbrunnen", "category": "culture",
      "lat": 48.2125, "lng": 16.3399, "type": "Fountain", "description": "…", "photo": "isis.jpg" }
  ]
}
```

Only the fields you write are changed. Keys starting with `_` are ignored (handy for notes).
Problems — an unknown field, a missing photo, an edit for a place that closed — are printed as
`[prepare] ⚠ …` when the site is built.

**Own photos:** put JPG/PNG/WebP files into `content/photos/` and reference them by file name.
They are converted to WebP in two sizes automatically. The credit appears in the bottom corner
of the photo. Only use photos you have the rights to (your own, or sent by the business).

## Data & automatic updates

```sh
npm run collect:osm         # places → src/data/places.json (no key needed)
npm run collect:websites    # preview image from each place's own website (no key needed)
npm run collect:mapillary   # facade photos for places without one (needs MAPILLARY_TOKEN in .env)
npm run data:update         # all three
```

- **OpenStreetMap** (ODbL): name, type, address, opening hours, phone, website.
  Each run rebuilds the list: new places appear, places removed from OpenStreetMap disappear
  (their pages too). Photos already found are kept.
- **Places' own websites**: the image the site offers for link previews (`og:image`, `twitter:image`,
  Schema.org `image`). robots.txt is respected; logos, icons and flat graphics are filtered out, but
  promo banners with text can slip through — remove them with `npm run photo:reject -- <id>` (the place
  then gets a Mapillary photo). A website photo wins over Mapillary. Credit: "Photo: <domain>" linking
  to the website. These images belong to the businesses: remove one at once if its owner asks.
- **Mapillary** (CC BY-SA 4.0): a street-level photo taken 6–40 m away with the camera pointing
  at the place. Free token: mapillary.com → Dashboard → Developers → Register application →
  "Access Token", put `MAPILLARY_TOKEN=MLY|...` into `.env`.
  How the photo is chosen: candidates are ranked by angle, distance, age, Mapillary's
  `quality_score`, daylight and side-looking vs dashcam camera; the best 6 are then checked with
  Mapillary's image segmentation — a car/truck in front, the recording car's bonnet, mostly sky,
  trees or asphalt make a photo worse, a visible facade and shop signs make it better.

  ```sh
  npm run collect:mapillary -- --refresh            # re-pick every photo
  npm run collect:mapillary -- --only=<id>,<id>     # re-pick some places
  npm run photo:reject -- <id> [<id>…]              # bad photo: never use this image again, pick the next one
  ```

  Rejected images are stored in `content/photo-rejects.json` (commit it — the monthly update respects it).
  If no acceptable image is left the place shows a placeholder; for a really good photo, add your own
  (see "Own photos" above). Place ids are in the page's "Suggest a change" link or `src/data/places.json`.

**Monthly update:** [.github/workflows/static.yml](.github/workflows/static.yml) runs on the 1st
of every month: re-collects the data, commits it and redeploys the site. It also deploys on
every push to `main`, and can be started by hand (Actions → "Build & deploy" → Run workflow →
"Refresh data"). For photos of new places, add the repository secret `MAPILLARY_TOKEN`
(GitHub → Settings → Secrets and variables → Actions).

## Ads (Google AdSense)

Ad slots are ready in the templates; settings in `content/site.config.json` → `ads`:

| Setting | |
|---|---|
| `client` | AdSense publisher id `ca-pub-…`. Empty = no real ads. |
| `showPlaceholders` | `true` = grey demo boxes where the ads will be (while `client` is empty). |
| `slots` | Ad unit id per slot: `places-sidebar` (300×600, sticky next to the places list, wide screens), `places-feed` (card-style block in the places list after the 6th and 18th card — phones and tablets, where the sidebar is hidden), `place-page` (responsive banner on every place page). |

Going live: create the site and three ad units in AdSense, fill in `client` + `slots`, set
`showPlaceholders` to `false`, restart `npm run dev` / push. `public/ads.txt` is generated
automatically. In the EU a consent banner is required — turn on AdSense → Privacy & messaging
(Google's own CMP), it is loaded by the same script.
New slot: `{{> ad slot="my-slot" format="banner" size="728×90"}}` in a page/template + the id in `slots`.
Code: [src/templates/ad.html](src/templates/ad.html), [src/js/ads.ts](src/js/ads.ts), [src/styles/components/_ad.scss](src/styles/components/_ad.scss).

## A site for another district

1. Copy the repository.
2. `content/site.config.json` — name, brand, centre, radius, time zone, `siteUrl`, `basePath`.
3. `content/places.json` — empty `featured`, `edits`, `added`; delete files in `content/photos/`
   and `content/photo-rejects.json`.
4. Delete `src/data/places.json` and `public/photos/*.webp`, then `npm run data:update`.
   (After changing `center`/`radiusMeters` in an existing site: `npm run collect:osm -- --force` when
   the radius got smaller, then `npm run collect:websites && npm run collect:mapillary`.)
5. Design: colours, fonts, radii in `src/styles/base/_variables.scss`; components in
   `src/styles/components/`, page blocks in `src/styles/sections/`.
6. Texts written for this district: home page (`src/index.html`), guide articles
   (`src/guide*.html`), `visit.html`, `about.html`, `src/templates/guide-cards.html`.

## Structure

```
content/                 hand-edited content (see above)
scripts/                 collect-osm, collect-websites, collect-mapillary (data), prepare (pages), lib, photos
src/*.html               pages: index, places, map, guide + guide-*, visit, about, contact
src/layouts/place.hbs    template of the place pages
src/templates/           shared parts (header, footer, head, dialog…); {{site.*}} = site.config.json
src/data/places.json     collected data (written by the collectors)
src/data/categories.json categories: label, colour, icon
src/js/core.ts           data, search, card rendering, TOP places
src/js/dialog.ts         quick-view dialog (#place=<id>, used by map pins)
src/js/map.ts, map-base.ts   Leaflet map with pins; OpenFreeMap vector base map
src/js/pages/*.ts        one entry script per page type (home, places, map, place, content, contact)
src/js/hours.ts          "open now" logic in the district's time zone
src/styles/              SCSS: base/ (variables, globals), layout/, components/, sections/
```

In guide pages, a list of places is declared right in the HTML, e.g.
`<div class="cards cards--inline" data-place-list data-cat="cafe" data-q="bakery|cheese" data-limit="3"></div>`
(see `src/js/pages/content.ts`).
