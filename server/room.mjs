// Spiel-Raum (Lobby + Rennen). Reine Logik ohne Netzwerk: Verbindungen sind Objekte mit send(obj).
// Die Fahrphysik läuft im Browser jedes Spielers (flüssig, keine Verzögerung beim Lenken).
// Der Server prüft Position/Sprünge, zählt Checkpoints und Runden mit derselben Logik wie im Einzelspielermodus
// (Race._progress), bestimmt die Reihenfolge im Ziel und verteilt alles an alle.
import { Race } from '../public/src/shared/sim.mjs';
import { COURSES, courseConfig } from '../public/src/shared/config.mjs';
import { buildCourse } from '../public/src/shared/course.mjs';

export const COLORS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#8e24aa', '#ec407a', '#6d4c41', '#eceff1', '#212121', '#7cb342'];
const COUNTDOWN = 5, MAX_PLAYERS = 40, FINISH_TIMEOUT = 120;   // s nach dem ersten Zieleinlauf, dann werden Nachzügler gewertet (DNF)
const MAX_SPEED = 60, JUMP_SLACK = 8;                          // Plausibilitätsprüfung der gemeldeten Positionen

const cleanName = s => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const num = v => (Number.isFinite(v) ? v : 0);
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;

export class Room {
  constructor(world, { hostPassword, log = () => {} }) {
    this.world = world; this.hostPassword = hostPassword; this.log = log;
    this.courses = new Map();
    this.players = new Map();      // id -> {id, token, name, color, conn, connected, car, lastT}
    this.hosts = new Set();        // Verbindungen der Lehrkraft
    this.settings = { course: 'lang', laps: 3 };
    this.phase = 'lobby';          // lobby | countdown | running | finished
    this.nextId = 1; this.race = null; this.course = null; this.results = null; this.firstFinishAt = null; this.raceNo = 0;
  }

  // ---- Strecken (werden einmal gebaut und gemerkt) ----
  courseFor(id) {
    if (!this.courses.has(id)) this.courses.set(id, buildCourse(this.world, courseConfig(id)));
    return this.courses.get(id);
  }
  courseSig(c) { return `${c.gates.length}:${Math.round(c.route.length)}`; }

  // ---- Verbindungen ----
  connect(conn) { conn.role = null; }
  disconnect(conn) {
    this.hosts.delete(conn);
    const p = conn.player;
    if (!p || p.conn !== conn) return;
    p.connected = false; p.conn = null; p.dropAt = Date.now();
    if (this.phase === 'lobby') this.players.delete(p.id);       // in der Lobby sofort weg; im Rennen kann man sich wieder verbinden
    this.broadcastLobby(); this.checkEnd();
  }

  message(conn, m) {
    if (!m || typeof m !== 'object') return;
    switch (m.t) {
      case 'join': return this.onJoin(conn, m);
      case 'host': return this.onHost(conn, m);
      case 'p': return this.onPos(conn, m);
      case 'profile': return this.onProfile(conn, m);
    }
    if (this.hosts.has(conn)) this.onHostCmd(conn, m);
  }

  onJoin(conn, m) {
    if (conn.player) return;
    const token = String(m.token || '').slice(0, 40);
    let p = token && [...this.players.values()].find(x => x.token === token);
    if (p) {                                                     // Wiederverbinden (z. B. WLAN-Aussetzer)
      if (p.conn && p.conn !== conn) { p.conn.player = null; try { p.conn.close?.(); } catch {} }
      p.conn = conn; p.connected = true; conn.player = p;
    } else {
      if (this.players.size >= MAX_PLAYERS) return conn.send({ t: 'error', msg: 'Der Raum ist voll.' });
      p = { id: this.nextId++, token: token || Math.random().toString(36).slice(2), name: this.uniqueName(cleanName(m.name) || 'Fahrer'), color: this.validColor(m.color), conn, connected: true, car: null, lastT: 0 };
      this.players.set(p.id, p); conn.player = p;
    }
    conn.send({ t: 'welcome', id: p.id, token: p.token, colors: COLORS, courses: COURSES.map(c => ({ id: c.id, label: c.label })) });
    this.sendPhaseTo(p);
    this.broadcastLobby();
  }
  uniqueName(base) {
    const used = new Set([...this.players.values()].map(p => p.name.toLowerCase()));
    let n = base, i = 2; while (used.has(n.toLowerCase())) n = `${base.slice(0, 11)} ${i++}`;
    return n;
  }
  validColor(c) { return COLORS.includes(c) ? c : COLORS[this.players.size % COLORS.length]; }
  onProfile(conn, m) {
    const p = conn.player; if (!p || this.phase !== 'lobby') return;
    if (m.name !== undefined) { const n = cleanName(m.name); if (n) { this.players.delete(p.id); p.name = this.uniqueName(n); this.players.set(p.id, p); } }
    if (m.color !== undefined) p.color = this.validColor(m.color);
    this.broadcastLobby();
  }
  onHost(conn, m) {
    if (!this.hostPassword || String(m.pass) !== this.hostPassword) return conn.send({ t: 'hostdenied' });
    this.hosts.add(conn);
    conn.send({ t: 'hostok', courses: COURSES.map(c => ({ id: c.id, label: c.label })), colors: COLORS });
    conn.send(this.lobbyMsg()); if (this.results) conn.send(this.results);
  }

