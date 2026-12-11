import { buildWorld } from '../shared/world.mjs';
import { buildCourse } from '../shared/course.mjs';
import { courseConfig } from '../shared/config.mjs';
import { LocalSession, NetSession } from './session.mjs';
import { createInput, aimToInput, isTouch } from './input.mjs';
import { createRenderer } from './render.mjs';
import { createMinimap } from './minimap.mjs';
import { loadMap } from './mapsource.mjs';
import { createNet } from './net.mjs';
import { showPodium, fmtTime as fmt } from './podium.mjs';
import { createAudio } from './audio.mjs';
import { KINDS } from './vehicles.mjs';
import { GREETINGS, MOTTOS } from './ustinov.mjs';
import { ITEMS, placeBoxes } from '../shared/items.mjs';
const audio = createAudio();

const $ = id => document.getElementById(id);
const fail = msg => { const e = $('err'); e.textContent = msg; e.classList.remove('hidden'); };
const solo = new URLSearchParams(location.search).has('solo');
const FALLBACK_COLORS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#8e24aa', '#ec407a', '#6d4c41', '#eceff1', '#212121', '#7cb342'];

const state = { world: null, course: null, source: '', renderer: null, drawMini: null, session: null, readInput: null, podium: null, running: false, last: 0, courseCache: new Map(), myId: null };

async function boot() {
  const status = t => { $('center').style.fontSize = '28px'; $('center').textContent = t; };
  status('Lade Karte …');
  const { map, source, note } = await loadMap(status);
  $('center').style.fontSize = ''; $('center').textContent = '';
  state.map = map; const world = state.world = buildWorld(map); state.source = source;
  $('err').onclick = () => $('err').classList.add('hidden');
  if (note) { fail(note); setTimeout(() => $('err').classList.add('hidden'), 8000); }
  if (world.synthetic) { const d = $('demo'); d.textContent = 'DEMO-KARTE (synthetisch, keine echten OSM-Daten)'; d.classList.remove('hidden'); }
  $('src').textContent = 'Karte: ' + source;
  state.readInput = createInput(a => {         // Tastatur: nur Pfeiltasten + Leertaste (Item); ↺-Knopf für Zurücksetzen
    if (a === 'respawn') state.session?.respawn();
    if (a === 'item') state.session?.useItem?.();
  });
  setupControls();
  window.__readInput = state.readInput;
  if (solo) startSolo(); else startOnline();
}

