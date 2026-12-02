/**
 * TOP places — always shown first in the list, in exactly this order,
 * with a "Top" label on the card. Filters still apply: a TOP place is only
 * shown when it matches the selected category / search / "Open now".
 *
 * Each entry is either:
 *   - the place id   — open the card on the site and copy it from the address bar:
 *                      …/directory/#place=ChIJzwUiR4EHbUcRdNwGK12CCXw  →  'ChIJzwUiR4EHbUcRdNwGK12CCXw'
 *   - the exact name — as shown on the card (case doesn't matter).
 *     If several places share a name, use the id instead.
 *
 * Google ids (ChIJ…) survive re-collecting the data; names can change if Google renames a place.
 * Note: ids from the OpenStreetMap collector (osm-…) don't exist in Google data and vice versa.
 * Entries that match nothing are reported in the browser console (dev mode only).
 */
export const FEATURED: string[] = [
  'ChIJmbIsCQAHbUcRf1hxSWC8aiA', // Bäckerei Ahi
  'ChIJzwUiR4EHbUcRdNwGK12CCXw', // 16er Würstelstand
  'ChIJ-WJ3RUEHbUcRFvXaYNmWjfY', // Aiyi Massage
];