  // ---- Befehle der Lehrkraft ----
  onHostCmd(conn, m) {
    if (m.t === 'setup' && this.phase === 'lobby') {
      if (COURSES.some(c => c.id === m.course)) this.settings.course = m.course;
      const l = Math.round(Number(m.laps)); if (l >= 1 && l <= 20) this.settings.laps = l;
      this.broadcastLobby();
    } else if (m.t === 'kick') {
      const p = this.players.get(m.id); if (!p) return;
      p.conn?.send({ t: 'kicked' }); try { p.conn?.close?.(); } catch {}
      this.players.delete(p.id); this.broadcastLobby(); this.checkEnd();
    } else if (m.t === 'start') this.start();
    else if (m.t === 'end' && (this.phase === 'running' || this.phase === 'countdown')) this.finishRace(true);
    else if (m.t === 'lobby' && (this.phase === 'finished' || this.phase === 'countdown' || this.phase === 'running')) this.toLobby();
  }

  start() {
    if (this.phase !== 'lobby') return;
    for (const [id, p] of this.players) if (!p.connected) this.players.delete(id);
    if (!this.players.size) return;
    let course; try { course = this.courseFor(this.settings.course); } catch (e) { return this.hosts.forEach(h => h.send({ t: 'error', msg: 'Strecke nicht baubar: ' + e.message })); }
    this.course = course; this.race = new Race(this.world, course); this.race.laps = this.settings.laps; this.race.countdown = COUNTDOWN;
    this.results = null; this.firstFinishAt = null; this.raceNo++;
    const order = [...this.players.values()]; let slot = 0;
    for (const p of order) {
      p.slot = slot++; p.car = this.race.addCar(p.id); p.lastT = 0; p.car.lapStart = 0;
      p.lastGood = { x: p.car.x, y: p.car.y };
    }
    this.phase = 'countdown';
    const msg = { t: 'start', no: this.raceNo, course: this.settings.course, laps: this.settings.laps, countdown: COUNTDOWN, sig: this.courseSig(course),
      players: order.map(p => ({ id: p.id, name: p.name, color: p.color, slot: p.slot })) };
    this.broadcast(msg); this.broadcastLobby();
    this.log(`Rennen ${this.raceNo}: ${order.length} Fahrer, Strecke ${this.settings.course}, ${this.settings.laps} Runden`);
  }

  toLobby() {
    this.phase = 'lobby'; this.race = null; this.course = null; this.results = null;
    for (const [id, p] of this.players) { p.car = null; if (!p.connected) this.players.delete(id); }
    this.broadcast({ t: 'tolobby' }); this.broadcastLobby();
  }

  // ---- Positionen der Spieler ----
  onPos(conn, m) {
    const p = conn.player; if (!p || !p.car || this.phase !== 'running') return;
    const car = p.car, now = Date.now(), dt = Math.min((now - (p.lastT || now - 50)) / 1000, 1);
    const x = num(m.x), y = num(m.y);
    if (m.tp) {                                                   // Zurücksetzen (Taste R): nur nahe am letzten Checkpoint erlaubt
      const gs = this.course.gates, g = gs[(car.next - 1 + gs.length) % gs.length];
      if (Math.hypot(x - g.x, y - g.y) > 15) return this.reset(p);
    } else if (Math.hypot(x - car.x, y - car.y) > MAX_SPEED * dt + JUMP_SLACK) return this.reset(p);
    p.lastT = now;
    const px = car.x, py = car.y; car.x = x; car.y = y; car.heading = num(m.h); car.vx = num(m.vx); car.vy = num(m.vy);
    if (!m.tp && !car.finished) this.race._progress(car, px, py);
    if (car.finished && this.firstFinishAt === null) this.firstFinishAt = this.race.time;
  }
  reset(p) { p.conn?.send({ t: 'reset', x: r1(p.car.x), y: r1(p.car.y), h: r2(p.car.heading) }); }

