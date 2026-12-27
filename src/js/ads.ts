// Google AdSense: turns the ad slots (src/templates/ad.html) into real ad units.
// Nothing happens until content/site.config.json → ads.client and the slot ids are set;
// until then the slots stay grey placeholders (or are not rendered at all, see ads.showPlaceholders).
//
// Note for the EU: AdSense needs a consent banner (Google-certified CMP). The simplest is Google's own
// "Privacy & messaging" in the AdSense account — it is added by the same script, no code changes here.

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

let scriptAdded = false;

function loadScript(client: string) {
  if (scriptAdded) return;
  scriptAdded = true;
  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  document.head.append(s);
}

/** Fills the ad slots inside `root` (each slot only once — safe to call again after re-rendering). */
export function initAds(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-ad]:not(.is-live)').forEach((slot) => {
    const { adClient: client, adSlot: unit, adFormat: format } = slot.dataset;
    if (!client || !unit) return; // placeholder only
    // Hidden slots (the sidebar on small screens) must not request an ad — AdSense would fail on width 0.
    if (!slot.offsetParent) return;

    const box = slot.querySelector<HTMLElement>('.ad__box')!;
    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.dataset.adClient = client;
    ins.dataset.adSlot = unit;
    if (format === 'sidebar') {
      ins.style.cssText = 'display:inline-block;width:300px;height:600px';
    } else {
      ins.style.display = 'block';
      ins.dataset.adFormat = 'auto';
      ins.dataset.fullWidthResponsive = 'true';
    }
    box.replaceChildren(ins);
    slot.classList.add('is-live');
    loadScript(client);
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  });
}
