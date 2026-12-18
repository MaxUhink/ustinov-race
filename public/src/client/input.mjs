// Eingabe -> abstrakter Input {throttle, brake, steer, aim}. "aim" (Ziel auf dem Bildschirm) nutzen die Maus- und die Finger-Steuerung;
// main.mjs rechnet daraus Lenkung/Gas (es kennt Kamera und Fahrzeug).
// PC-Tastatur: NUR Pfeiltasten (Gas, Bremse/Rückwärts, Lenken) und Leertaste (Item). Alle anderen Tasten tun im Spiel nichts.
// Touch: Der Zustand wird bei JEDEM Touch-Ereignis aus der Liste aller aufliegenden Finger (e.touches) neu berechnet –
// so bleibt keine Taste hängen, Finger dürfen über Tasten gleiten, und es gibt im Spiel keinen Browser-Zoom.
//
// Steuerungsarten (Body-Klassen, in der Lobby wählbar):
//   Touch: c-btn  (◀ ▶ + GAS + BREMSE)  ·  c-pad (Pfeilblock wie auf der Tastatur + großer Item-Knopf)
//          c-wheel (Lenkrad + GAS + BREMSE)  ·  c-finger (Fahrzeug fährt zum Finger, je weiter weg desto schneller)
//   PC:    c-keys (Pfeiltasten)  ·  c-mouse (fährt zum Mauszeiger; links Gas, rechts Bremse, Mausrad-Klick Item)
// Alle Aktionen mit Standardtasten. Jede lässt sich in der Lobby umbelegen („Tasten belegen“, gespeichert im Browser).
export const ACTIONS = [
  ['up', 'Gas', ['ArrowUp']], ['down', 'Bremse / Rückwärts', ['ArrowDown']], ['left', 'Links lenken', ['ArrowLeft']], ['right', 'Rechts lenken', ['ArrowRight']],
  ['hb', 'Drift (Handbremse)', ['ShiftLeft', 'ShiftRight']], ['item', 'Item einsetzen', ['Space']], ['respawn', 'Zurück zum Checkpoint', ['KeyR']],
  ['shoot', 'Fußball: Schuss (halten = stärker)', ['Space']], ['boost', 'Fußball: Boost', ['Digit1']], ['rocket', 'Fußball: Rakete', ['Digit2']],
  ['shield', 'Fußball: Schild', ['Digit3']], ['jump', 'Fußball: Sprung', ['KeyX']],
  ['zoomIn', 'Ansicht näher (+)', ['BracketRight', 'NumpadAdd', 'Equal']], ['zoomOut', 'Ansicht weiter weg (−)', ['Slash', 'NumpadSubtract', 'Minus']]
];
let custom = {}; try { custom = JSON.parse(localStorage.getItem('ur-keys') || '{}') || {}; } catch {}
const saveKeys = () => { try { localStorage.setItem('ur-keys', JSON.stringify(custom)); } catch {} };
export const keyOf = id => (custom[id] ? [custom[id]] : ACTIONS.find(a => a[0] === id)[2]);
export function setKey(id, code) {        // Taste zuweisen; war sie schon vergeben, tauscht die andere Aktion auf die alte Taste (Item und Schuss dürfen sich eine teilen)
  const old = keyOf(id)[0], twin = { item: 'shoot', shoot: 'item' }[id];
  for (const [o] of ACTIONS) if (o !== id && o !== twin && keyOf(o).includes(code)) custom[o] = old;
  custom[id] = code; if (twin && !keyOf(twin).length) custom[twin] = code; saveKeys();
}
export function resetKeys() { custom = {}; saveKeys(); }
const NAMES = { BracketRight: '+', Slash: '-', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', Equal: '=', Minus: 'ß', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Leertaste', ShiftLeft: 'Umschalt', ShiftRight: 'Umschalt', ControlLeft: 'Strg', ControlRight: 'Strg', AltLeft: 'Alt', AltRight: 'Alt', Enter: 'Enter', Tab: 'Tab', Backspace: '⌫', CapsLock: 'Feststell' };
export const keyLabel = code => NAMES[code] || code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ') || '?';
const lookup = () => { const m = new Map(); for (const [id] of ACTIONS) for (const c of keyOf(id)) { if (!m.has(c)) m.set(c, []); m.get(c).push(id); } return m; };
const HELD = ['up', 'down', 'left', 'right', 'hb'];
export const isTouch = () => matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0;
const has = c => document.body.classList.contains(c);
const ingame = () => has('ingame') && !has('done');