  // ---- Takt (ca. 15 Hz) ----
  tick(dt) {
    if (!this.race) return;
    if (this.phase === 'countdown') {
      this.race.countdown -= dt;
      if (this.race.countdown <= 0) { this.phase = 'running'; this.race.phase = 'running'; this.race.time = 0; }
    } else if (this.phase === 'running') {
      this.race.time += dt;
      if (this.firstFinishAt !== null && this.race.time - this.firstFinishAt > FINISH_TIMEOUT) return this.finishRace(false);
      this.checkEnd();
    }
    if (this.phase === 'countdown' || this.phase === 'running') this.sendState();
  }

  standings() {   // Platzierung: erst Zieleinlauf, dann Fortschritt (Runde, Checkpoint, Abstand zum nächsten Checkpoint)
    const gs = this.course.gates;
    const list = [...this.players.values()].filter(p => p.car).map(p => {
      const c = p.car, g = gs[c.next];
      return { p, key: c.finished ? 1e9 - c.finished.place : (c.lap * gs.length + (c.next === 0 ? gs.length : c.next)) * 1000 - Math.hypot(c.x - g.x, c.y - g.y) / 10 };
    });
    list.sort((a, b) => b.key - a.key);
    return list.map(e => e.p);
  }

  sendState() {
    const order = this.standings(), rankOf = new Map(order.map((p, i) => [p.id, i + 1]));
    const cars = order.map(p => [p.id, r1(p.car.x), r1(p.car.y), r2(p.car.heading), r1(p.car.vx), r1(p.car.vy)]);
    const base = { t: 's', ph: this.phase, cd: r2(Math.max(0, this.race.countdown)), time: r2(this.race.time), cars, n: order.length };
    for (const p of this.players.values()) if (p.conn && p.car) {
      const c = p.car;
      p.conn.send({ ...base, me: { rank: rankOf.get(p.id), lap: c.lap, next: c.next, fin: c.finished, best: c.best, laps: c.lapTimes.map(r2), lapStart: r2(c.lapStart) } });
    }
    if (this.hosts.size) {
      const board = order.map(p => ({ id: p.id, name: p.name, color: p.color, lap: p.car.lap, fin: p.car.finished, best: p.car.best, on: p.connected }));
      for (const h of this.hosts) h.send({ ...base, cars: [], board });
    }
  }

  checkEnd() {
    if (this.phase !== 'running' && this.phase !== 'countdown') return;
    const racers = [...this.players.values()].filter(p => p.car);
    if (!racers.length) return this.toLobby();
    const active = racers.filter(p => p.connected);
    if (this.phase === 'running' && active.length && active.every(p => p.car.finished)) this.finishRace(false);
    else if (!active.length && this.phase === 'running') this.finishRace(true);
  }

  finishRace(forced) {
    if (this.phase === 'finished' || !this.race) return;
    const order = this.standings();
    const list = order.map((p, i) => ({ id: p.id, name: p.name, color: p.color, place: i + 1, finished: !!p.car.finished,
      time: p.car.finished ? r2(p.car.finished.time) : null, best: p.car.best === null ? null : r2(p.car.best), lap: p.car.lap }));
    this.phase = 'finished';
    this.results = { t: 'results', laps: this.settings.laps, course: this.settings.course, forced: !!forced, list };
    this.broadcast(this.results); this.broadcastLobby();
    this.log(`Rennen beendet: ${list.filter(l => l.finished).length}/${list.length} im Ziel`);
  }

  // ---- Nachrichten ----
  lobbyMsg() {
    return { t: 'lobby', phase: this.phase, settings: this.settings, raceNo: this.raceNo,
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, color: p.color, on: p.connected })) };
  }
  broadcastLobby() { const m = this.lobbyMsg(); for (const p of this.players.values()) p.conn?.send(m); for (const h of this.hosts) h.send(m); }
  broadcast(m) { for (const p of this.players.values()) p.conn?.send(m); for (const h of this.hosts) h.send(m); }
  sendPhaseTo(p) {            // wer sich (wieder) verbindet, bekommt den aktuellen Stand
    if (this.phase === 'lobby') return;
    if (p.car) {
      p.conn.send({ t: 'start', no: this.raceNo, course: this.settings.course, laps: this.settings.laps, countdown: Math.max(0, this.race.countdown), rejoin: true, sig: this.courseSig(this.course),
        players: [...this.players.values()].filter(q => q.car).map(q => ({ id: q.id, name: q.name, color: q.color, slot: q.slot })) });
      p.conn.send({ t: 'reset', x: r1(p.car.x), y: r1(p.car.y), h: r2(p.car.heading) });
      if (this.results) p.conn.send(this.results);
    }
  }
}
