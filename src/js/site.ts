// Runs on every page: area name/numbers in the markup, active nav item, footer credits.
import { area, data } from './core';
import { initAds } from './ads';
import { setupFaq } from './faq';

export function initSite() {
  document.querySelectorAll('[data-area-name]').forEach((el) => (el.textContent = area.name));
  document.querySelectorAll('[data-area-city]').forEach((el) => (el.textContent = area.city));
  document.querySelectorAll('[data-total]').forEach((el) => (el.textContent = String(data.places.length)));
  document.querySelectorAll('[data-radius]').forEach((el) => (el.textContent = String(area.radiusMeters)));

  // <body data-page="places"> ↔ <a data-nav="places">
  const page = document.body.dataset.page;
  document.querySelectorAll<HTMLElement>('[data-nav]').forEach((a) => {
    if (a.dataset.nav === page) a.setAttribute('aria-current', 'page');
  });

  setupFaq();
  initAds();

  // Pages with <base href> (place pages): "#…" links would resolve to the home page — keep them in-page.
  if (document.querySelector('base')) {
    document.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
      if (!a) return;
      e.preventDefault();
      location.hash = a.getAttribute('href')!.slice(1);
    });
  }

  // Mobile menu. html.nav-open dims the page (see layout/_header.scss) and locks scrolling.
  const root = document.documentElement;
  const toggle = document.querySelector<HTMLButtonElement>('[data-nav-toggle]');
  const isOpen = () => root.classList.contains('nav-open');
  const setMenu = (open: boolean) => {
    root.classList.toggle('nav-open', open);
    toggle?.setAttribute('aria-expanded', String(open));
  };
  toggle?.addEventListener('click', () => setMenu(!isOpen()));
  document.querySelector('[data-nav-menu]')?.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('a')) setMenu(false);
  });
  // A click anywhere outside the header (i.e. on the dimmed page) closes the menu.
  document.addEventListener('click', (e) => {
    if (isOpen() && !(e.target as HTMLElement).closest('#header')) setMenu(false);
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && setMenu(false));
  // The dropdown only exists below tablet width — close it if the screen gets wider.
  matchMedia('(min-width: 768px)').addEventListener('change', (e) => e.matches && setMenu(false));

  document.querySelectorAll('[data-year]').forEach((el) => (el.textContent = String(new Date().getFullYear())));

  const updated = new Date(data.collectedAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  document.querySelectorAll('[data-updated]').forEach((el) => (el.textContent = updated));

  const hasMapillary = data.places.some((p) => p.photoCredit?.some((c) => c.url?.includes('mapillary.com')));
  document.querySelectorAll('[data-footer-credits]').forEach(
    (el) =>
      (el.textContent = [
        data.attribution,
        'Map © OpenStreetMap contributors',
        hasMapillary && 'Street photos © Mapillary contributors (CC BY-SA 4.0)',
      ]
        .filter(Boolean)
        .join(' · ')),
  );
}