export function createInput(onAction) {
  const k = { up: false, down: false, left: false, right: false, hb: false };
  const t = { up: false, down: false, left: false, right: false, hb: false, wheel: 0 };
  const aim = { on: false, x: 0, y: 0, gas: false, brake: false };          // Maus/Finger
  const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '');
  addEventListener('keydown', e => {
    if (typing(e) || !has('ingame') || has('layoutedit') || document.body.classList.contains('keylisten')) return;
    const ids = lookup().get(e.code); if (!ids) return;
    let used = false;
    for (const id of ids) {
      if (HELD.includes(id)) { k[id] = true; used = true; }
      else if (e.repeat) { used = true; }
      else if (id === 'item' && !has('soccer')) { onAction('item'); used = true; }
      else if (id === 'shoot' && has('soccer')) { onAction('shootDown'); used = true; }
      else if (has('soccer') && ['boost', 'rocket', 'shield'].includes(id)) { onAction('ab:' + id); used = true; }
      else if (has('soccer') && id === 'jump') { onAction('jump'); used = true; }
      else if (id === 'zoomIn' || id === 'zoomOut') { onAction(id); used = true; }
    }
    if (used) e.preventDefault();
  });
  addEventListener('keyup', e => {
    const ids = lookup().get(e.code); if (!ids) return;
    for (const id of ids) { if (HELD.includes(id)) { k[id] = false; e.preventDefault(); } if (id === 'shoot' && has('soccer')) onAction('shootUp'); }
  });
  let wheelTouch = null, aimTouch = null;
  const releaseAll = () => {
    for (const x in k) k[x] = false; for (const x of ['up', 'down', 'left', 'right', 'hb']) t[x] = false; t.wheel = 0;
    wheelTouch = null; aimTouch = null; aim.gas = aim.brake = false; if (!has('c-mouse')) aim.on = false;
    document.querySelectorAll('.tbtn.on').forEach(b => b.classList.remove('on'));
  };
  addEventListener('blur', releaseAll); addEventListener('pagehide', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });

  // ↺ zurück zum letzten Checkpoint: Knopf für alle (am PC mit der Maus anklicken)
  const res = document.createElement('button'); res.className = 'tbtn tres'; res.textContent = '↺'; res.title = 'Zurück zum letzten Checkpoint';
  let resAt = 0; const doRes = e => { if (has('layoutedit')) return; e.preventDefault(); e.stopPropagation(); const now = performance.now(); if (now - resAt < 600) return; resAt = now; onAction('respawn'); res.blur(); };
  res.addEventListener('pointerdown', doRes); res.addEventListener('touchstart', doRes, { passive: false }); res.addEventListener('click', doRes);   // iPad: mehrere Wege, doppelt wird ignoriert
  addEventListener('keydown', e => { if (keyOf('respawn').includes(e.code) && !e.repeat && has('ingame') && !has('layoutedit') && !document.body.classList.contains('keylisten') && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) doRes(e); });
  document.body.appendChild(res);

  // ---- Maus (PC) ----
  const onUi = el => !!el?.closest?.('button, input, select, label, a, #podium, #lobby, #board');
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && has('c-mouse')) { aim.x = e.clientX; aim.y = e.clientY; aim.on = true; } });
  addEventListener('mousedown', e => {
    if (!has('c-mouse') || !ingame() || onUi(e.target)) return;
    e.preventDefault(); aim.x = e.clientX; aim.y = e.clientY; aim.on = true;
    if (e.button === 0) aim.gas = true; else if (e.button === 2) aim.brake = true; else if (e.button === 1) onAction(has('soccer') ? 'shootDown' : 'item');
  });
  addEventListener('mouseup', e => { if (e.button === 0) aim.gas = false; else if (e.button === 2) aim.brake = false; else if (e.button === 1 && has('soccer')) onAction('shootUp'); });
  addEventListener('contextmenu', e => { if (has('ingame')) e.preventDefault(); });
  addEventListener('auxclick', e => { if (has('ingame')) e.preventDefault(); });

  if (isTouch()) {
    document.body.classList.add('touch');
    const mk = (cls, label, key) => {
      const b = document.createElement('button'); b.className = 'tbtn ' + cls; b.textContent = label; b.dataset.k = key; b.dataset.lay = cls; b.setAttribute('aria-label', key);
      b.addEventListener('contextmenu', e => e.preventDefault()); document.body.appendChild(b);
    };
    mk('tl', '◀', 'left'); mk('tr', '▶', 'right'); mk('tg', 'GAS', 'up'); mk('tb', 'BREMSE / ZURÜCK', 'down');
    mk('th', 'DRIFT', 'hb');                                                                        // Handbremse: in Kurven driften
    mk('pu', '▲', 'up'); mk('pd', '▼', 'down'); mk('pl', '◀', 'left'); mk('pr', '▶', 'right');        // Pfeilblock

    // Digitales Lenkrad: mit einem Finger drehen, springt beim Loslassen zurück
    const wheel = document.createElement('div'); wheel.id = 'wheel';
    wheel.innerHTML = '<svg viewBox="-100 -100 200 200"><circle r="86" fill="rgba(10,18,28,.5)" stroke="#e8eef5" stroke-width="12"/><circle r="22" fill="#e8eef5"/><path d="M-84 0H-22M84 0H22M0 22V84" stroke="#e8eef5" stroke-width="12" stroke-linecap="round"/><path d="M-12 -86H12" stroke="#ffd54f" stroke-width="16" stroke-linecap="round"/></svg>';
    wheel.dataset.lay = 'wheel'; wheel.addEventListener('contextmenu', e => e.preventDefault()); document.body.appendChild(wheel);
    let rot = 0, raf = 0; const LOCK = 75, MAXR = 110;
    const show = () => { wheel.firstChild.style.transform = `rotate(${rot}deg)`; t.wheel = Math.max(-1, Math.min(1, rot / LOCK)); };
    const angOf = tc => { const b = wheel.getBoundingClientRect(); return Math.atan2(tc.clientY - (b.top + b.height / 2), tc.clientX - (b.left + b.width / 2)) * 180 / Math.PI; };
    const springBack = () => { cancelAnimationFrame(raf); const back = () => { rot *= 0.78; if (Math.abs(rot) < 1) rot = 0; show(); if (rot) raf = requestAnimationFrame(back); }; back(); };
    const at = tc => document.elementFromPoint(tc.clientX, tc.clientY);
    const isCtl = el => !!el?.closest?.('button, #wheel, #board');

    const sync = e => {
      const p = { up: false, down: false, left: false, right: false, hb: false }; let seenWheel = false, seenAim = false;
      for (const tc of e.touches) {
        if (wheelTouch && tc.identifier === wheelTouch.id) {
          seenWheel = true; let d = angOf(tc) - wheelTouch.a0; d = ((d + 540) % 360) - 180;
          rot = Math.max(-MAXR, Math.min(MAXR, wheelTouch.r0 + d)); show(); continue;
        }
        if (aimTouch !== null && tc.identifier === aimTouch) { seenAim = true; aim.x = tc.clientX; aim.y = tc.clientY; continue; }
        const el = at(tc)?.closest?.('[data-k]'); if (el && el.dataset.k && getComputedStyle(el).display !== 'none') p[el.dataset.k] = true;
      }
      if (wheelTouch && !seenWheel) { wheelTouch = null; springBack(); }
      if (aimTouch !== null && !seenAim) { aimTouch = null; aim.on = false; }
      for (const x in p) t[x] = p[x];
      document.querySelectorAll('.tbtn[data-k]').forEach(b => b.classList.toggle('on', !!t[b.dataset.k]));
    };
    const inPanel = e => !!e.target?.closest?.('#podium, #lobby');      // Siegerehrung/Lobby: normal scrollen und tippen
    const start = e => {
      if (!has('ingame') || inPanel(e) || has('layoutedit')) return;
      e.preventDefault();                                       // kein Zoom, kein Scrollen, keine Textmarkierung
      for (const tc of e.changedTouches) {
        const el = at(tc);
        if (!wheelTouch && el?.closest?.('#wheel') && has('c-wheel')) { cancelAnimationFrame(raf); wheelTouch = { id: tc.identifier, a0: angOf(tc), r0: rot }; continue; }
        if (aimTouch === null && has('c-finger') && !isCtl(el)) { aimTouch = tc.identifier; aim.on = true; aim.x = tc.clientX; aim.y = tc.clientY; continue; }
        const b = el?.closest?.('button:not([data-k]):not(.tres):not(#itemBtn)'); if (b) b.click();   // z. B. Ton-Schalter (click wird sonst unterdrückt)
      }
      sync(e);
    };
    const move = e => { if (has('layoutedit')) return; if (has('ingame') && !inPanel(e)) e.preventDefault(); sync(e); };
    const opt = { passive: false };
    addEventListener('touchstart', start, opt); addEventListener('touchmove', move, opt); addEventListener('touchend', move, opt); addEventListener('touchcancel', move, opt);
    addEventListener('gesturestart', e => e.preventDefault()); addEventListener('gesturechange', e => e.preventDefault());
  }
  const read = () => {
    const touchMode = has('touch');
    const steer = (k.right || t.right ? 1 : 0) - (k.left || t.left ? 1 : 0) + (touchMode && has('c-wheel') ? t.wheel : 0);
    const useAim = aim.on && (has('c-mouse') || (touchMode && has('c-finger')));
    return { throttle: k.up || t.up ? 1 : 0, brake: k.down || t.down ? 1 : 0, steer: Math.max(-1, Math.min(1, steer)), handbrake: !!(k.hb || t.hb),
      aim: useAim ? { x: aim.x, y: aim.y, mouse: has('c-mouse'), gas: aim.gas, brake: aim.brake } : null };
  };
  read.reset = releaseAll;                  // bei Rennstart/-ende: nichts aus dem letzten Rennen übernehmen
  return read;
}

