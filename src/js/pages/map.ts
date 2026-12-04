// Map page: full-height map with category chips and "open now"; markers open the place dialog.
import { CATEGORY_MAP } from '../categories';
import { setupChipRow } from '../chips';
import { $, byId, data, isCategory, isOpenNow } from '../core';
import { setupDialog } from '../dialog';
import { createMap } from '../map';
import { initSite } from '../site';
import type { CategoryKey } from '../types';

initSite();

const params = new URLSearchParams(location.search);
const state = {
  category: isCategory(params.get('cat')) ? (params.get('cat') as CategoryKey) : null,
  openNow: params.get('open') === '1',
};

const map = createMap($('[data-map]'), data, (id) => (location.hash = `place=${encodeURIComponent(id)}`));
const chips = setupChipRow($('[data-chips-wrap]'), (cat) => {
  state.category = cat;
  render();
  chips.reveal();
});

function render() {
  const list = data.places.filter(
    (p) => (!state.category || p.category === state.category) && (!state.openNow || isOpenNow(p)),
  );
  map.show(new Set(list.map((p) => p.id)));
  chips.render(state.category);
  const cat = state.category ? ` · ${CATEGORY_MAP[state.category].label}` : '';
  $('[data-results-meta]').textContent = `${list.length} place${list.length === 1 ? '' : 's'}${cat}${state.openNow ? ' · open now' : ''}`;
}

const openNow = $<HTMLInputElement>('[data-open-now]');
openNow.checked = state.openNow;
openNow.addEventListener('change', () => {
  state.openNow = openNow.checked;
  render();
});

setupDialog({
  onChange: (id) => {
    map.highlight(id);
    const p = id ? byId.get(id) : null;
    if (p) map.focus(p);
  },
  onShowOnMap: (p) => {
    map.focus(p);
    map.highlight(p.id);
  },
});

render();
chips.reveal(false);
setInterval(render, 60_000);
