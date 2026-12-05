// Motion helpers: route transitions (View Transitions API), sliding pill indicators, ripple, sheet drag, scroll state.
// Every piece is optional: unsupported browsers keep the plain CSS fades, and "calm motion" turns it all off.
import { flushSync } from 'react-dom';
import { useBrowserLocation } from 'wouter/use-browser-location';

export const reducedMotion = (): boolean => {
  if (typeof document === 'undefined') return true;
  return document.documentElement.dataset.motion === 'reduced' || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
};

/* ---------- Route direction ---------- */
const TABS = ['/', '/visits', '/actions', '/reports', '/settings'];
const pathOf = (to: string) => (to.split(/[?#]/)[0] || '/').replace(/\/+$/, '') || '/';
const depth = (p: string) => (p === '/' ? 0 : p.split('/').filter(Boolean).length);
const tabIndex = (p: string) => TABS.findIndex(t => (t === '/' ? p === '/' : p === t || p.startsWith(t + '/')));
export type Kind = 'fwd' | 'back' | 'tab-next' | 'tab-prev';
/** Which way the page should move: deeper = forward, shallower = back, same level between tabs = lateral. */
export function transitionKind(from: string, to: string): Kind {
  const a = pathOf(from), b = pathOf(to);
  const ia = tabIndex(a), ib = tabIndex(b);
  if (depth(a) <= 1 && depth(b) <= 1 && ia >= 0 && ib >= 0 && ia !== ib) return ib > ia ? 'tab-next' : 'tab-prev';
  return depth(b) >= depth(a) ? 'fwd' : 'back';
}

type VT = (cb: () => void) => { finished: Promise<void> };
let running = false; let lastCard: HTMLElement | null = null;
const NAME = 'branch-card';
/** Runs `go` inside a view transition when the browser supports it (otherwise just runs it). */
export function withTransition(from: string, to: string, go: () => void) {
  const el = document.documentElement;
  const start = (document as unknown as { startViewTransition?: VT }).startViewTransition?.bind(document);
  if (!start || reducedMotion() || running || document.visibilityState !== 'visible' || pathOf(from) === pathOf(to)) {
    el.removeAttribute('data-vt'); go(); return;
  }
  running = true;
  const src = lastCard && lastCard.isConnected ? lastCard : null; lastCard = null;
  if (src) src.style.viewTransitionName = NAME;
  let dst: HTMLElement | null = null;
  el.dataset.vt = transitionKind(from, to); el.setAttribute('data-vt-run', '');
  const done = () => { running = false; el.removeAttribute('data-vt-run'); if (src) src.style.viewTransitionName = ''; if (dst) dst.style.viewTransitionName = ''; };
  try {
    const t = start(() => { flushSync(go); if (src) { dst = document.querySelector<HTMLElement>('[data-vt-target]'); if (dst) { src.style.viewTransitionName = ''; dst.style.viewTransitionName = NAME; } } });
    t.finished.then(done, done);
    window.setTimeout(done, 1500); // never leave the page tagged if the browser drops the transition
  } catch { done(); el.removeAttribute('data-vt'); go(); }
}

/** wouter location hook that animates every in-app navigation. Browser back/forward keep the CSS fade. */
export function useTransitionLocation(): [string, (to: string, o?: { replace?: boolean; state?: unknown }) => void] {
  const [loc, navigate] = useBrowserLocation();
  return [loc, (to, o) => withTransition(loc, to, () => navigate(to, o as never))];
}

/* ---------- Sliding pill ---------- */
const PILLS: { host: string; item: string; on: string }[] = [
  { host: '.bottom-nav', item: 'a, .more-tab', on: '.selected .nav-ico' },
  { host: '.pr-tabs', item: 'button', on: 'button.on' },
  { host: '.bp-tabs', item: 'button', on: 'button.on' },
  { host: '.pr-plan-head .segmented', item: 'button', on: 'button.active' },
];
function place(host: HTMLElement, onSel: string, first: boolean) {
  const t = host.querySelector<HTMLElement>(onSel.startsWith('.selected') ? `a${onSel}, .more-tab${onSel}` : onSel);
  if (!t || !host.offsetWidth) { host.removeAttribute('data-pill'); return; }
  const h = host.getBoundingClientRect(), r = t.getBoundingClientRect();
  host.style.setProperty('--pill-x', `${r.left - h.left - host.clientLeft}px`);
  host.style.setProperty('--pill-y', `${r.top - h.top - host.clientTop}px`);
  host.style.setProperty('--pill-w', `${r.width}px`); host.style.setProperty('--pill-h', `${r.height}px`);
  if (first || !host.hasAttribute('data-pill')) { host.setAttribute('data-pill', 'init'); requestAnimationFrame(() => requestAnimationFrame(() => host.setAttribute('data-pill', 'on'))); }
  else host.setAttribute('data-pill', 'on');
}
function enhancePills(root: ParentNode) {
  for (const p of PILLS) root.querySelectorAll<HTMLElement>(p.host).forEach(h => {
    if ((h as HTMLElement & { _pill?: boolean })._pill) return;
    (h as HTMLElement & { _pill?: boolean })._pill = true;
    const upd = () => place(h, p.on, false);
    const mo = new MutationObserver(() => requestAnimationFrame(upd));
    mo.observe(h, { attributes: true, attributeFilter: ['class'], subtree: true });
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(upd).observe(h);
    place(h, p.on, true);
  });
}

/* ---------- Ripple ---------- */
const RIPPLE = '.button, .so-btns button, .so-all, .so-nav, .filter-chip, .pr-tabs button, .bp-tabs button, .segmented button, .more-grid a, .dm-seg button, .action-card, .branch-tile, .icon-button';
function ripple(e: PointerEvent) {
  lastCard = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-vt-card]') ?? null;
  if (e.button > 0 || reducedMotion()) return;
  const t = (e.target as HTMLElement | null)?.closest<HTMLElement>(RIPPLE);
  if (!t || (t as HTMLButtonElement).disabled) return;
  if (t.matches('.so-btns button')) { try { navigator.vibrate?.(6); } catch { /* ignore */ } }
  if (getComputedStyle(t).position === 'static') t.style.position = 'relative';
  const b = t.getBoundingClientRect(); const d = Math.max(b.width, b.height) * 2.1;
  const wrap = document.createElement('span'); wrap.className = 'rpl-wrap'; wrap.setAttribute('aria-hidden', 'true');
  const dot = document.createElement('span'); dot.className = 'rpl';
  dot.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - b.left - d / 2}px;top:${e.clientY - b.top - d / 2}px`;
  wrap.appendChild(dot); t.appendChild(wrap);
  window.setTimeout(() => wrap.remove(), 700);
}

/* ---------- Sheet drag-to-dismiss ---------- */
function sheetDrag() {
  let body: HTMLElement | null = null, sheet: HTMLElement | null = null, y0 = 0, t0 = 0, dy = 0, id = -1;
  const close = (b: HTMLElement, s: HTMLElement) => {
    b.classList.add('leaving'); s.classList.add('leaving'); b.style.transform = 'translateY(105%)';
    window.setTimeout(() => { const x = s.querySelector<HTMLElement>('.is-x'); if (x) x.click(); else s.click(); }, 200);
  };
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || reducedMotion()) return;
    const b = (e.target as HTMLElement).closest<HTMLElement>('.install-sheet .is-body'); if (!b) return;
    if ((e.target as HTMLElement).closest('input,textarea,select,[contenteditable]')) return;
    body = b; sheet = b.closest<HTMLElement>('.install-sheet'); y0 = e.clientY; t0 = e.timeStamp; dy = 0; id = e.pointerId;
  }, { passive: true });
  document.addEventListener('pointermove', e => {
    if (!body || e.pointerId !== id) return;
    const d = e.clientY - y0;
    if (d <= 0 || body.scrollTop > 0) { if (dy) { dy = 0; body.style.transform = ''; } return; }
    if (d > 6) { body.classList.add('dragging'); dy = d; body.style.transform = `translateY(${d < 120 ? d : 120 + (d - 120) * .6}px)`; }
  }, { passive: true });
  const end = (e: PointerEvent) => {
    if (!body || e.pointerId !== id) return;
    const b = body, s = sheet, d = dy, v = dy / Math.max(1, e.timeStamp - t0);
    body = null; sheet = null; dy = 0;
    b.classList.remove('dragging');
    if (!d) return;
    if (s && (d > 110 || (d > 30 && v > 0.55))) close(b, s);
    else { b.classList.add('spring-back'); b.style.transform = ''; window.setTimeout(() => b.classList.remove('spring-back'), 450); }
  };
  document.addEventListener('pointerup', end, { passive: true }); document.addEventListener('pointercancel', end, { passive: true });
}

/* ---------- Busy buttons ("جارٍ …" text) get a spinner ---------- */
function markBusy(root: ParentNode) {
  root.querySelectorAll<HTMLElement>('button.button, button.so-all, button.sync-chip').forEach(b => {
    const busy = /^\s*جارٍ|^\s*جاري/.test(b.textContent ?? '');
    if (busy !== b.hasAttribute('data-busy')) b.toggleAttribute('data-busy', busy);
  });
}

/* ---------- Pointer-follow spotlight + 3D tilt (mouse only, desktop) ---------- */
function hoverFx() {
  if (typeof matchMedia !== 'function' || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let raf = 0, last: PointerEvent | null = null;
  const FX = '.surface-card, .branch-tile, .kpi, .ex-kpi';
  document.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return; last = e; if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0; if (!last || reducedMotion()) return;
      const el = (last.target as HTMLElement | null)?.closest<HTMLElement>(FX); if (!el) return;
      const r = el.getBoundingClientRect(); const x = last.clientX - r.left, y = last.clientY - r.top;
      el.style.setProperty('--mx', `${x}px`); el.style.setProperty('--my', `${y}px`);
      if (el.matches('.branch-tile')) { el.style.setProperty('--ry', `${((x / r.width) - .5) * -7}deg`); el.style.setProperty('--rx', `${((y / r.height) - .5) * 6}deg`); }
    });
  }, { passive: true });
  document.addEventListener('pointerout', e => { const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('.branch-tile'); if (el && !el.contains(e.relatedTarget as Node)) { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); } }, { passive: true });
}

/* ---------- Boot ---------- */
export function initMotion() {
  if (typeof document === 'undefined') return;
  document.addEventListener('pointerdown', ripple, { passive: true });
  sheetDrag(); hoverFx();
  let raf = 0;
  const onScroll = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; document.documentElement.toggleAttribute('data-scrolled', window.scrollY > 6); }); };
  window.addEventListener('scroll', onScroll, { passive: true });
  // Pills appear when the screens that contain them do.
  const scan = () => enhancePills(document); let q = false;
  new MutationObserver(() => { if (q) return; q = true; requestAnimationFrame(() => { q = false; scan(); markBusy(document); }); }).observe(document.body, { childList: true, subtree: true, characterData: true });
  scan();
}
