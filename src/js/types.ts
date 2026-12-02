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
  source: 'google' | 'osm';
  name: string;
  category: CategoryKey;
  type: string;
  address: string | null;
  lat: number;
  lng: number;
  phone: string | null;
  website: string | null;
  mapsUrl: string | null;
  rating: number | null;
  ratingCount: number | null;
  priceLevel: number | null;
  hours: Period[] | null;
  hoursText: string[] | null;
  hoursRaw?: string | null;
  description: string | null;
  photo: string | null;
  photoCredit: { name: string; url: string }[] | null;
  tags: string[];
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
  source: 'google' | 'osm';
  attribution: string;
  collectedAt: string;
  places: Place[];
}

export interface Category {
  key: CategoryKey;
  label: string;
  short: string;
  color: string;
  icon: string;
}