// ---- Steuerungsart (Lobby) ----
const CTRL = {
  touch: [['btn', 'Tasten: ◀ ▶ + Gas/Bremse'], ['pad', 'Pfeilblock wie Tastatur + großer Item-Knopf'], ['wheel', 'Lenkrad + Gas/Bremse'], ['finger', 'Finger: Fahrzeug fährt zum Finger']],
  pc: [['keys', 'Pfeiltasten (Leertaste = Item)'], ['mouse', 'Maus: fährt zum Zeiger · links Gas · rechts Bremse · Mausrad-Klick Item']]
};
function setupControls() {
  const kind = isTouch() ? 'touch' : 'pc', list = CTRL[kind], key = 'ur-ctrl-' + kind;
  let cur = localStorage.getItem(key); if (!list.some(([v]) => v === cur)) cur = list[0][0];
  const apply = v => { for (const [x] of [...CTRL.touch, ...CTRL.pc]) document.body.classList.remove('c-' + x); document.body.classList.add('c-' + v); cur = v; localStorage.setItem(key, v); for (const id of ['ctrl1', 'ctrl2']) $(id).value = v; };
  for (const id of ['ctrl1', 'ctrl2']) { $(id).innerHTML = list.map(([v, l]) => `<option value="${v}">${l}</option>`).join(''); $(id).onchange = e => apply(e.target.value); }
  apply(cur);
  for (const el of document.querySelectorAll('.swapRow')) el.classList.toggle('hidden', kind !== 'touch');
  $('help').innerHTML = kind === 'touch' ? '' : '↑ Gas · ↓ Bremse/Rückwärts · ← → Lenken · Leertaste Item · ↺-Knopf oben rechts: zurück zum Checkpoint';
}
function toggleSound() { const m = audio.toggle(); $('snd').textContent = m ? '🔇' : '🔊'; }
$('snd').textContent = audio.muted ? '🔇' : '🔊'; $('snd').onclick = e => { toggleSound(); e.currentTarget.blur(); };   // blur: sonst löst die Leertaste den Knopf aus
const snd = { cd: null, ph: null, lap: 0, fin: false };
function sounds(race, car) {
  if (race.phase === 'countdown') { const n = Math.ceil(race.countdown); if (n !== snd.cd && n >= 1 && n <= 3) audio.countdown(); snd.cd = n; }
  if (race.phase === 'running' && snd.ph !== 'running') audio.go();
  snd.ph = race.phase;
  if (car.finished && !snd.fin) audio.finish(); else if (car.lap > snd.lap && !car.finished) audio.lap();
  snd.fin = !!car.finished; snd.lap = car.lap;
}
let toastT = null;
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.add('hidden'), 2200); }
function onFx(m) {
  if (m.t === 'ev') {
    if (m.k === 'pick') { audio.pick(); toast(`${ITEMS[m.item].icon} ${ITEMS[m.item].name}  –  ${document.body.classList.contains('touch') ? 'Knopf drücken' : document.body.classList.contains('c-mouse') ? 'Mausrad klicken' : 'Leertaste drücken'}`); }
    else if (m.k === 'notarget') toast('🚀 Niemand vor dir!');
    else if (m.k === 'rammed') { audio.hit(); toast(`🐏 ${m.by} hat dich weggerammt!`); }
    else if (m.k === 'opened') toast('🚧 Absperrung berührt – die anderen dürfen 3 s durchfahren!');
    else if (m.k === 'hit') { audio.hit(); toast(`🚀 Treffer bei ${m.who}!`); }
  } else if (m.t === 'fx') {
    if (m.k === 'boost') { audio.boost(); toast('⚡ Boost!'); }
    else if (m.k === 'ram') { audio.boost(); toast('🐏 Rammbock – 3 s lang alle wegschieben!'); }
    else if (m.k === 'bump') { audio.hit(); toast('💥 Rempeln erlaubt – 3 Sekunden!'); }
    else if (m.k === 'mass') { m.mul > 1 ? audio.boost() : audio.dark(); toast(m.mul > 1 ? '⏩ Doppeltes Tempo – Lehrer-Effekt!' : '🐌 Halbes Tempo – Lehrer-Effekt!'); }
    else if (m.k === 'stun') { audio.hit(); toast(`💫 ${m.by} hat dich erwischt!`); }
    else if (m.k === 'eclipse') { audio.dark(); const d = $('dark'); d.classList.remove('hidden'); setTimeout(() => d.classList.add('hidden'), m.d * 1000); }
  }
}
const itemBtn = $('itemBtn');
itemBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); state.session?.useItem?.(); });
let lastItem = null;
function updateItemUi(s) {
  const it = s.item || null;
  itemBtn.classList.toggle('off', !it); $('itemIcon').textContent = it ? ITEMS[it].icon : '·';
  if (lastItem && !it && lastItem === 'rocket' && s.race.phase === 'running') audio.rocket();
  lastItem = it;
}
let boardKey = '';
function drawBoard(s) {
  const el = $('board'), order = s.order; if (!order || !order.length) { el.classList.add('hidden'); return; }
  const top = document.body.classList.contains('touch') && !document.body.classList.contains('swap') ? Math.round($('hud').getBoundingClientRect().bottom + 8) + 'px' : '';
  if (el.style.top !== top) { el.style.top = top; boardKey = ''; }      // am Handy direkt unter der Anzeige oben links
  const avail = el.clientHeight || 200, n = order.length;
  const rh = Math.max(13, Math.min(26, Math.floor(avail / n) - 2)), fit = Math.max(3, Math.floor(avail / (rh + 2)));
  let rows;   // alle sichtbar, sonst Fenster um die eigene Position (Führender bleibt oben)
  if (n <= fit) rows = order.map((o, i) => [i, o]);
  else {
    const me = order.findIndex(o => o.id === s.localId), start = Math.max(1, Math.min(me - Math.floor((fit - 2) / 2), n - (fit - 1)));
    rows = [[0, order[0]], ...order.slice(start, start + fit - 1).map((o, k) => [start + k, o])];
  }
  const key = rows.map(([i, o]) => i + ':' + o.id + o.fin).join() + rh;
  if (key === boardKey) return; boardKey = key;
  let html = '', prev = -1;
  for (const [i, o] of rows) {
    if (prev >= 0 && i > prev + 1) html += `<div class="brow gap" style="height:${rh}px">⋮</div>`;
    const inf = s.info.get(o.id) || { name: '?', color: '#999', kind: 'auto' };
    html += `<div class="brow${o.id === s.localId ? ' me' : ''}" style="height:${rh}px;font-size:${Math.min(13, rh - 3)}px"><span class="n">${o.fin ? '🏁' : i + 1}</span><span class="d" style="background:${inf.color}"></span><span class="t">${KINDS[inf.kind]?.icon || ''} ${String(inf.name).replace(/[<>&]/g, '')}</span></div>`;
    prev = i;
  }
  el.innerHTML = html; el.classList.remove('hidden');
}
function courseById(id, obstacles = 'mittel') {
  // jede Strecke (und Hindernis-Menge) mit eigener Welt (der Kursbau fügt Absperrungen als Hindernisse hinzu)
  const key = id + ':' + obstacles;
  if (!state.courseCache.has(key)) { const world = buildWorld(state.map); const c = buildCourse(world, { ...courseConfig(id), obstacles }); c.world = world; state.courseCache.set(key, c); }
  return state.courseCache.get(key);
}
function setupGame(course) {
  state.course = course; state.world = course.world;
  state.renderer = createRenderer($('game'), state.world, course);
  state.drawMini = createMinimap($('mini'), course);
  $('help').classList.remove('hidden');
}
function startLoop() {
  if (state.running) return; state.running = true; state.last = performance.now();
  requestAnimationFrame(function frame(now) {
    const dt = Math.min((now - state.last) / 1000, 0.1); state.last = now;
    if (state.session) tickGame(dt);
    requestAnimationFrame(frame);
  });
}
function overviewView(course) {
  if (!course._bb) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const sg of course.route.segs) for (const [x, y] of [[sg.ax, sg.ay], [sg.bx, sg.by]]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    course._bb = [x0 - 40, y0 - 40, x1 + 40, y1 + 40];
  }
  const bb = course._bb, W = innerWidth, H = innerHeight, mx = 140, mt = 120, mb = 20, uw = W - 2 * mx, uh = H - mt - mb;
  const ppm = Math.min(uw / (bb[2] - bb[0]), uh / (bb[3] - bb[1])), cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
  return { ppm, x: cx, y: cy - (mt + uh / 2 - H / 2) / ppm, labelPx: Math.max(11, Math.min(18, H / 40)) };
}
function tickGame(dt) {
  const s = state.session, race = s.race, car = s.me, course = state.course;
  const done = !!car.finished;       // im Ziel: Fahrzeug bleibt stehen, Anzeige wechselt auf die Tafelansicht
  document.body.classList.toggle('done', done);
  let inp = state.readInput();
  if (inp.aim && !done) {              // Maus-/Finger-Steuerung: Zielpunkt auf dem Bildschirm -> Lenkung und Gas
    const w = state.renderer.screenToWorld(inp.aim.x, inp.aim.y), sc = state.renderer.worldToScreen(car.x, car.y);
    if (w && sc) inp = aimToInput(car, w, Math.hypot(inp.aim.x - sc.x, inp.aim.y - sc.y), inp.aim, inp);
  }
  s.update(dt, done ? { throttle: 0, brake: 1, steer: 0, handbrake: true } : inp); sounds(race, car); if (s.boxes) { updateItemUi(s); drawBoard(s); }
  if (done) state.renderer.render(s, null, overviewView(course)); else { state.renderer.render(s); state.drawMini(car, state.renderer.angle()); }
  const lapNow = Math.min(car.lap + 1, race.laps);
  const t = race.phase === 'running' ? race.time - car.lapStart : 0;
  const rank = s.rank ? `<div>Platz ${s.rank} / ${s.total}<small>${race.cars.size} Fahrer</small></div>` : '';
  $('hud').innerHTML = rank +
    `<div>Runde ${car.finished ? race.laps : lapNow} / ${race.laps}<small>Checkpoint ${car.next === 0 ? course.gates.length : car.next} / ${course.gates.length}</small></div>` +
    `<div>Zeit ${fmt(car.finished ? car.finished.time : t)}<small>Beste Runde ${fmt(car.best)}</small></div>` +
    `<div>${Math.round(Math.abs(car.speed) * 3.6)} km/h<small>${car.onRoad ? 'Straße' : '⚠ Abseits der Straße'}</small></div>` +
    (s.limit != null && !car.finished ? `<div class="bal down">⏱️ Rennende in ${s.limit} s</div>` : '') +
    (car.bal > 1 ? '<div class="bal up">🐇 Aufholjagd +30 %</div>' : car.bal < 1 ? '<div class="bal down">🐢 Führungs-Bremse −10 %</div>' : '');
  $('center').textContent = race.phase === 'countdown' ? String(Math.ceil(race.countdown)) : (race.time < 0.9 ? 'LOS!' : (car.finished ? (solo ? `🏁 Im Ziel – ${fmt(car.finished.time)}! Für eine neue Fahrt die Seite neu laden.` : `🏁 Im Ziel – Platz ${car.finished.place}! Die anderen fahren noch …`) : ''));
}

