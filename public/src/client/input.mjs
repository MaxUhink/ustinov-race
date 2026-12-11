// Tastatur + Touch -> abstrakter Input {throttle, brake, steer, handbrake}. Genau dieses Objekt wird per WebSocket-Session verwendet.
// Touch: Der Zustand wird bei JEDEM Touch-Ereignis neu aus der Liste aller aktuell aufliegenden Finger (e.touches) berechnet.
// Dadurch kann keine Taste "hängen bleiben" (verlorene touchend/Pointer-Capture-Fehler), Finger dürfen über Tasten gleiten,
// und weil alle Touch-Ereignisse im Spiel abgefangen werden, gibt es keinen Browser-Zoom und kein Scrollen.
const MAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'hand' };
export function createInput(onKey) {
  const k = { up: false, down: false, left: false, right: false, hand: false };
  const t = { up: false, down: false, left: false, right: false, wheel: 0 };
  const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '');
  addEventListener('keydown', e => {
    if (typing(e)) return;                                   // Namen tippen: W A S D dürfen nicht abgefangen werden
    if (MAP[e.code]) { k[MAP[e.code]] = true; e.preventDefault(); }
    if (!e.repeat && onKey) onKey(e.code);
  });
  addEventListener('keyup', e => { if (typing(e)) return; if (MAP[e.code]) { k[MAP[e.code]] = false; e.preventDefault(); } });
  const releaseAll = () => { for (const x in k) k[x] = false; for (const x of ['up', 'down', 'left', 'right']) t[x] = false; t.wheel = 0; wheelTouch = null; document.querySelectorAll('.tbtn.on').forEach(b => b.classList.remove('on')); };
  let wheelTouch = null;
  addEventListener('blur', releaseAll); addEventListener('pagehide', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });

  // Touch-Tasten auch für iPads mit Tastatur/Trackpad (dort meldet der Browser einen „feinen“ Zeiger)
  if (matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0) {
    const mk = (cls, label, key) => {
      const b = document.createElement('button'); b.className = 'tbtn ' + cls; b.textContent = label; b.dataset.k = key; b.setAttribute('aria-label', key);
      b.addEventListener('contextmenu', e => e.preventDefault()); document.body.appendChild(b);
    };
    mk('tl', '◀', 'left'); mk('tr', '▶', 'right'); mk('tg', 'GAS', 'up'); mk('tb', 'BREMSE / ZURÜCK', 'down');
    document.body.classList.add('touch');
    const r = document.createElement('button'); r.className = 'tbtn tres'; r.textContent = '↺';
    r.addEventListener('pointerdown', e => { e.preventDefault(); onKey && onKey('KeyR'); }); document.body.appendChild(r);

    // Digitales Lenkrad (optional, in der Lobby einstellbar): mit einem Finger drehen, springt beim Loslassen zurück
    const wheel = document.createElement('div'); wheel.id = 'wheel';
    wheel.innerHTML = '<svg viewBox="-100 -100 200 200"><circle r="86" fill="rgba(10,18,28,.5)" stroke="#e8eef5" stroke-width="12"/><circle r="22" fill="#e8eef5"/><path d="M-84 0H-22M84 0H22M0 22V84" stroke="#e8eef5" stroke-width="12" stroke-linecap="round"/><path d="M-12 -86H12" stroke="#ffd54f" stroke-width="16" stroke-linecap="round"/></svg>';
    wheel.addEventListener('contextmenu', e => e.preventDefault()); document.body.appendChild(wheel);
    let rot = 0, raf = 0; const LOCK = 75, MAXR = 110;
    const show = () => { wheel.firstChild.style.transform = `rotate(${rot}deg)`; t.wheel = Math.max(-1, Math.min(1, rot / LOCK)); };
    const angOf = tc => { const b = wheel.getBoundingClientRect(); return Math.atan2(tc.clientY - (b.top + b.height / 2), tc.clientX - (b.left + b.width / 2)) * 180 / Math.PI; };
    const springBack = () => { cancelAnimationFrame(raf); const back = () => { rot *= 0.78; if (Math.abs(rot) < 1) rot = 0; show(); if (rot) raf = requestAnimationFrame(back); }; back(); };
    const at = tc => document.elementFromPoint(tc.clientX, tc.clientY);
    const ingame = () => document.body.classList.contains('ingame');

    const sync = e => {
      const p = { up: false, down: false, left: false, right: false }; let seenWheel = false;
      for (const tc of e.touches) {
        if (wheelTouch && tc.identifier === wheelTouch.id) {
          seenWheel = true; let d = angOf(tc) - wheelTouch.a0; d = ((d + 540) % 360) - 180;
          rot = Math.max(-MAXR, Math.min(MAXR, wheelTouch.r0 + d)); show(); continue;
        }
        const el = at(tc)?.closest?.('[data-k]'); if (el && el.dataset.k) p[el.dataset.k] = true;
      }
      if (wheelTouch && !seenWheel) { wheelTouch = null; springBack(); }
      for (const x in p) t[x] = p[x];
      document.querySelectorAll('.tbtn[data-k]').forEach(b => b.classList.toggle('on', !!t[b.dataset.k]));
    };
    const inPanel = e => !!e.target?.closest?.('#podium, #lobby');      // Siegerehrung/Lobby: normal scrollen und tippen
    const start = e => {
      if (!ingame() || inPanel(e)) return;
      e.preventDefault();                                       // kein Zoom, kein Scrollen, keine Textmarkierung
      for (const tc of e.changedTouches) {
        const el = at(tc);
        if (!wheelTouch && el?.closest?.('#wheel') && document.body.classList.contains('wheel')) { cancelAnimationFrame(raf); wheelTouch = { id: tc.identifier, a0: angOf(tc), r0: rot }; continue; }
        const b = el?.closest?.('button:not([data-k]):not(.tres):not(#itemBtn)'); if (b) b.click();   // z. B. Ton-Schalter (click wird sonst unterdrückt)
      }
      sync(e);
    };
    const move = e => { if (ingame() && !inPanel(e)) e.preventDefault(); sync(e); };
    const end = e => { if (ingame() && !inPanel(e)) e.preventDefault(); sync(e); };
    const opt = { passive: false };
    addEventListener('touchstart', start, opt); addEventListener('touchmove', move, opt); addEventListener('touchend', end, opt); addEventListener('touchcancel', end, opt);
    addEventListener('gesturestart', e => e.preventDefault()); addEventListener('gesturechange', e => e.preventDefault());
  }
  const read = () => {
    const steer = (k.right || t.right ? 1 : 0) - (k.left || t.left ? 1 : 0) + (document.body.classList.contains('wheel') ? t.wheel : 0);
    return { throttle: k.up || t.up ? 1 : 0, brake: k.down || t.down ? 1 : 0, steer: Math.max(-1, Math.min(1, steer)), handbrake: k.hand };
  };
  read.reset = releaseAll;                  // bei Rennstart/-ende: nichts aus dem letzten Rennen übernehmen
  return read;
}
