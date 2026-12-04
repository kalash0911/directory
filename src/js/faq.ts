// Smooth open/close for the FAQ accordion (<details class="faq">): animates the height
// instead of the native instant jump. Without JS, or with reduced motion, <details> works as usual.

const DURATION = 320;
const EASING = 'cubic-bezier(0.22, 1, 0.36, 1)'; // --ease-out

export function setupFaq(root: ParentNode = document) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  root.querySelectorAll<HTMLDetailsElement>('.faq details').forEach((details) => {
    const summary = details.querySelector('summary');
    if (!summary) return;
    let anim: Animation | null = null;

    summary.addEventListener('click', (e) => {
      if (reduced.matches) return;
      e.preventDefault();

      const from = details.offsetHeight;
      const opening = !details.open || details.classList.contains('is-closing');
      anim?.cancel();

      details.classList.toggle('is-closing', !opening);
      details.open = true; // content must be rendered to measure / animate it
      const borders = details.offsetHeight - details.clientHeight;
      const to = opening ? details.offsetHeight : summary.offsetHeight + borders;

      details.style.overflow = 'hidden';
      anim = details.animate({ height: [`${from}px`, `${to}px`] }, { duration: DURATION, easing: EASING });
      anim.onfinish = () => {
        anim = null;
        details.style.overflow = '';
        if (!opening) {
          details.open = false;
          details.classList.remove('is-closing');
        }
      };
    });
  });
}
