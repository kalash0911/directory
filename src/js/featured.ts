/**
 * TOP places — always shown first in the list, in exactly this order,
 * with a "Top" label on the card. Filters still apply: a TOP place is only
 * shown when it matches the selected category / search / "Open now".
 *
 * Each entry is either:
 *   - the place id   — open the card on the site and copy it from the address bar:
 *                      …/directory/#place=osm-node-10773801505  →  'osm-node-10773801505'
 *   - the exact name — as shown on the card (case doesn't matter).
 *     If several places share a name, use the id instead.
 *
 * Ids survive re-collecting the data; names can change if the source renames a place.
 * Entries that match nothing are reported in the browser console (dev mode only).
 */
export const FEATURED: string[] = [
  // Examples — replace with your own:
  'AHi Bäckerei',
  'osm-node-10773801505', // 16er Würstelstand
  'Ai Yi Massage', // Another place
];