// ---------------- Einzelspieler (?solo) ----------------
function startSolo() {
  const course = courseById(new URLSearchParams(location.search).get('course') || 'lang');   // z. B. ?solo&course=kurven
  for (const w of course.warnings) console.warn('Kurs-Warnung:', w);
  setupGame(course); document.body.classList.remove('done'); document.body.classList.add('ingame', 'solo');   // Einzelspieler: keine Items
  state.session = new LocalSession(state.world, course); Object.assign(snd, { cd: null, ph: null, lap: 0, fin: false });
  window.__game = { world: state.world, course, session: state.session };
  startLoop();
}

// ---------------- Mehrspieler ----------------
function rotateTexts() {
  const q = $('quote'), m = $('motto'); let i = 0, j = 0;
  const show = (el, t) => { el.style.opacity = 0; setTimeout(() => { el.textContent = t; el.style.opacity = 1; }, 400); };
  q.textContent = GREETINGS[0]; m.textContent = MOTTOS[0];
  setInterval(() => { j = (j + 1) % MOTTOS.length; show(m, MOTTOS[j]); }, 5000);
  setInterval(() => { i = (i + 1) % GREETINGS.length; show(q, GREETINGS[i]); }, 9000);
}
function startOnline() {
  rotateTexts();
  const lobby = $('lobby'); lobby.classList.remove('hidden');
  let myKind = localStorage.getItem('ur-kind') || 'auto'; if (!KINDS[myKind]) myKind = 'auto';
  let swapOn = localStorage.getItem('ur-swap') === '1'; document.body.classList.toggle('swap', swapOn);
  let courses = [], colors = FALLBACK_COLORS, myColor = localStorage.getItem('ur-color') || FALLBACK_COLORS[Math.floor(Math.random() * 6)], joined = false, lobbyMsg = null, raceNo = 0;
  $('nameIn').value = localStorage.getItem('ur-name') || '';
  $('sayIn').value = $('sayIn2').value = localStorage.getItem('ur-say') || '';
  for (const id of ['sayIn', 'sayIn2']) $(id).onchange = e => { const v = e.target.value.trim(); $('sayIn').value = $('sayIn2').value = v; localStorage.setItem('ur-say', v); if (joined) net.send({ t: 'profile', say: v }); };
  // Token bleibt im Browser gespeichert: wer den Browser schließt und wiederkommt, bekommt sein Fahrzeug und seine Punkte zurück
  let token = localStorage.getItem('ur-token') || sessionStorage.getItem('ur-token') || (Math.random().toString(36).slice(2) + Date.now().toString(36));
  localStorage.setItem('ur-token', token);

  const drawSwatches = () => {
    for (const id of ['swatches', 'swatches2']) {
      const box = $(id); box.innerHTML = '';
      for (const c of colors) { const d = document.createElement('div'); d.className = 'sw' + (c === myColor ? ' sel' : ''); d.style.background = c; d.onclick = () => { myColor = c; localStorage.setItem('ur-color', c); drawSwatches(); if (joined) net.send({ t: 'profile', color: c }); }; box.appendChild(d); }
    }
  };
  const drawKinds = () => {
    for (const id of ['kinds', 'kinds2']) {
      const box = $(id); box.innerHTML = '';
      for (const [k, v] of Object.entries(KINDS)) { const b = document.createElement('button'); b.className = 'kb' + (k === myKind ? ' sel' : ''); b.innerHTML = `<span class="ic">${v.icon}</span>${v.name}`; b.onclick = () => { myKind = k; localStorage.setItem('ur-kind', k); drawKinds(); if (joined) net.send({ t: 'profile', kind: k }); }; box.appendChild(b); }
    }
  };
  const opt = (ids, key, cls, inv = false) => {      // Schalter, der in localStorage gemerkt wird und eine Body-Klasse setzt
    const apply = v => { document.body.classList.toggle(cls, inv ? !v : v); };
    const stored = localStorage.getItem(key), cur = inv ? stored !== '0' : stored === '1'; apply(cur);
    for (const id of ids) { $(id).checked = cur; $(id).onchange = e => { localStorage.setItem(key, e.target.checked ? '1' : '0'); for (const j of ids) $(j).checked = e.target.checked; apply(e.target.checked); }; }
  };
  opt(['rot1', 'rot2'], 'ur-rot', 'norot', true);
  for (const id of ['swap', 'swap2']) { $(id).checked = swapOn; $(id).onchange = e => { swapOn = e.target.checked; localStorage.setItem('ur-swap', swapOn ? '1' : '0'); $('swap').checked = $('swap2').checked = swapOn; document.body.classList.toggle('swap', swapOn); }; }
  const drawLobby = () => {
    if (!lobbyMsg) return;
    $('cnt').textContent = lobbyMsg.players.length;
    $('plist').innerHTML = lobbyMsg.players.map(p => `<li class="${p.on ? '' : 'off'}"><span class="dot" style="background:${p.color}"></span>${KINDS[p.kind]?.icon || ''} ${p.name.replace(/[<>&]/g, '')}</li>`).join('');
    const busy = lobbyMsg.phase !== 'lobby';
    $('waitTitle').textContent = busy ? 'Siegerehrung läuft' : 'Warte auf den Start';
    $('waitInfo').textContent = busy ? 'Gleich geht es mit dem nächsten Rennen weiter.' : `Strecke: ${courses.find(c => c.id === lobbyMsg.settings.course)?.label || lobbyMsg.settings.course} · ${lobbyMsg.settings.laps} Runden – die Lehrkraft startet, sobald alle da sind.`;
  };
  const showLobby = () => { lobby.classList.remove('hidden'); $('joinBox').classList.toggle('hidden', joined); $('waitBox').classList.toggle('hidden', !joined); };
  drawSwatches(); drawKinds();

  const net = createNet(m => {
    switch (m.t) {
      case 'welcome':
        state.myId = m.id; colors = m.colors; courses = m.courses; joined = true; if (!colors.includes(myColor)) myColor = colors[0];
        drawSwatches(); $('nameIn2').value = $('nameIn').value; showLobby(); break;
      case 'lobby': lobbyMsg = m; drawLobby(); break;
      case 'start': onStart(m); break;
      case 's': state.session?.onState(m); break;
      case 'reset': state.session?.reset(m.x, m.y, m.h); break;
      case 'fx': case 'ev': state.session?.onEvent(m); break;
      case 'results': onResults(m); break;
      case 'tolobby': toLobby(); break;
      case 'pinfo': state.session?.setInfo?.(m.p); if (m.p.id === state.myId && m.p.name) { $('nameIn').value = $('nameIn2').value = m.p.name; localStorage.setItem('ur-name', m.p.name); } break;
      case 'kicked': joined = false; token = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('ur-token', token); $('joinErr').textContent = 'Du wurdest von der Lehrkraft entfernt.'; toLobby(); break;
      case 'error': $('joinErr').textContent = m.msg; break;
    }
  }, st => {
    $('conn').classList.toggle('hidden', st !== 'reconnecting');
    if (st === 'open') { $('joinBtn').disabled = false; $('joinBtn').textContent = 'Los geht’s!'; if (joined) sendJoin(); }
    if (st === 'failed') {
      $('joinBtn').disabled = true; $('joinBtn').textContent = 'Kein Server erreichbar';
      $('joinErr').innerHTML = 'Der Spielserver ist nicht erreichbar (evtl. startet er gerade – kurz warten und Seite neu laden). <a href="?solo" style="color:#ffd54f">Alleine fahren</a>';
    }
  });
  const sendJoin = () => net.send({ t: 'join', name: $('nameIn').value.trim() || 'Fahrer', color: myColor, kind: myKind, token, say: $('sayIn').value.trim() });
  $('joinBtn').onclick = () => { const n = $('nameIn').value.trim(); if (!n) { $('joinErr').textContent = 'Bitte einen Namen eingeben.'; return; } localStorage.setItem('ur-name', n); $('joinErr').textContent = ''; sendJoin(); };
  $('nameIn').onkeydown = e => { if (e.key === 'Enter') $('joinBtn').click(); };
  $('nameIn2').onchange = () => { const n = $('nameIn2').value.trim(); if (n) { localStorage.setItem('ur-name', n); net.send({ t: 'profile', name: n }); } };

  function onStart(m) {
    if (state.session && state.session.raceNo === m.no) return;           // erneute Verbindung während des Rennens
    state.podium?.stop(); state.podium = null;
    let course; try { course = courseById(m.course, m.obstacles || 'mittel'); } catch (e) { return fail('Strecke konnte nicht gebaut werden: ' + e.message); }
    course.itemLevel = m.items || 'mittel';
    if (m.sig !== `${course.gates.length}:${Math.round(course.route.length)}:${course.barriers.length}:${placeBoxes(course, course.world, course.itemLevel).length}`) return fail('Die Kartendaten dieses Geräts passen nicht zum Server. Bitte Seite neu laden (Karte: ' + state.source + ').');
    setupGame(course); lobby.classList.add('hidden'); state.readInput.reset?.();
    state.session = new NetSession(state.world, course, state.myId, m.players, m.countdown, m.laps, o => net.send(o));
    state.session.raceNo = m.no; state.session.onFx = onFx; document.body.classList.remove('done'); document.body.classList.add('ingame'); lastItem = null; Object.assign(snd, { cd: null, ph: null, lap: 0, fin: false });
    window.__game = { world: state.world, course, session: state.session };
    startLoop();
  }
  function onResults(m) {
    state.podium?.stop();
    state.podium = showPodium($('podium'), m, state.myId, '<p class="muted" style="text-align:center">Die Lehrkraft startet die nächste Runde.</p>', () => audio.reveal());
  }
  function toLobby() {
    state.podium?.stop(); state.podium = null; state.session = null; state.readInput.reset?.(); document.body.classList.remove('ingame', 'done'); $('board').classList.add('hidden'); boardKey = ''; $('hud').innerHTML = ''; $('center').textContent = '';
    $('help').classList.add('hidden'); showLobby();
  }
}
boot().catch(e => { console.error(e); fail('Fehler beim Start:\n' + e.message); });
