// Ansicht näher/weiter: Stufen −2 … +2 (0 = Standard). 3D: −2 Vogelperspektive, −1 höher/weiter, +1 näher, +2 Ich-Perspektive aus dem Auto.
// 2D: −2 … +2 = weiter raus … näher ran. Gespeichert im Browser.
let z = 0;
try { const v = localStorage.getItem('ur-zoom'); z = v === null ? (localStorage.getItem('ur-cam') === 'cockpit' ? 2 : 0) : Math.max(-2, Math.min(2, parseInt(v, 10) || 0)); } catch {}
const subs = new Set();
export const zoom = {
  get: () => z,
  set(v) { z = Math.max(-2, Math.min(2, v | 0)); try { localStorage.setItem('ur-zoom', String(z)); } catch {} for (const f of subs) f(z); },
  step(d) { zoom.set(z + d); },
  on(f) { subs.add(f); f(z); }
};
