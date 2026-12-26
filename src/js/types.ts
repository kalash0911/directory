export type CategoryKey =
  | 'eat'
  | 'cafe'
  | 'drink'
  | 'shop'
  | 'health'
  | 'services'
  | 'culture'
  | 'stay';

/** d = weekday (0 = Sunday), o/c = minutes after that day's midnight (c may exceed 1440). */
export interface Period {
  d: number;
  o: number;
  c: number;
}

export interface Place {
  id: string;
  /** osm = collected automatically, manual = added in content/places.json */
  source: 'osm' | 'manual';
  /** URL part of the place page: place/<slug>/ (scripts/prepare.mjs) */
  slug: string;
  /** metres from the area centre */
  distance: number;
  name: string;
  category: CategoryKey;
  type: string;
  address: string | null;
  lat: number;
  lng: number;
  phone: string | null;
  website: string | null;
  mapsUrl: string | null;
  hours: Period[] | null;
  hoursText: string[] | null;
  hoursRaw?: string | null;
  description: string | null;
  photo: string | null;
  photoCredit: { name: string; url: string }[] | null;
  tags: string[];
  manual?: boolean;
}

export interface Dataset {
  area: {
    slug: string;
    name: string;
    city: string;
    country: string;
    timeZone: string;
    center: { lat: number; lng: number };
    radiusMeters: number;
  };
  attribution: string;
  collectedAt: string;
  /** TOP places (ids or exact names) from content/places.json */
  featured: string[];
  places: Place[];
}

export interface Category {
  key: CategoryKey;
  label: string;
  short: string;
  color: string;
  icon: string;
}
