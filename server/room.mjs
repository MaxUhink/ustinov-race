// Spiel-Raum (Lobby + Rennen). Reine Logik ohne Netzwerk: Verbindungen sind Objekte mit send(obj).
// Die Fahrphysik läuft im Browser jedes Spielers (flüssig, keine Verzögerung beim Lenken).
// Der Server prüft Position/Sprünge, zählt Checkpoints und Runden mit derselben Logik wie im Einzelspielermodus
// (Race._progress), bestimmt die Reihenfolge im Ziel und verteilt alles an alle.
import crypto from 'node:crypto';
import { Race } from '../public/src/shared/sim.mjs';
import { COURSES, courseConfig } from '../public/src/shared/config.mjs';
import { buildCourse } from '../public/src/shared/course.mjs';
import { buildArena, dummyPose } from '../public/src/shared/arena.mjs';
import { Soccer, TEAM_COLOR, TEAM_NAME } from './soccer.mjs';
const MODES = ['race', 'soccer', 'practice'], TEAM_MODES = ['zufall', 'wahl', 'lehrer'];
import { ITEM, ITEMS, placeBoxes, DENSITY, rollRandom } from '../public/src/shared/items.mjs';
const LEVELS = Object.keys(DENSITY);    // wenig | mittel | viel

// Ausgleich (ab 15 s Rennzeit): die letzten ~20 % der noch fahrenden Spieler +30 % Tempo, die ersten drei (höchstens die Hälfte) −10 %
export function balanceCounts(n) {
  if (n < 2) return { slow: 0, fast: 0 };
  const slow = Math.min(3, Math.floor(n / 2)), fast = Math.min(Math.max(1, Math.round(n * 0.2)), n - slow);
  return { slow, fast };
}
export const COLORS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#8e24aa', '#ec407a', '#6d4c41', '#eceff1', '#212121', '#7cb342'];
// Punkte für die Gesamtwertung (Formel-1-Art); ab Platz 10 gibt es 1 Punkt fürs Ankommen, nicht im Ziel = 0
export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2];
export const pointsFor = place => (place <= POINTS.length ? POINTS[place - 1] : 1);
const COUNTDOWN = 3, MAX_PLAYERS = 40, FINISH_TIMEOUT = 120;   // s nach dem ersten Zieleinlauf, dann werden Nachzügler gewertet (DNF)
const MAX_SPEED = 130, JUMP_SLACK = 8;                         // Plausibilitätsprüfung (31 m/s × Boost 1,45 × Lehrer-Effekt 2 × Aufholjagd 1,3 ≈ 117 m/s)
const HOST_TRIES = 10, HOST_LOCK_MS = 30000;                    // Schutz gegen Passwort-Raten
const same = (a, b) => { const h = s => crypto.createHash('sha256').update(String(s)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };

export const KINDS = ['auto', 'sport', 'moto', 'scooter', 'bike', 'horse', 'squirrel', 'snail'];
const cleanSay = s => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
const cleanName = s => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const num = v => (Number.isFinite(v) ? v : 0);
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;

export class Room {
  constructor(makeWorld, { hostPassword, log = () => {} }) {
    this.makeWorld = makeWorld; this.hostPassword = hostPassword; this.log = log;
    this.courses = new Map();
    this.players = new Map();      // id -> {id, token, name, color, conn, connected, car, lastT}
    this.hosts = new Set();        // Verbindungen der Lehrkraft
    this.settings = { course: 'lang', laps: 3, grid: false, obstacles: 'mittel', items: 'mittel', mode: 'race', teamMode: 'zufall', teamRace: false, endType: 'zeit', endValue: 3 };
    this.soccer = new Soccer(this); this.dummies = []; this.swaps = new Map();   // grid: Startaufstellung nach dem letzten Rennen (Führende hinten)
    this.totals = new Map(); this.teamTotals = { r: 0, b: 0 }; this.teamRaces = 0; this.raceTeams = false;       // Gesamtwertung: token -> {name, color, kind, points, races, wins}
    this.lastOrder = [];           // Tokens in der Reihenfolge des letzten Rennens
    this.phase = 'lobby';          // lobby | countdown | running | finished
    this.fails = []; this.lockUntil = 0;
    this.nextId = 1; this.race = null; this.course = null; this.results = null; this.firstFinishAt = null; this.raceNo = 0;
  }

  // ---- Strecken (werden einmal gebaut und gemerkt) ----
  arenaFor(kind) {
    const key = 'arena:' + kind;
    if (!this.courses.has(key)) { const { world, course } = buildArena(kind); course.world = world; this.courses.set(key, course); }
    return this.courses.get(key);
  }
  get arena() { return this.course?.arena || null; }
  lobbyTeams() { return this.settings.mode === 'soccer' || (this.settings.mode === 'race' && this.settings.teamRace); }   // Teams in der Lobby (Fußball oder Team-Rennen)
  teamsOn() { return this.arena === 'soccer' || !!this.raceTeams; }                                                      // Teams im laufenden Spiel
  // ---- Teams (Fußball) ----
  balanceTeam() { const n = { r: 0, b: 0 }; for (const p of this.players.values()) if (p.team) n[p.team]++; return n.r <= n.b ? 'r' : 'b'; }
  autoTeams(all = false) {
    if (all) { const ps = [...this.players.values()].sort(() => Math.random() - 0.5); ps.forEach((p, i) => p.team = i % 2 ? 'b' : 'r'); }
    else for (const p of this.players.values()) if (!p.team) p.team = this.balanceTeam();
  }
  courseFor(id, obstacles = 'mittel') {
    // Jede Strecke (und Hindernis-Menge) bekommt eine eigene Welt (der Kursbau fügt Absperrungen als Hindernisse hinzu)
    const key = id + ':' + obstacles;
    if (!this.courses.has(key)) { const world = this.makeWorld(); const course = buildCourse(world, { ...courseConfig(id), obstacles }); course.world = world; this.courses.set(key, course); }
    return this.courses.get(key);
  }
  courseSig(c) { return `${c.gates.length}:${Math.round(c.route.length)}:${c.barriers.length}`; }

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
      case 'use': return this.useItem(conn.player);
      case 'bh': return this.barrierHit(conn.player, m.i);
      case 'ab': return conn.player?.car && this.arena === 'soccer' && this.soccer.ability(conn.player, m.k);
      case 'shoot': return conn.player?.car && this.arena === 'soccer' && this.soccer.shoot(conn.player, m.p);
      case 'team': return this.chooseTeam(conn.player, m.team);
      case 'swapreq': return this.swapRequest(conn.player, m.id);
      case 'swapans': return this.swapAnswer(conn.player, m.from, m.ok);
    }
    if (this.hosts.has(conn)) this.onHostCmd(conn, m);
  }

  onJoin(conn, m) {
    if (conn.player) { const p = conn.player; conn.send({ t: 'welcome', id: p.id, token: p.token, colors: COLORS, courses: COURSES.map(c => ({ id: c.id, label: c.label })) }); this.sendPhaseTo(p); return; }   // doppelt geklickt: Antwort wiederholen
    const token = String(m.token || '').slice(0, 40);
    let p = token && [...this.players.values()].find(x => x.token === token);
    if (p) {                                                     // Wiederverbinden (z. B. WLAN-Aussetzer)
      if (p.conn && p.conn !== conn) { p.conn.player = null; try { p.conn.close?.(); } catch {} }
      p.conn = conn; p.connected = true; conn.player = p;
      if (this.phase === 'lobby') {                                 // neue Wahl (Name/Farbe/Fahrzeug) beim erneuten Beitritt übernehmen
        const n = cleanName(m.name); if (n && n !== p.name) { this.players.delete(p.id); p.name = this.uniqueName(n); this.players.set(p.id, p); }
        if (COLORS.includes(m.color)) p.color = m.color; if (KINDS.includes(m.kind)) p.kind = m.kind;
        this.setSay(p, m.say);
      }
    } else {
      if (this.players.size >= MAX_PLAYERS) return conn.send({ t: 'error', msg: 'Der Raum ist voll.' });
      p = { id: this.nextId++, token: token || Math.random().toString(36).slice(2), name: this.uniqueName(cleanName(m.name) || 'Fahrer'), color: this.validColor(m.color), kind: KINDS.includes(m.kind) ? m.kind : 'auto', conn, connected: true, car: null, lastT: 0 };
      this.players.set(p.id, p); conn.player = p; this.setSay(p, m.say); p.team = null;
      if (this.lobbyTeams() && this.settings.teamMode === 'zufall') p.team = this.balanceTeam();
      if (this.phase === 'countdown' || this.phase === 'running') this.lateJoin(p);   // Nachzügler steigen hinten ins laufende Rennen ein
    }
    conn.send({ t: 'welcome', id: p.id, token: p.token, colors: COLORS, courses: COURSES.map(c => ({ id: c.id, label: c.label })) });
    this.sendPhaseTo(p);
    this.broadcastLobby();
  }
  uniqueName(base, self = null) {
    const used = new Set([...this.players.values()].filter(p => p !== self).map(p => p.name.toLowerCase()));
    let n = base, i = 2; while (used.has(n.toLowerCase())) n = `${base.slice(0, 11)} ${i++}`;
    return n;
  }
  prepCar(p, slot) {
    p.slot = slot; p.item = null; p.boostUntil = 0; p.stunUntil = 0; p.ramUntil = 0; p.starUntil = 0; p.car = this.race.addCar(p.id, slot); p.lastT = 0; p.car.lapStart = this.race.time;
    p.lastGood = { x: p.car.x, y: p.car.y };
  }
  lateJoin(p) {
    if (this.teamsOn() && !p.team) p.team = this.balanceTeam();
    const slot = Math.max(-1, ...[...this.players.values()].filter(q => q.car).map(q => q.slot)) + 1;
    this.prepCar(p, slot);
    if (this.arena) { const pose = this.course.spawn(this.arena === 'soccer' ? [...this.players.values()].filter(q => q.car && q.team === p.team).length - 1 : slot, p.team); Object.assign(p.car, pose); p.p0 = pose; }
    if (this.arena === 'soccer') p.cd = { boost: 0, rocket: 0, shield: 0 }, p.shieldUntil = 0, p.contact = 0;
    this.broadcast({ t: 'pinfo', p: this.pubInfo(p) });
    this.log(`${p.name} steigt ins laufende Rennen ein (Startplatz ${slot + 1})`);
  }
  chooseTeam(p, team) {        // „Selbst wählen“: einmal beitreten, danach fest (Tausch nur über Anfrage); max. 1 Spieler Unterschied
    if (!p || this.phase !== 'lobby' || !this.lobbyTeams() || this.settings.teamMode !== 'wahl' || p.team || !TEAM_COLOR[team]) return;
    const n = { r: 0, b: 0 }; for (const q of this.players.values()) if (q.team) n[q.team]++;
    if (n[team] > n[team === 'r' ? 'b' : 'r']) return p.conn?.send({ t: 'ev', k: 'msg', text: `Team ${TEAM_NAME[team]} ist gerade voller – bitte das andere wählen.` });
    p.team = team; this.broadcastLobby();
  }
  swapRequest(p, id) {         // Tausch mit einem Spieler aus dem anderen Team: der andere muss zustimmen
    const q = this.players.get(id);
    if (!p || !q || this.phase !== 'lobby' || !p.team || !q.team || p.team === q.team) return;
    this.swaps.set(q.id, p.id); q.conn?.send({ t: 'swapreq', from: p.id, name: p.name, team: p.team });
    p.conn?.send({ t: 'ev', k: 'msg', text: `Tauschanfrage an ${q.name} gesendet.` });
  }
  swapAnswer(q, from, ok) {
    const p = this.players.get(from); if (!q || !p || this.swaps.get(q.id) !== from) return; this.swaps.delete(q.id);
    if (ok && this.phase === 'lobby' && p.team && q.team && p.team !== q.team) { [p.team, q.team] = [q.team, p.team]; this.broadcastLobby(); }
    p.conn?.send({ t: 'ev', k: 'msg', text: ok ? `${q.name} hat zugestimmt – ihr habt getauscht!` : `${q.name} möchte nicht tauschen.` });
  }
  // Siegerspruch: erscheint nur, wenn die Lehrkraft ihn freigegeben hat (Schutz vor beleidigenden Texten)
  setSay(p, s) { if (s === undefined) return; const t = cleanSay(s); if (t !== (p.say || '')) { p.say = t; p.sayOk = false; } }
  validColor(c) { return COLORS.includes(c) ? c : COLORS[this.players.size % COLORS.length]; }
  onProfile(conn, m) {
    const p = conn.player; if (!p || this.phase !== 'lobby') return;
    if (m.name !== undefined) { const n = cleanName(m.name); if (n) { this.players.delete(p.id); p.name = this.uniqueName(n); this.players.set(p.id, p); } }
    if (m.color !== undefined) p.color = this.validColor(m.color);
    if (KINDS.includes(m.kind)) p.kind = m.kind;
    if (m.say !== undefined) this.setSay(p, m.say);
    this.broadcastLobby();
  }
  onHost(conn, m) {
    const now = Date.now();
    if (now < this.lockUntil) return conn.send({ t: 'hostdenied', locked: Math.ceil((this.lockUntil - now) / 1000) });
    if (!this.hostPassword || !same(m.pass, this.hostPassword)) {
      this.fails = this.fails.filter(t => now - t < HOST_LOCK_MS); this.fails.push(now);
      if (this.fails.length >= HOST_TRIES) { this.lockUntil = now + HOST_LOCK_MS; this.fails = []; this.log('Host-Anmeldung 30 s gesperrt (zu viele Fehlversuche)'); }
      return conn.send({ t: 'hostdenied' });
    }
    this.hosts.add(conn);
    conn.send({ t: 'hostok', courses: COURSES.map(c => ({ id: c.id, label: c.label })), colors: COLORS });
    conn.send(this.lobbyMsg(true)); if (this.results) conn.send(this.results);
  }

  // ---- Befehle der Lehrkraft ----
  onHostCmd(conn, m) {
    if (m.t === 'setup' && this.phase === 'lobby') {
      if (COURSES.some(c => c.id === m.course)) this.settings.course = m.course;
      const l = Math.round(Number(m.laps)); if (l >= 1 && l <= 20) this.settings.laps = l;
      if (typeof m.grid === 'boolean') this.settings.grid = m.grid;
      if (LEVELS.includes(m.obstacles)) this.settings.obstacles = m.obstacles;
      if (LEVELS.includes(m.items)) this.settings.items = m.items;
      if (MODES.includes(m.mode)) this.settings.mode = m.mode;
      if (typeof m.teamRace === 'boolean') this.settings.teamRace = m.teamRace;
      if (TEAM_MODES.includes(m.teamMode) && m.teamMode !== this.settings.teamMode) {
        this.settings.teamMode = m.teamMode;
        if (m.teamMode === 'zufall') this.autoTeams(true); else if (m.teamMode === 'wahl') for (const p of this.players.values()) p.team = null;
      }
      if (m.endType === 'zeit' || m.endType === 'tore') this.settings.endType = m.endType;
      const ev = Math.round(Number(m.endValue)); if (ev >= 1 && ev <= 15) this.settings.endValue = ev;
      if (this.lobbyTeams() && this.settings.teamMode === 'zufall') this.autoTeams();
      this.broadcastLobby();
    } else if (m.t === 'kick') {
      const p = this.players.get(m.id); if (!p) return;
      p.conn?.send({ t: 'kicked' }); try { p.conn?.close?.(); } catch {}
      this.players.delete(p.id); this.broadcastLobby(); this.checkEnd();
    } else if (m.t === 'rename') {
      const p = this.players.get(m.id), n = cleanName(m.name); if (!p || !n) return;
      p.name = this.uniqueName(n, p); const tot = this.totals.get(p.token); if (tot) tot.name = p.name;
      this.broadcast({ t: 'pinfo', p: { id: p.id, name: p.name, color: p.color, kind: p.kind } }); this.broadcastLobby();
    } else if (m.t === 'say') {                  // Spruch freigeben (ok) oder löschen
      const list = m.all ? [...this.players.values()].filter(p => p.say) : [this.players.get(m.id)].filter(Boolean);
      for (const p of list) { if (m.ok) p.sayOk = true; else { p.say = ''; p.sayOk = false; } }
      this.broadcastLobby();
    } else if (m.t === 'setteam') {             // Lehrkraft setzt einen Spieler in ein Team (jederzeit in der Lobby)
      const p = this.players.get(m.id); if (p && this.phase === 'lobby' && (TEAM_COLOR[m.team] || m.team === null)) { p.team = m.team; this.broadcastLobby(); }
    } else if (m.t === 'shuffle') { if (this.phase === 'lobby') { this.autoTeams(true); this.broadcastLobby(); } }
    else if (m.t === 'ball' && this.arena === 'soccer' && this.phase === 'running' && this.soccer.pause <= 0) {
      const before = this.soccer.balls.length, n = this.soccer.setBalls(before + (m.d > 0 ? 1 : -1));
      if (n !== before) this.broadcast({ t: 'ev', k: 'msg', big: true, text: n > before ? `⚽ Achtung: Ein weiterer Ball ist im Spiel! (${n} Bälle)` : `⚽ Ein Ball wurde entfernt – noch ${n} ${n === 1 ? 'Ball' : 'Bälle'}.` });
    } else if (m.t === 'resetTotals') { this.totals.clear(); this.teamTotals = { r: 0, b: 0 }; this.teamRaces = 0; this.lastOrder = []; this.broadcastLobby(); }
    else if (m.t === 'fx') this.hostFx(m.k);
    else if (m.t === 'start') this.start();
    else if (m.t === 'end' && (this.phase === 'running' || this.phase === 'countdown')) this.finishRace(true);
    else if (m.t === 'lobby' && (this.phase === 'finished' || this.phase === 'countdown' || this.phase === 'running')) this.toLobby();
  }

  hostFx(k) {                 // Spezialeffekte der Lehrkraft für alle Fahrer
    if (this.phase !== 'running') return;
    const racers = [...this.players.values()].filter(p => p.car && !p.car.finished);
    if (k === 'fast' || k === 'slow') {
      const mul = k === 'fast' ? 2 : 0.5, d = k === 'fast' ? 5 : 3;
      for (const p of racers) p.conn?.send({ t: 'fx', k: 'mass', mul, d });
    } else if (k === 'bump') {
      for (const p of racers) p.conn?.send({ t: 'fx', k: 'bump', d: 3 });
    } else if (k === 'rockets') {
      for (const p of racers) { p.item = 'rocket'; p.conn?.send({ t: 'ev', k: 'pick', item: 'rocket' }); }
    } else return;
    this.log(`Lehrer-Effekt: ${k}`);
  }

  start() {
    if (this.phase !== 'lobby') return;
    for (const [id, p] of this.players) if (!p.connected) this.players.delete(id);
    if (!this.players.size) return;
    const mode = this.settings.mode;
    let course; try { course = mode === 'race' ? this.courseFor(this.settings.course, this.settings.obstacles) : this.arenaFor(mode); } catch (e) { return this.hosts.forEach(h => h.send({ t: 'error', msg: 'Strecke nicht baubar: ' + e.message })); }
    this.course = course; this.world = course.world; this.boxes = placeBoxes(course, this.world, this.settings.items); this.taken = new Map(); this.rockets = []; this.bananas = []; this.uid = 1; this.openB = new Map(); this.endAt = null;
    this.limitS = Math.max(30, Math.min(90, Math.round(course.route.length / 1000 * 50)));   // Zeitlimit 30–90 s je nach Streckenlänge (ca. 50 s pro km; mit Bremsen vor Kurven langsamer)
    this.sig = `${this.courseSig(course)}:${this.boxes.length}`;
    this.race = new Race(this.world, course); this.race.laps = this.settings.laps; this.race.countdown = COUNTDOWN;
    this.results = null; this.firstFinishAt = null; this.raceNo++;
    let order = [...this.players.values()];
    if (this.settings.grid && this.lastOrder.length) {        // Startaufstellung: Neue vorne, dann umgekehrte Reihenfolge des letzten Rennens (Sieger ganz hinten)
      const pos = new Map(this.lastOrder.map((tk, i) => [tk, i]));
      order = [...order.filter(p => !pos.has(p.token)), ...order.filter(p => pos.has(p.token)).sort((a, b) => pos.get(b.token) - pos.get(a.token))];
    }
    order.forEach((p, i) => this.prepCar(p, i));
    this.dummies = [];
    this.raceTeams = mode === 'race' && this.settings.teamRace;
    if (mode === 'soccer' || this.raceTeams) this.autoTeams();
    if (mode === 'soccer') this.soccer.start();
    if (mode === 'practice') for (let i = 0; i < 3; i++) {      // Übungsfahrzeuge als Ziele für Rakete & Co.
      const pose = dummyPose(i, 0), car = this.race.addCar(-(i + 1), 0); Object.assign(car, pose);
      this.dummies.push({ id: -(i + 1), name: `Übungsauto ${i + 1}`, color: '#9e9e9e', kind: 'auto', car, dummy: true, connected: true, stunUntil: 0, boostUntil: 0, ramUntil: 0 });
    }
    this.phase = 'countdown';
    const msg = { t: 'start', no: this.raceNo, mode, course: mode === 'race' ? this.settings.course : mode, obstacles: this.settings.obstacles, items: this.settings.items, laps: this.settings.laps, countdown: COUNTDOWN, sig: this.sig,
      players: [...order, ...this.dummies].map(p => this.pubInfo(p)) };
    this.broadcast(msg); this.broadcastLobby();
    this.log(`Rennen ${this.raceNo}: ${order.length} Fahrer, Strecke ${this.settings.course}, ${this.settings.laps} Runden`);
  }

  pubInfo(p) {      // was alle über einen Spieler wissen (im Fußball in Teamfarbe; Startpose für Fußball/Übungsplatz)
    return { id: p.id, name: p.name, color: this.teamsOn() && p.team ? TEAM_COLOR[p.team] : p.color, kind: p.kind, slot: p.slot, team: this.teamsOn() ? p.team : undefined,
      pose: this.arena && p.car ? { x: p.car.x, y: p.car.y, heading: p.car.heading } : undefined };
  }
  toLobby() {
    this.phase = 'lobby'; this.dummies = []; this.race = null; this.course = null; this.results = null;
    for (const [id, p] of this.players) { p.car = null; if (!p.connected) this.players.delete(id); }
    this.broadcast({ t: 'tolobby' }); this.broadcastLobby();
  }

  // ---- Positionen der Spieler ----
  onPos(conn, m) {
    const p = conn.player; if (!p || !p.car || this.phase !== 'running') return;
    const car = p.car, now = Date.now(), dt = Math.min((now - (p.lastT || now - 50)) / 1000, 1);
    const x = num(m.x), y = num(m.y);
    if (m.tp && this.arena) { const A = this.world.arena; if (Math.abs(x) > A.L / 2 + 10 || Math.abs(y) > A.W / 2 + 10) return this.reset(p); }   // Arena: Zurücksetzen auf den Startplatz
    else if (m.tp) {                                                   // Zurücksetzen (Taste R): nur nahe am letzten Checkpoint erlaubt
      const gs = this.course.gates, g = gs[(car.next - 1 + gs.length) % gs.length];
      if (Math.hypot(x - g.x, y - g.y) > 15) return this.reset(p);
    } else if (Math.hypot(x - car.x, y - car.y) > MAX_SPEED * dt + JUMP_SLACK) return this.reset(p);
    p.lastT = now;
    const px = car.x, py = car.y; car.x = x; car.y = y; car.heading = num(m.h); car.vx = num(m.vx); car.vy = num(m.vy);
    if (!m.tp && !car.finished && !this.arena) this.race._progress(car, px, py);
    if (car.finished && this.firstFinishAt === null) this.firstFinishAt = this.race.time;
    if (!car.finished && this.arena !== 'soccer') this.pickups(p, x, y);
  }
  // ---- Items ----
  nameOf(id) { return this.players.get(id)?.name || '?'; }
  pickups(p, x, y) {
    const t = this.race.time;
    for (const b of this.boxes) {
      if ((this.taken.get(b.id) ?? 0) > t) continue;
      if (p.item) return;                       // wer schon ein Item hat, sammelt nichts ein (kein versehentliches Überschreiben); die Box bleibt für andere
      if (Math.hypot(b.x - x, b.y - y) < ITEM.boxRadius) {
        this.taken.set(b.id, t + (this.arena === 'practice' ? 2 : b.type === 'eclipse' ? ITEM.eclipseRespawn : ITEM.respawn));
        let item = b.type;
        if (item === 'random') { const order = this.standings().filter(q => q.connected && q.car && !q.car.finished), i = order.indexOf(p); item = rollRandom(order.length > 1 && i >= 0 ? i / (order.length - 1) : 0.5); }
        p.item = item; p.conn?.send({ t: 'ev', k: 'pick', item, surprise: b.type === 'random' || undefined });
      }
    }
  }
  useItem(p) {
    if (!p || this.phase !== 'running' || !p.car || p.car.finished || !p.item) return;
    const t = this.race.time, car = p.car, type = p.item;
    if (type === 'ram') { p.ramUntil = t + ITEM.ramTime; p.conn?.send({ t: 'fx', k: 'ram', d: ITEM.ramTime }); }
    else if (type === 'boost') { p.boostUntil = t + ITEM.boostTime; p.conn?.send({ t: 'fx', k: 'boost', d: ITEM.boostTime }); }
    else if (type === 'star') { p.starUntil = t + ITEM.starTime; p.conn?.send({ t: 'fx', k: 'star', d: ITEM.starTime }); }
    else if (type === 'banana') { const c = Math.cos(car.heading), s2 = Math.sin(car.heading); this.bananas.push({ id: this.uid++, x: car.x - c * 3.4, y: car.y - s2 * 3.4, owner: p.id, born: t }); if (this.bananas.length > 40) this.bananas.shift(); }
    else if (type === 'eclipse') { for (const q of this.players.values()) if (q !== p && q.car && !q.car.finished && q.conn) q.conn.send({ t: 'fx', k: 'eclipse', d: ITEM.eclipseTime, by: p.name }); }
    else if (type === 'rocket') {
      const order = this.standings(); let target = null;
      if (this.arena === 'practice') { let bd = 150; for (const q of [...order, ...this.dummies]) { if (q === p) continue; const d = Math.hypot(q.car.x - car.x, q.car.y - car.y); if (d < bd) { bd = d; target = q; } } }
      else for (let i = order.indexOf(p) - 1; i >= 0; i--) if (order[i].connected && !order[i].car.finished) { target = order[i]; break; }
      if (!target) return p.conn?.send({ t: 'ev', k: 'notarget' });          // niemand vor dir: Item bleibt erhalten
      this.rockets.push({ id: this.uid++, x: car.x + Math.cos(car.heading) * 3, y: car.y + Math.sin(car.heading) * 3, h: car.heading, owner: p.id, target: target.id, born: t });
    }
    p.item = null;
  }
  moveRockets(dt) {
    const t = this.race.time;
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i], tp = this.players.get(r.target) || this.dummies.find(d => d.id === r.target);
      if (!tp || !tp.car || !tp.connected || tp.car.finished || t - r.born > ITEM.rocketLife) { this.rockets.splice(i, 1); continue; }
      const dx = tp.car.x - r.x, dy = tp.car.y - r.y, d = Math.hypot(dx, dy);
      if (d < ITEM.hitRadius) {
        if (tp.starUntil > t) { tp.conn?.send({ t: 'ev', k: 'blocked' }); this.players.get(r.owner)?.conn?.send({ t: 'ev', k: 'blockedBy', who: tp.name }); }
        else if (tp.stunUntil <= t) { tp.stunUntil = t + ITEM.stunTime; tp.conn?.send({ t: 'fx', k: 'stun', d: ITEM.stunTime, by: this.nameOf(r.owner) }); this.players.get(r.owner)?.conn?.send({ t: 'ev', k: 'hit', who: tp.name }); }
        this.rockets.splice(i, 1); continue;
      }
      r.h = Math.atan2(dy, dx); const st = Math.min(d, ITEM.rocketSpeed * dt); r.x += dx / d * st; r.y += dy / d * st;
    }
  }
  moveBananas() {             // Banane: wer drüberfährt (Server kennt alle Positionen), dreht sich 1 s; Stern macht immun
    const t = this.race.time;
    for (let i = this.bananas.length - 1; i >= 0; i--) {
      const b = this.bananas[i];
      if (t - b.born > ITEM.bananaLife) { this.bananas.splice(i, 1); continue; }
      for (const q of [...this.players.values(), ...this.dummies]) {
        if (!q.car || q.car.finished || (q.id === b.owner && t - b.born < ITEM.bananaArm) || q.connected === false) continue;
        if (Math.hypot(q.car.x - b.x, q.car.y - b.y) > ITEM.bananaRadius) continue;
        this.bananas.splice(i, 1);
        if (q.starUntil > t) break;
        q.stunUntil = Math.max(q.stunUntil, t + ITEM.bananaSpin);
        q.conn?.send({ t: 'fx', k: 'stun', d: ITEM.bananaSpin, by: q.id === b.owner ? 'deine eigene Banane' : this.nameOf(b.owner), banana: true });
        if (q.id !== b.owner) this.players.get(b.owner)?.conn?.send({ t: 'ev', k: 'hit', who: q.name, banana: true });
        break;
      }
    }
  }
  barrierHit(p, i) {          // Idee aus der Klasse: wer eine Absperrung berührt, öffnet sie 3 s lang für alle ANDEREN
    if (!p?.car || this.phase !== 'running' || p.car.finished) return;
    const b = this.course.barriers[i | 0]; if (!b || this.openB.has(b.i)) return;
    if (Math.hypot(b.x - p.car.x, b.y - p.car.y) > b.halfLen + 8) return;
    this.openB.set(b.i, { until: this.race.time + 3, by: p.id });
    p.conn?.send({ t: 'ev', k: 'opened' });
  }
  reset(p) { p.conn?.send({ t: 'reset', x: r1(p.car.x), y: r1(p.car.y), h: r2(p.car.heading) }); }

  // ---- Takt (ca. 15 Hz) ----
  tick(dt) {
    if (!this.race) return;
    if (this.phase === 'countdown') {
      this.race.countdown -= dt;
      if (this.race.countdown <= 0) { this.phase = 'running'; this.race.phase = 'running'; this.race.time = 0; }
    } else if (this.phase === 'running') {
      this.race.time += dt; this.moveRockets(dt); this.moveBananas();
      if (this.arena === 'practice') for (const [i, d] of this.dummies.entries()) { if (d.stunUntil <= this.race.time) Object.assign(d.car, dummyPose(i, this.race.time)); }
      if (this.arena === 'soccer') { this.soccer.tick(dt); if (this.phase !== 'running') return; if (this.soccer.checkTime()) return; }
      for (const [i, o] of this.openB) if (o.until <= this.race.time) this.openB.delete(i);
      if (!this.arena && this.endAt === null && this.halfOnLastHalf()) { this.endAt = this.race.time + this.limitS; this.log(`Zeitlimit gestartet: ${this.limitS} s`); }
      if (this.endAt !== null && this.race.time >= this.endAt) return this.finishRace(false);
      if (this.firstFinishAt !== null && this.race.time - this.firstFinishAt > FINISH_TIMEOUT) return this.finishRace(false);
      this.checkEnd();
    }
    if (this.phase === 'countdown' || this.phase === 'running') this.sendState();
  }

  // Zeitlimit startet, sobald die Hälfte der Fahrer auf der zweiten Hälfte der letzten Runde (oder im Ziel) ist
  halfOnLastHalf() {
    const n = this.course.gates.length, need = (this.settings.laps - 1) * n + Math.ceil(n / 2);
    const act = [...this.players.values()].filter(p => p.car && p.connected); if (!act.length) return false;
    const done = act.filter(p => p.car.finished || p.car.lap * n + (p.car.next === 0 ? n : p.car.next) - 1 >= need).length;
    return done >= Math.ceil(act.length / 2);
  }
  standings() {   // Platzierung: erst Zieleinlauf, dann Fortschritt (Runde, Checkpoint, Abstand zum nächsten Checkpoint)
    if (this.arena) return [...this.players.values()].filter(p => p.car).sort((a, b) => (a.team || '').localeCompare(b.team || '') || a.name.localeCompare(b.name));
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
    const T = this.race.time, carsOf = [...order, ...this.dummies], cars = carsOf.map(p => [p.id, r1(p.car.x), r1(p.car.y), r2(p.car.heading), r1(p.car.vx), r1(p.car.vy), (p.stunUntil > T ? 1 : 0) | (p.boostUntil > T ? 2 : 0) | (p.car.finished ? 4 : 0) | (p.ramUntil > T || p.shieldUntil > T ? 8 : 0) | (p.starUntil > T ? 16 : 0)]);
    const base = { t: 's', ph: this.phase, cd: r2(Math.max(0, this.race.countdown)), time: r2(this.race.time), cars, n: order.length,
      bx: [...this.taken].filter(([, until]) => until > T).map(([id]) => id), bs: [...this.taken].filter(([, until]) => until > T && until - T <= ITEM.preview).map(([id]) => id),
      bn: (this.bananas || []).map(b => [r1(b.x), r1(b.y)]), rk: this.rockets.map(r => [r1(r.x), r1(r.y), r2(r.h)]),
      ob: [...this.openB].map(([i, o]) => [i, o.by]), lim: this.endAt === null ? null : Math.max(0, Math.ceil(this.endAt - T)),
      ...(this.arena === 'soccer' ? this.soccer.stateFor() : {}) };
    const bal = new Map();
    if (this.phase === 'running' && this.race.time > 15) { const act = order.filter(p => p.connected && !p.car.finished), { slow, fast } = balanceCounts(act.length); act.forEach((p, i) => { if (i < slow) bal.set(p.id, 0.9); else if (i >= act.length - fast) bal.set(p.id, 1.3); }); }
    const baseStr = JSON.stringify(base).slice(0, -1) + ',"me":';           // gemeinsamer Teil nur einmal pro Takt in Text umwandeln (30 Spieler!)
    for (const p of this.players.values()) if (p.conn && p.car) {
      const c = p.car;
      const extra = this.arena === 'soccer' ? { cd: Object.fromEntries(Object.entries(p.cd || {}).map(([k, v]) => [k, Math.max(0, Math.round((v - T) * 10) / 10)])), carry: !!this.soccer.carrying(p) } : {};
      const me = { ...extra, bal: this.arena === 'soccer' ? (extra.carry ? 0.9 : 1) : (bal.get(p.id) || 1), item: p.item, rank: rankOf.get(p.id), lap: c.lap, next: c.next, fin: c.finished, best: c.best, laps: c.lapTimes.map(r2), lapStart: r2(c.lapStart) };
      if (p.conn.sendRaw) p.conn.sendRaw(baseStr + JSON.stringify(me) + '}'); else p.conn.send({ ...base, me });
    }
    if (this.hosts.size) {
      const board = carsOf.map(p => ({ id: p.id, name: p.name, color: this.teamsOn() && p.team ? TEAM_COLOR[p.team] : p.color, kind: p.kind, lap: p.car.lap, fin: p.car.finished, best: p.car.best, on: p.connected, team: p.team }));
      for (const h of this.hosts) h.send({ ...base, board });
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
    if (this.arena === 'practice') return this.toLobby();
    if (this.arena === 'soccer') {
      this.phase = 'finished'; this.results = { ...this.soccer.results(), forced: !!forced };
      this.broadcast(this.results); this.broadcastLobby(); this.log(`Fußball beendet ${this.results.score.r}:${this.results.score.b}`); return;
    }
    const order = this.standings();
    const list = order.map((p, i) => ({ id: p.id, name: p.name, color: p.color, kind: p.kind, place: i + 1, finished: !!p.car.finished,
      time: p.car.finished ? r2(p.car.finished.time) : null, best: p.car.best === null ? null : r2(p.car.best), lap: p.car.lap, say: p.sayOk && p.say ? p.say : undefined }));
    this.phase = 'finished';
    this.lastOrder = order.map(p => p.token);
    const fin = list.filter(e => e.finished);
    if (fin.length) {                                            // Gesamtwertung nur, wenn jemand ins Ziel gekommen ist
      for (const p of order) {
        const e = list.find(x => x.id === p.id), t = this.totals.get(p.token) || { points: 0, races: 0, wins: 0 };
        Object.assign(t, { name: p.name, color: p.color, kind: p.kind }); t.races++;
        if (e.finished) { e.points = pointsFor(e.place); t.points += e.points; if (e.place === 1) t.wins++; } else e.points = 0;
        this.totals.set(p.token, t);
      }
    }
    const withBest = list.filter(e => e.best !== null).sort((a, b) => a.best - b.best);
    const fastest = withBest.length ? { id: withBest[0].id, name: withBest[0].name, color: withBest[0].color, time: withBest[0].best } : null;
    this.results = { t: 'results', laps: this.settings.laps, course: this.settings.course, forced: !!forced, list, fastest, total: this.totalList(), raceCount: this.raceCountTotal() };
    if (this.raceTeams) {                                          // Team-Rennen: jede Person im Ziel 1 Punkt, die ersten 3 doppelt (2 Punkte)
      const score = { r: 0, b: 0 }, teams = { r: [], b: [] };
      for (const p of order) { const e = list.find(x => x.id === p.id); e.team = p.team; e.color = TEAM_COLOR[p.team] || e.color; teams[p.team]?.push(p.name); if (e.finished) { e.tpoints = e.place <= 3 ? 2 : 1; score[p.team] += e.tpoints; } }
      for (const k of ['r', 'b']) this.teamTotals[k] += score[k];
      this.results.teamRace = { score, winner: score.r > score.b ? 'r' : score.b > score.r ? 'b' : null, teams, total: { ...this.teamTotals }, races: ++this.teamRaces };
    }
    this.broadcast(this.results); this.broadcastLobby();
    this.log(`Rennen beendet: ${list.filter(l => l.finished).length}/${list.length} im Ziel`);
  }

  totalList() {
    const ids = new Map([...this.players.values()].map(p => [p.token, p.id]));
    return [...this.totals.entries()].map(([tk, t]) => ({ id: ids.get(tk) ?? null, name: t.name, color: t.color, kind: t.kind, points: t.points, races: t.races, wins: t.wins }))
      .sort((a, b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name));
  }
  raceCountTotal() { let n = 0; for (const t of this.totals.values()) n = Math.max(n, t.races); return n; }

  // ---- Nachrichten ----
  lobbyMsg(forHost = false) {
    return { t: 'lobby', phase: this.phase, settings: this.settings, raceNo: this.raceNo, total: this.totalList(), raceCount: this.raceCountTotal(),
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, color: p.color, kind: p.kind, on: p.connected, team: p.team || null, ...(forHost ? { say: p.say || '', sayOk: !!p.sayOk } : {}) })) };
  }
  broadcastLobby() { const m = this.lobbyMsg(); for (const p of this.players.values()) p.conn?.send(m); if (this.hosts.size) { const hm = this.lobbyMsg(true); for (const h of this.hosts) h.send(hm); } }
  broadcast(m) { for (const p of this.players.values()) p.conn?.send(m); for (const h of this.hosts) h.send(m); }
  sendPhaseTo(p) {            // wer sich (wieder) verbindet, bekommt den aktuellen Stand
    if (this.phase === 'lobby') return;
    if (p.car) {
      p.conn.send({ t: 'start', no: this.raceNo, course: this.arena || this.settings.course, obstacles: this.settings.obstacles, items: this.settings.items, laps: this.settings.laps, countdown: Math.max(0, this.race.countdown), rejoin: true, sig: this.sig,
        mode: this.arena || 'race', players: [...[...this.players.values()].filter(q => q.car), ...this.dummies].map(q => this.pubInfo(q)) });
      p.conn.send({ t: 'reset', x: r1(p.car.x), y: r1(p.car.y), h: r2(p.car.heading) });
      if (this.results) p.conn.send(this.results);
    }
  }
}
