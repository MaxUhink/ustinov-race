// Spiel-Sitzungen: LocalSession (Einzelspieler, ?solo) und NetSession (Mehrspieler) mit derselben Schnittstelle für main.mjs.
import { Race } from '../shared/sim.mjs';

export class LocalSession {
  constructor(world, course, localId = 'local') {
    this.localId = localId; this.race = new Race(world, course); this.race.addCar(localId);
    this.acc = 0; this.DT = 1 / 60;
  }
  get me() { return this.race.cars.get(this.localId); }
  update(frameDt, input) {
    this.acc = Math.min(this.acc + frameDt, 0.25);
    while (this.acc >= this.DT) { this.race.setInput(this.localId, input); this.race.step(this.DT); this.acc -= this.DT; }
  }
  respawn() { this.race.respawn(this.localId); }
}

// ---------------------------------------------------------------------------------------------------------------
// Mehrspieler-Sitzung. Das eigene Auto wird lokal simuliert (direkte Steuerung, keine Verzögerung), die Position geht ~20x/s an den
// Server. Der Server zählt Checkpoints/Runden/Platzierung und liefert die Positionen der anderen (werden hier weich nachgeführt).
import { stepCar, createCar, NO_INPUT } from '../shared/sim.mjs';
import { placeBoxes } from '../shared/items.mjs';

