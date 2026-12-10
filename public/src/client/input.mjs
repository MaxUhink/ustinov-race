// Tastatur + Touch -> abstrakter Input {throttle, brake, steer, handbrake}. Genau dieses Objekt wird später per WebSocket gesendet.
const MAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'hand' };
export function createInput(onKey) {
  const k = { up: false, down: false, left: false, right: false, hand: false };
  const t = { up: 0, down: 0, left: 0, right: 0 };       // Touch-Zähler je Taste (Mehrfingerbedienung)
  addEventListener('keydown', e => {
    if (MAP[e.code]) { k[MAP[e.code]] = true; e.preventDefault(); }
    if (!e.repeat && onKey) onKey(e.code);
  });
  addEventListener('keyup', e => { if (MAP[e.code]) { k[MAP[e.code]] = false; e.preventDefault(); } });
  addEventListener('blur', () => { for (const x in k) k[x] = false; for (const x in t) t[x] = 0; });

  // Bildschirmtasten (nur auf Touch-Geräten: Handy/iPad)
  if (matchMedia('(pointer: coarse)').matches) {
    const mk = (cls, label, key) => {
      const b = document.createElement('button'); b.className = 'tbtn ' + cls; b.textContent = label; b.setAttribute('aria-label', key);
      const on = e => { e.preventDefault(); t[key]++; b.classList.add('on'); }, off = e => { e.preventDefault(); t[key] = Math.max(0, t[key] - 1); if (!t[key]) b.classList.remove('on'); };
      b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); on(e); });
      b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off);
      b.addEventListener('contextmenu', e => e.preventDefault());
      document.body.appendChild(b);
    };
    mk('tl', '◀', 'left'); mk('tr', '▶', 'right'); mk('tg', 'GAS', 'up'); mk('tb', 'BREMSE', 'down');
    document.body.classList.add('touch');
    const r = document.createElement('button'); r.className = 'tbtn tres'; r.textContent = '↺';
    r.addEventListener('pointerdown', e => { e.preventDefault(); onKey && onKey('KeyR'); }); document.body.appendChild(r);
  }
  return () => {
    const L = k.left || t.left > 0, R = k.right || t.right > 0, U = k.up || t.up > 0, D = k.down || t.down > 0;
    return { throttle: U ? 1 : 0, brake: D ? 1 : 0, steer: (R ? 1 : 0) - (L ? 1 : 0), handbrake: k.hand };
  };
}
