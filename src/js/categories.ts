// Categories live in src/data/categories.json (shared with the page generator, scripts/prepare.mjs).
import raw from '../data/categories.json';
import type { Category, CategoryKey } from './types';

/** Simple line icon (24×24, stroke = currentColor) from an SVG path. */
export const categoryIcon = (d: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

export const CATEGORIES: Category[] = raw.map((c) => ({ ...c, key: c.key as CategoryKey, icon: categoryIcon(c.icon) }));

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.key, c])) as Record<CategoryKey, Category>;
