import type { Category, CategoryKey } from './types';

// Simple line icons (24×24, stroke = currentColor).
const icon = (d: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

export const CATEGORIES: Category[] = [
  {
    key: 'eat',
    label: 'Eat',
    short: 'Eat',
    color: '#e4472b',
    icon: icon('<path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v8M7 7h4M17 21V3c-2 1-3 4-3 8h3"/>'),
  },
  {
    key: 'cafe',
    label: 'Cafés & Bakeries',
    short: 'Cafés',
    color: '#b97a1e',
    icon: icon('<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9ZM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v3M12 3v3"/>'),
  },
  {
    key: 'drink',
    label: 'Bars & Nightlife',
    short: 'Bars',
    color: '#6a3fa0',
    icon: icon('<path d="M5 4h14l-7 8-7-8ZM12 12v8M8 20h8"/>'),
  },
  {
    key: 'shop',
    label: 'Shops & Market',
    short: 'Shops',
    color: '#2f6b4f',
    icon: icon('<path d="M4 9h16l-1 11H5L4 9ZM8 9V7a4 4 0 0 1 8 0v2"/>'),
  },
  {
    key: 'health',
    label: 'Health & Beauty',
    short: 'Health',
    color: '#1f7fa8',
    icon: icon('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>'),
  },
  {
    key: 'services',
    label: 'Services',
    short: 'Services',
    color: '#4f5966',
    icon: icon('<path d="M14.7 6.3a4 4 0 0 0-5.2 5.2L4 17l3 3 5.5-5.5a4 4 0 0 0 5.2-5.2l-2.4 2.4-2.6-.4-.4-2.6 2.4-2.4Z"/>'),
  },
  {
    key: 'culture',
    label: 'Culture & Community',
    short: 'Culture',
    color: '#c2477b',
    icon: icon('<path d="M4 20h16M5 20V10M19 20V10M9 20v-6M15 20v-6M3 10l9-6 9 6H3Z"/>'),
  },
  {
    key: 'stay',
    label: 'Stay',
    short: 'Stay',
    color: '#8a6d3b',
    icon: icon('<path d="M3 19V7M3 13h18v6M21 13a3 3 0 0 0-3-3h-7v3M7 11.5a1.5 1.5 0 1 0 0-.01"/>'),
  },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.key, c])) as Record<
  CategoryKey,
  Category
>;
