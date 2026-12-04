// Horizontally scrollable category chip row: edge fades, arrow buttons, wheel + mouse drag.
// Markup: .chips-wrap[data-chips-wrap] > [data-chips-prev] + .chips[data-chips] + [data-chips-next]
import { CATEGORIES } from './categories';
import { $, counts, data, esc } from './core';
import type { CategoryKey } from './types';

export interface ChipRow {
  render(active: CategoryKey | null): void;
  /** Scroll so the active chip is fully visible (outside the edge fade). */
  reveal(smooth?: boolean): void;
}

export function setupChipRow(wrap: HTMLElement, onSelect: (cat: CategoryKey | null) => void): ChipRow {
  const row = $('[data-chips]', wrap);
  const prev = $<HTMLButtonElement>('[data-chips-prev]', wrap);
  const next = $<HTMLButtonElement>('[data-chips-next]', wrap);

  function updateEdges() {
    const max = row.scrollWidth - row.clientWidth;
    const hasPrev = row.scrollLeft > 2;
    const hasNext = row.scrollLeft < max - 2;
    wrap.classList.toggle('is-overflowing', max > 2);
    wrap.classList.toggle('has-prev', hasPrev);
    wrap.classList.toggle('has-next', hasNext);
    prev.disabled = !hasPrev;
    next.disabled = !hasNext;
  }

  row.addEventListener('scroll', updateEdges, { passive: true });
  new ResizeObserver(updateEdges).observe(row);

  // Arrow buttons scroll by ~70% of the visible width.
  const scrollBy = (dir: 1 | -1) => row.scrollBy({ left: dir * row.clientWidth * 0.7, behavior: 'smooth' });
  prev.addEventListener('click', () => scrollBy(-1));
  next.addEventListener('click', () => scrollBy(1));

  // Mouse wheel: vertical wheel scrolls the row horizontally while it can still move.
  row.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // trackpad horizontal swipe works natively
      const max = row.scrollWidth - row.clientWidth;
      if (max <= 0) return;
      const atStart = row.scrollLeft <= 0 && e.deltaY < 0;
      const atEnd = row.scrollLeft >= max - 1 && e.deltaY > 0;
      if (atStart || atEnd) return; // let the page scroll
      e.preventDefault();
      row.scrollLeft += e.deltaY;
    },
    { passive: false },
  );

  // Drag to scroll with the mouse (touch already scrolls natively).
  let drag: { x: number; left: number; moved: boolean } | null = null;
  row.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag = { x: e.clientX, left: row.scrollLeft, moved: false };
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 5) return;
    drag.moved = true;
    row.classList.add('is-dragging');
    row.scrollLeft = drag.left - dx;
  });
  window.addEventListener('pointerup', () => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    row.classList.remove('is-dragging');
    // Swallow the click that follows a drag so it doesn't select a chip.
    // The click (if any) fires synchronously right after pointerup, so drop the guard on the next tick.
    if (moved) {
      const swallow = (ev: Event) => ev.stopPropagation();
      row.addEventListener('click', swallow, { capture: true });
      setTimeout(() => row.removeEventListener('click', swallow, { capture: true }), 0);
    }
  });

  row.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-cat]');
    if (btn) onSelect((btn.dataset.cat as CategoryKey) || null);
  });

  return {
    render(active) {
      const chips = [
        `<button type="button" class="chip${active ? '' : ' is-active'}" data-cat="" aria-pressed="${!active}">All <span>${data.places.length}</span></button>`,
        ...CATEGORIES.filter((c) => counts[c.key]).map(
          (c) =>
            `<button type="button" class="chip${active === c.key ? ' is-active' : ''}" data-cat="${c.key}" style="--cat:${c.color}" aria-pressed="${active === c.key}">${c.icon}${esc(c.short)} <span>${counts[c.key]}</span></button>`,
        ),
      ];
      row.innerHTML = chips.join('');
      updateEdges();
    },
    reveal(smooth = true) {
      const chip = row.querySelector<HTMLElement>('.chip.is-active');
      if (!chip) return;
      const fade = 40; // keep clear of the edge fades
      const left = chip.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
      const right = left + chip.offsetWidth;
      let target: number | null = null;
      if (left < row.scrollLeft + fade) target = left - fade;
      else if (right > row.scrollLeft + row.clientWidth - fade) target = right - row.clientWidth + fade;
      if (target !== null) row.scrollTo({ left: Math.max(0, target), behavior: smooth ? 'smooth' : 'auto' });
    },
  };
}