// Ziel auf dem Bildschirm -> Lenkung/Gas. world = Zielpunkt in Weltkoordinaten, distPx = Abstand Finger–Fahrzeug in Bildschirm-Pixeln.
export function aimToInput(car, world, distPx, a, base) {
  const des = Math.atan2(world.y - car.y, world.x - car.x);
  const wrap = d => Math.atan2(Math.sin(d), Math.cos(d));
  const diff = wrap(des - car.heading), out = { ...base };
  const keysSteer = base.steer, keysPedal = base.throttle || base.brake;
  if (a.mouse) {                                   // Maus: Richtung = Zeiger, Pedale = Maustasten (Pfeiltasten gehen zusätzlich)
    if (!keysSteer) out.steer = Math.max(-1, Math.min(1, diff * 2.2));
    if (a.gas) out.throttle = 1; if (a.brake) out.brake = 1;
    if (car.speed < -0.5 && a.brake && !keysSteer) out.steer = -Math.max(-1, Math.min(1, wrap(des - car.heading - Math.PI) * 2.2));
    return out;
  }
  // Finger: je weiter weg, desto mehr Gas; Finger hinter dem Fahrzeug = rückwärts in diese Richtung
  const amt = Math.max(0, Math.min(1, (distPx - 30) / (Math.min(innerWidth, innerHeight) * 0.35)));
  if (keysPedal) return out;
  if (Math.abs(diff) > 2.4 && distPx < Math.min(innerWidth, innerHeight) * 0.3) {
    out.brake = Math.max(0.6, amt); out.throttle = 0; out.steer = -Math.max(-1, Math.min(1, wrap(des - car.heading - Math.PI) * 2.2));
  } else { out.throttle = car.speed > 31 * amt + 2 ? 0 : amt; out.brake = 0; out.steer = Math.max(-1, Math.min(1, diff * 2.2)); }
  return out;
}
