// Places page: search, category chips, "open now" and the cards list (A–Z, TOP places first).
// Filters live in the URL (?q=…&cat=…&open=1), so other pages can link to a filtered list.
import { CATEGORY_MAP } from '../categories';
import { setupChipRow } from '../chips';
import { initAds } from '../ads';
import { $, card, data, isCategory, isOpenNow, matchesQuery, topFirst } from '../core';
import { setupDialog } from '../dialog';
import { initSite } from '../site';
import type { CategoryKey, Place } from '../types';

initSite();

const PAGE_SIZE = 24;
const params = new URLSearchParams(location.search);
const state = {
  category: isCategory(params.get('cat')) ? (params.get('cat') as CategoryKey) : null,
  query: params.get('q') || '',
  openNow: params.get('open') === '1',
  limit: PAGE_SIZE,
};

function filtered(): Place[] {
  const list = data.places.filter(
    (p) =>
      (!state.category || p.category === state.category) &&
      (!state.query.trim() || matchesQuery(p, state.query)) &&
      (!state.openNow || isOpenNow(p)),
  );
  list.sort((a, b) => a.name.localeCompare(b.name));
  return topFirst(list);
}

/** Mirror the filters in the address bar (without adding history entries). */
function syncUrl() {
  const q = new URLSearchParams();
  if (state.query.trim()) q.set('q', state.query.trim());
  if (state.category) q.set('cat', state.category);
  if (state.openNow) q.set('open', '1');
  const qs = q.toString();
  history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
}

// ------------------------------------------------------------------- in-feed ads
// Where the sidebar ad is hidden (below 1200px), a card-style ad goes after the 6th and 18th card.
// The position is rounded up to a full row, so the ad never leaves holes in the grid.
const feedAd = document.querySelector<HTMLTemplateElement>('template[data-ad-feed]');
const FEED_AFTER = [6, 18];
const sidebarAd = document.querySelector<HTMLElement>('.ad--sidebar');
const gridColumns = (grid: HTMLElement) => getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length || 1;
const feedLayout = (grid: HTMLElement) => (sidebarAd?.offsetParent ? 'sidebar' : `feed-${gridColumns(grid)}`);

function insertFeedAds(grid: HTMLElement) {
  if (!feedAd || sidebarAd?.offsetParent) return;
  const cols = gridColumns(grid);
  const cards = [...grid.children];
  for (const n of [...FEED_AFTER].reverse()) {
    const at = Math.ceil(n / cols) * cols;
    if (cards.length > at) cards[at - 1].after(feedAd.content.cloneNode(true));
  }
  initAds(grid);
}

const chips = setupChipRow($('[data-chips-wrap]'), (cat) => setCategory(cat));

let lastLayout = '';
function render() {
  const list = filtered();
  const shown = list.slice(0, state.limit);
  const grid = $('[data-cards]');
  grid.innerHTML = shown.map(card).join('');
  insertFeedAds(grid);
  lastLayout = feedLayout(grid);
  $('[data-empty]').hidden = list.length > 0;
  $('[data-more]').hidden = list.length <= state.limit;
  $('[data-more]').textContent = `Show more (${list.length - shown.length})`;

  const cat = state.category ? ` in ${CATEGORY_MAP[state.category].label}` : '';
  $('[data-results-meta]').textContent = list.length
    ? `${list.length} place${list.length === 1 ? '' : 's'}${cat}${state.openNow ? ' open now' : ''}`
    : '';

  chips.render(state.category);
  syncUrl();
}

function setCategory(cat: CategoryKey | null, smoothChips = true) {
  state.category = cat;
  state.limit = PAGE_SIZE;
  render();
  chips.reveal(smoothChips);
}

// ------------------------------------------------------------------- events

const search = $<HTMLInputElement>('[data-search]');
const openNow = $<HTMLInputElement>('[data-open-now]');
search.value = state.query;
openNow.checked = state.openNow;

let searchTimer = 0;
search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    state.query = search.value;
    state.limit = PAGE_SIZE;
    render();
  }, 120);
});

openNow.addEventListener('change', () => {
  state.openNow = openNow.checked;
  state.limit = PAGE_SIZE;
  render();
});

// re-place the in-feed ads when the number of columns changes (rotation, resizing)
let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (feedAd && feedLayout($('[data-cards]')) !== lastLayout) render();
  }, 200);
});

$('[data-more]').addEventListener('click', () => {
  state.limit += PAGE_SIZE;
  render();
});

$('[data-reset]').addEventListener('click', () => {
  state.category = null;
  state.query = '';
  state.openNow = false;
  search.value = '';
  openNow.checked = false;
  render();
  chips.reveal();
});

// "Show on map" in the place dialog opens the full map page (dialog default).
setupDialog();

// ------------------------------------------------------------------ startup

render();
chips.reveal(false);

// Refresh "open now" labels every minute.
setInterval(render, 60_000);
