// Undo-instead-of-confirm: an action happens (or is hidden) at once, a toast offers "تراجع" for a few seconds,
// and only then is it committed. Closing the app inside the window simply keeps the item (the safe direction).
import { useEffect, useState } from 'react';
import { ArrowUp, Undo2 } from 'lucide-react';

type U = { id: number; text: string; undo: () => void; commit?: () => void; ms: number };
let seq = 0; let cur: U | null = null; let timer = 0; const subs = new Set<(u: U | null) => void>();
const emit = () => subs.forEach(f => f(cur));
function settle(runCommit: boolean) { window.clearTimeout(timer); const u = cur; cur = null; emit(); if (u && runCommit) u.commit?.(); }
/** Shows an undo toast. `commit` runs when the time is up (or when another undo toast replaces this one). */
export function undoToast(text: string, undo: () => void, commit?: () => void, ms = 6000) {
  if (cur) settle(true);
  cur = { id: ++seq, text, undo, commit, ms }; emit();
  timer = window.setTimeout(() => settle(true), ms);
}
export function haptic(kind: 'tap' | 'ok' | 'warn' = 'tap') {
  if (document.documentElement.dataset.motion === 'reduced') return;
  try { navigator.vibrate?.(kind === 'tap' ? 8 : kind === 'ok' ? [10, 30, 14] : [24, 50, 24]); } catch { /* unsupported */ }
}
export function UndoHost() {
  const [u, setU] = useState<U | null>(cur);
  useEffect(() => { subs.add(setU); return () => { subs.delete(setU); }; }, []);
  if (!u) return null;
  return <div className="undo-toast no-print" role="status" aria-live="polite" key={u.id} style={{ ['--undo-ms' as string]: `${u.ms}ms` }}>
    <span>{u.text}</span>
    <button type="button" onClick={() => { const f = u.undo; window.clearTimeout(timer); cur = null; emit(); f(); haptic('tap'); }} data-testid="button-undo"><Undo2 size={15}/> تراجع</button>
    <i className="undo-bar"/>
  </div>;
}

/** Appears after scrolling; the ring around the arrow fills with reading progress. */
export function BackToTop() {
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf = 0;
    const f = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const max = document.documentElement.scrollHeight - innerHeight; setP(window.scrollY > 500 && max > 0 ? Math.min(1, window.scrollY / max) : 0); }); };
    window.addEventListener('scroll', f, { passive: true }); f(); return () => window.removeEventListener('scroll', f);
  }, []);
  const c = 2 * Math.PI * 20;
  return <button type="button" className={`to-top no-print ${p > 0 ? 'show' : ''}`} onClick={() => { haptic('tap'); window.scrollTo({ top: 0, behavior: document.documentElement.dataset.motion === 'reduced' ? 'auto' : 'smooth' }); }} aria-label="العودة لأعلى الصفحة" tabIndex={p > 0 ? 0 : -1}>
    <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" className="tt-track"/><circle cx="24" cy="24" r="20" className="tt-fill" strokeDasharray={c} strokeDashoffset={c * (1 - p)}/></svg><ArrowUp size={18}/>
  </button>;
}
