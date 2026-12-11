// Tastatur + Touch -> abstrakter Input {throttle, brake, steer, handbrake}. Genau dieses Objekt wird später per WebSocket gesendet.
const MAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'hand' };
export function createInput(onKey) {
  const k = { up: false, down: false, left: false, right: false, hand: false };
  const t = { up: 0, down: 0, left: 0, right: 0 };       // Touch-Zähler je Taste (Mehrfingerbedienung)
  const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '');
  addEventListener('keydown', e => {
    if (typing(e)) return;                                   // Namen tippen: W A S D dürfen nicht abgefangen werden
    if (MAP[e.code]) { k[MAP[e.code]] = true; e.preventDefault(); }
    if (!e.repeat && onKey) onKey(e.code);
  });
  addEventListener('keyup', e => { if (typing(e)) return; if (MAP[e.code]) { k[MAP[e.code]] = false; e.preventDefault(); } });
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
    mk('tl', '◀', 'left'); mk('tr', '▶', 'right'); mk('tg', 'GAS', 'up'); mk('tb', 'BREMSE / ZURÜCK', 'down');
    document.body.classList.add('touch');
    // Digitales Lenkrad (optional, in der Lobby einstellbar): mit einem Finger drehen, springt beim Loslassen zurück
    const wheel = document.createElement('div'); wheel.id = 'wheel';
    wheel.innerHTML = '<svg viewBox="-100 -100 200 200"><circle r="86" fill="rgba(10,18,28,.5)" stroke="#e8eef5" stroke-width="12"/><circle r="22" fill="#e8eef5"/><path d="M-84 0H-22M84 0H22M0 22V84" stroke="#e8eef5" stroke-width="12" stroke-linecap="round"/><path d="M-12 -86H12" stroke="#ffd54f" stroke-width="16" stroke-linecap="round"/></svg>';
    document.body.appendChild(wheel);
    let rot = 0, drag = null, raf = 0; const LOCK = 75, MAXR = 110;
    const show = () => { wheel.firstChild.style.transform = `rotate(${rot}deg)`; };
    const ang = (e, r) => Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
    wheel.addEventListener('pointerdown', e => { e.preventDefault(); wheel.setPointerCapture(e.pointerId); cancelAnimationFrame(raf); drag = { a0: ang(e, wheel.getBoundingClientRect()), r0: rot, id: e.pointerId }; });
    wheel.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return; let d = ang(e, wheel.getBoundingClientRect()) - drag.a0; d = ((d + 540) % 360) - 180;
      rot = Math.max(-MAXR, Math.min(MAXR, drag.r0 + d)); show();
    });
    const rel = e => { if (!drag || (e && e.pointerId !== drag.id)) return; drag = null; const back = () => { rot *= 0.8; if (Math.abs(rot) < 1) rot = 0; show(); if (rot) raf = requestAnimationFrame(back); }; back(); };
    wheel.addEventListener('pointerup', rel); wheel.addEventListener('pointercancel', rel); wheel.addEventListener('contextmenu', e => e.preventDefault());
    t.wheelSteer = () => document.body.classList.contains('wheel') ? Math.max(-1, Math.min(1, rot / LOCK)) : 0;
    const r = document.createElement('button'); r.className = 'tbtn tres'; r.textContent = '↺';
    r.addEventListener('pointerdown', e => { e.preventDefault(); onKey && onKey('KeyR'); }); document.body.appendChild(r);
  }
  return () => {
    const L = k.left || t.left > 0, R = k.right || t.right > 0, U = k.up || t.up > 0, D = k.down || t.down > 0;
    return { throttle: U ? 1 : 0, brake: D ? 1 : 0, steer: Math.max(-1, Math.min(1, (R ? 1 : 0) - (L ? 1 : 0) + (t.wheelSteer ? t.wheelSteer() : 0))), handbrake: k.hand };
  };
}