export class NetSession {
  constructor(world, course, localId, players, countdown, laps, send) {
    this.world = world; this.course = course; this.localId = localId; this.send = send; this.DT = 1 / 60; this.acc = 0; this.sendAcc = 0; this.tp = false;
    this.race = { world, course, cars: new Map(), phase: 'countdown', countdown, time: 0, laps };
    this.rank = null; this.total = players.length; this.info = new Map();
    for (const p of players) {
      const car = createCar(p.id, course.spawn(p.slot)); car.name = p.name; car.color = p.color; car.kind = p.kind; this.race.cars.set(p.id, car); this.info.set(p.id, p);
    }
    this.me = this.race.cars.get(localId); this.mark = performance.now(); this.base = { countdown, time: 0 };
    this.me.tx = this.me.x; this.me.ty = this.me.y;
    this.boxes = placeBoxes(course, world, course.itemLevel || 'mittel'); this.taken = new Set(); this.rockets = []; this.item = null; this.useLock = 0; this.onFx = null; this.openB = []; this.openSet = new Set(); this.limit = null;
  }
  update(frameDt, input) {
    const r = this.race, now = performance.now(), el = (now - this.mark) / 1000;
    if (r.phase === 'countdown') r.countdown = Math.max(0, this.base.countdown - el); else r.time = this.base.time + el;
    const running = r.phase === 'running';
    this.acc = Math.min(this.acc + frameDt, 0.25);
    while (this.acc >= this.DT) { stepCar(this.me, running ? input : NO_INPUT, this.DT, this.world); this.acc -= this.DT; }
    if (this.me.touched !== undefined) {         // Absperrung berührt -> Server öffnet sie 3 s für alle anderen
      const i = this.me.touched; this.me.touched = undefined;
      if (running && !this.me.finished && !this.openSet.has(i) && !(this.touchLock?.[i] > now)) { (this.touchLock ||= {})[i] = now + 3500; this.send({ t: 'bh', i }); }
    }
    if (this.me.ramT > 0) this.me.ramT -= frameDt;
    if (this.bumpT > 0) { this.bumpT -= frameDt; if (running && !this.me.finished && !(this.me.ramT > 0)) this.bump(); }
    if (running && !this.me.finished && !(this.me.ramT > 0)) this.rammed();
    for (const c of r.cars.values()) {          // andere Autos: zum letzten bekannten Stand (+ Bewegung) hinziehen
      if (c === this.me || c.tx === undefined) continue;
      const age = Math.min((now - c.tAt) / 1000, 0.4), k = Math.min(1, frameDt * 10);
      c.x += (c.tx + c.vx * age - c.x) * k; c.y += (c.ty + c.vy * age - c.y) * k;
      let d = c.th - c.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); c.heading += d * k;
      c.speed = Math.hypot(c.vx, c.vy);
      c.spin = (c.flags & 1) ? (c.spin || 0) + 14 * frameDt : 0;
    }
    this.sendAcc += frameDt;
    if (this.sendAcc >= 0.05) {
      this.sendAcc = 0; const m = this.me;
      if (running) this.send({ t: 'p', x: +m.x.toFixed(2), y: +m.y.toFixed(2), h: +m.heading.toFixed(3), vx: +m.vx.toFixed(2), vy: +m.vy.toFixed(2), tp: this.tp ? 1 : undefined });
      this.tp = false;
    }
  }
  onState(m) {          // {ph, cd, time, cars:[[id,x,y,h,vx,vy]...], me:{...}}
    const r = this.race, was = r.phase; r.phase = m.ph; this.mark = performance.now(); this.base = { countdown: m.cd, time: m.time };
    if (m.ph === 'running' && was !== 'running') r.time = m.time;
    this.total = m.n || this.total;
    for (const a of m.cars || []) {
      if (a[0] === this.localId) continue;
      let c = r.cars.get(a[0]);
      if (!c) { const p = this.info.get(a[0]) || { name: '?', color: '#999' }; c = createCar(a[0], { x: a[1], y: a[2], heading: a[3] }); c.name = p.name; c.color = p.color; c.kind = p.kind; r.cars.set(a[0], c); }
      c.tx = a[1]; c.ty = a[2]; c.th = a[3]; c.vx = a[4]; c.vy = a[5]; c.flags = a[6] | 0; c.tAt = performance.now();
      if (Math.hypot(c.tx - c.x, c.ty - c.y) > 25) { c.x = c.tx; c.y = c.ty; c.heading = c.th; }
    }
    this.order = (m.cars || []).map(a => ({ id: a[0], fin: !!(a[6] & 4) }));
    this.taken = new Set(m.bx || []); this.rockets = m.rk || [];
    this.openB = m.ob || []; this.openSet = new Set(this.openB.map(o => o[0]));
    this.me.open = new Set(this.openB.filter(o => o[1] !== this.localId).map(o => o[0]));    // eigene Berührung öffnet nicht für einen selbst
    this.limit = m.lim ?? null;
    if (m.me) {
      const me = this.me; this.rank = m.me.rank; this.item = m.me.item || null;
      me.bal = m.me.bal || 1; me.lap = m.me.lap; me.next = m.me.next; me.finished = m.me.fin; me.best = m.me.best; me.lapTimes = m.me.laps; me.lapStart = m.me.lapStart;
    }
  }
  useItem() {
    if (!this.item || performance.now() < this.useLock || this.race.phase !== 'running') return;
    this.useLock = performance.now() + 350; this.send({ t: 'use' });
  }
  onEvent(m) {        // einmalige Meldungen vom Server: {t:'fx'|'ev', k, ...}
    const me = this.me;
    if (m.t === 'ev' && m.k === 'pick') this.item = m.item;
    if (m.t === 'fx') {
      if (m.k === 'boost') me.boostT = m.d;
      else if (m.k === 'stun') me.stunT = m.d;
      else if (m.k === 'mass') { me.mul = m.mul; me.mulT = m.d; }
      else if (m.k === 'bump') this.bumpT = m.d;
      else if (m.k === 'ram') me.ramT = m.d;
    }
    this.onFx && this.onFx(m);
  }
  bump() {              // Lehrer-Effekt Rempeln: das eigene Fahrzeug prallt von anderen ab (jeder Browser rechnet für sein Fahrzeug)
    const me = this.me, R2 = 3.8;
    for (const c of this.race.cars.values()) {
      if (c === me || c.finished || c.tx === undefined) continue;
      let dx = me.x - c.x, dy = me.y - c.y, d = Math.hypot(dx, dy);
      if (d >= R2) continue;
      if (d < 0.01) { dx = Math.cos(me.heading + 1.57); dy = Math.sin(me.heading + 1.57); d = 1; }
      const nx = dx / d, ny = dy / d;
      me.x += nx * (R2 - d); me.y += ny * (R2 - d);
      const rel = (me.vx - (c.vx || 0)) * nx + (me.vy - (c.vy || 0)) * ny;     // < 0: aufeinander zu
      if (rel < 0) { const j = -rel * 0.9 + 2; me.vx += nx * j; me.vy += ny * j; }
      else { me.vx += nx * 2; me.vy += ny * 2; }
    }
  }
  rammed() {            // Rammbock: Fahrzeuge mit aktivem Rammbock schieben mich kräftig weg (sie selbst werden nicht geschoben)
    const me = this.me, R2 = 4.0;
    for (const c of this.race.cars.values()) {
      if (c === me || !(c.flags & 8) || c.tx === undefined) continue;
      let dx = me.x - c.x, dy = me.y - c.y, d = Math.hypot(dx, dy);
      if (d >= R2) continue;
      if (d < 0.01) { dx = -Math.sin(c.heading); dy = Math.cos(c.heading); d = 1; }
      const nx = dx / d, ny = dy / d;
      me.x += nx * (R2 - d); me.y += ny * (R2 - d);
      const rel = (me.vx - (c.vx || 0)) * nx + (me.vy - (c.vy || 0)) * ny;
      const j = Math.max(0, -rel) * 1.3 + 9; me.vx += nx * j; me.vy += ny * j;
      if (!this._ramHit || performance.now() > this._ramHit) { this._ramHit = performance.now() + 800; this.onFx?.({ t: 'ev', k: 'rammed', by: c.name }); }
    }
  }
  setInfo(p) {          // Name/Farbe/Fahrzeug eines Spielers (neu beigetreten oder umbenannt)
    const old = this.info.get(p.id) || {}; const q = { ...old, ...p }; this.info.set(p.id, q);
    const c = this.race.cars.get(p.id); if (c) { c.name = q.name; c.color = q.color; c.kind = q.kind; }
  }
  removeCar(id) { if (id !== this.localId) this.race.cars.delete(id); }
  reset(x, y, h) { const m = this.me; Object.assign(m, { x, y, heading: h, vx: 0, vy: 0, speed: 0, steer: 0 }); }
  respawn() {
    const gs = this.course.gates, m = this.me, g = gs[(m.next - 1 + gs.length) % gs.length];
    Object.assign(m, { x: g.x, y: g.y, heading: Math.atan2(g.ty, g.tx), vx: 0, vy: 0, speed: 0, steer: 0 }); this.tp = true; this.sendAcc = 1;
  }
}
