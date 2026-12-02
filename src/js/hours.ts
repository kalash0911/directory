import type { Period, Place } from './types';

const WEEK = 7 * 1440;
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Current weekday + minutes in the area's time zone (not the visitor's). */
export function nowIn(timeZone: string): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return {
    day: DAY_NAMES.indexOf(get('weekday')),
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

const fmt = (min: number) => {
  const m = ((min % 1440) + 1440) % 1440;
  if (m === 0) return 'midnight';
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

const isAlwaysOpen = (periods: Period[]) =>
  periods.length === 7 && periods.every((p) => p.o === 0 && p.c >= 1440);

export interface OpenStatus {
  state: 'open' | 'closing' | 'closed' | 'unknown';
  label: string;
}

export function openStatus(place: Place, timeZone: string): OpenStatus {
  const periods = place.hours;
  if (!periods || !periods.length) return { state: 'unknown', label: '' };
  if (isAlwaysOpen(periods)) return { state: 'open', label: 'Open 24 hours' };

  const now = nowIn(timeZone);
  const w = now.day * 1440 + now.minutes;

  for (const p of periods) {
    const start = p.d * 1440 + p.o;
    const end = p.d * 1440 + p.c;
    for (const t of [w, w + WEEK]) {
      if (t >= start && t < end) {
        const left = end - t;
        return {
          state: left <= 60 ? 'closing' : 'open',
          label: left <= 60 ? `Closes soon · ${fmt(end)}` : `Open · until ${fmt(end)}`,
        };
      }
    }
  }

  let best: { wait: number; p: Period } | null = null;
  for (const p of periods) {
    const wait = (p.d * 1440 + p.o - w + WEEK) % WEEK;
    if (!best || wait < best.wait) best = { wait, p };
  }
  if (!best) return { state: 'closed', label: 'Closed' };
  const sameDay = best.p.d === now.day && best.wait < 1440;
  const tomorrow = best.p.d === (now.day + 1) % 7;
  const when = sameDay ? '' : tomorrow ? 'tomorrow ' : `${DAY_NAMES[best.p.d]} `;
  return { state: 'closed', label: `Closed · opens ${when}${fmt(best.p.o)}` };
}

/** Monday-first list of [day, hours] rows for the detail view. */
export function weeklyHours(place: Place): { day: string; hours: string; index: number }[] | null {
  if (place.hoursText?.length) {
    return place.hoursText.map((line, i) => {
      const [day, ...rest] = line.split(': ');
      return { day, hours: rest.join(': ').replace(/\s+/g, ' '), index: (i + 1) % 7 };
    });
  }
  if (!place.hours) return null;
  if (isAlwaysOpen(place.hours)) {
    return [1, 2, 3, 4, 5, 6, 0].map((d) => ({ day: DAY_LONG[d], hours: 'Open 24 hours', index: d }));
  }
  return [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const ranges = place.hours!.filter((p) => p.d === d).sort((a, b) => a.o - b.o);
    return {
      day: DAY_LONG[d],
      index: d,
      hours: ranges.length
        ? ranges
            .map((r) => `${fmt(r.o).replace('midnight', '00:00')}–${fmt(r.c).replace('midnight', '24:00')}`)
            .join(', ')
        : 'Closed',
    };
  });
}
