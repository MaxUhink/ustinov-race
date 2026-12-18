// Staffel: mehrere Teams (je 3–5 Personen, eigene Farbe). Jedes Team fährt die Strecke gemeinsam: Die Gesamtstrecke
// (Runden × Checkpoints) ist in gleich lange Teile zerlegt; wer seinen Teil geschafft hat, übergibt am Checkpoint an die
// nächste Person aus dem Team, die dort mit Schwung startet. Wartende sehen die Fahrt ihres Teams (Kamera folgt) und sind
// auf der Strecke nicht vorhanden. Kleinere Teams: eine Person fährt dann zwei Teile.
import { TEAM_COLOR, TEAM_NAME, TEAM_KEYS } from './soccer.mjs';

export const RELAY_SIZES = [3, 4, 5];
// Empfohlene Teamgröße je Strecke (kurze Strecke = weniger Teile, damit jeder Teil lang genug bleibt)
export const relayAutoSize = course => ({ kurz: 3, mittel: 4 })[course] || 5;
// Anzahl Teams für n Personen bei Wunschgröße s: mindestens 2 Teams (ab 2 Personen), höchstens 10
export function relayTeamCount(n, s) {
  if (n <= 1) return 1;
  return Math.max(2, Math.min(TEAM_KEYS.length, n, Math.round(n / s)));
}
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;

export class Relay {
  constructor(room) { this.room = room; this.teams = []; this.finishCount = 0; }
  // Rennstart: Teams bilden, Teilstrecken festlegen, je Team die erste Person aufstellen, alle anderen warten
  start(order) {
    const R = this.room, G = R.course.gates.length, P = G * R.settings.laps;
    const keys = TEAM_KEYS.filter(k => order.some(p => p.team === k));
    this.teams = keys.map(k => ({ k, name: TEAM_NAME[k], color: TEAM_COLOR[k], members: order.filter(p => p.team === k).map(p => p.id), leg: 0, active: 0, done: null, legT: [0], lostAt: 0 }));
    this.K = Math.max(1, ...this.teams.map(t => t.members.length));
    this.bounds = []; for (let j = 0; j <= this.K; j++) this.bounds.push(Math.round(j * P / this.K));
    this.finishCount = 0;
    let slot = 0;
    for (const t of this.teams) {
      t.members.forEach((id, i) => { const p = R.players.get(id); p.legs = []; for (let j = 0; j < this.K; j++) if (j % t.members.length === i) p.legs.push(j); });
      t.active = t.members[0]; t.activeP = R.players.get(t.active);
    }
    // Startaufstellung: die ersten Fahrer vorn (Teams nebeneinander), Wartende ganz hinten (unsichtbar)
    for (const t of this.teams) R.prepCar(R.players.get(t.active), slot++);
    for (const t of this.teams) for (const id of t.members) if (id !== t.active) { const p = R.players.get(id); R.prepCar(p, slot++); p.bench = true; }
    for (const t of this.teams) R.players.get(t.active).bench = false;
  }
  teamOf(p) { return this.teams.find(t => t.k === p.team); }
  passes(car) { const G = this.room.course.gates.length; return car.lap * G + (car.next === 0 ? G : car.next) - 1; }
  // nach jeder Positionsmeldung des aktiven Fahrers: Teil geschafft? -> Übergabe
  check(p) {
    const t = this.teamOf(p); if (!t || t.active !== p.id || t.done) return;
    if (p.car.finished) { this.finish(t, p); return; }
    if (t.leg < this.K - 1 && this.passes(p.car) >= this.bounds[t.leg + 1]) this.handover(t, p, true);
  }
  driverFor(t, j, not) {       // wer fährt Teil j? Eingeteilte Person, sonst die nächste verbundene aus dem Team
    const R = this.room, m = t.members, n = m.length, want = m[j % n];
    for (let i = 0; i < n; i++) { const id = m[(m.indexOf(want) + i) % n], q = R.players.get(id); if (q && q.connected && q.car && id !== not) return q; }
    return null;
  }
  handover(t, from, nextLeg) {
    const R = this.room, gs = R.course.gates, G = gs.length, c = from.car;
    if (nextLeg) { t.leg++; t.legT.push(R.race.time); }
    const to = this.driverFor(t, t.leg, nextLeg ? null : from.id);
    if (!to || to === from) { if (nextLeg) from.conn?.send({ t: 'ev', k: 'msg', big: true, text: `🏃 Weiter geht’s: Teil ${t.leg + 1} von ${this.K} fährst du auch!` }); return; }
    const g = gs[(c.next - 1 + G) % G], h = Math.atan2(g.ty, g.tx), v = Math.min(Math.hypot(c.vx, c.vy) * 0.7, 18);
    const nc = to.car;
    Object.assign(nc, { x: g.x + g.tx * 2, y: g.y + g.ty * 2, heading: h, vx: Math.cos(h) * v, vy: Math.sin(h) * v, lap: c.lap, next: c.next, lapStart: c.lapStart, lapTimes: [...c.lapTimes], best: c.best, finished: null });
    to.bench = false; to.item = null; to.stunUntil = 0; to.boostUntil = 0; to.ramUntil = 0; to.starUntil = 0; to.lastT = 0; to.lastGood = { x: nc.x, y: nc.y };
    from.bench = true; from.item = null;
    t.active = to.id; t.activeP = to;
    to.conn?.send({ t: 'reset', x: r1(nc.x), y: r1(nc.y), h: r2(h), v: r1(v) });
    to.conn?.send({ t: 'ev', k: 'msg', big: true, text: `🏃 Du bist dran! Teil ${t.leg + 1} von ${this.K} – los!` });
    for (const id of t.members) if (id !== to.id) R.players.get(id)?.conn?.send({ t: 'ev', k: 'msg', text: nextLeg ? `🔁 Übergabe: ${from.name} → ${to.name}` : `🔁 ${from.name} ist weg – ${to.name} übernimmt` });
    R.log(`Staffel ${t.name}: ${from.name} → ${to.name} (Teil ${t.leg + 1}/${this.K})`);
  }
  finish(t, p) {
    t.done = { place: ++this.finishCount, time: p.car.finished.time };
    t.legT.push(p.car.finished.time);
    for (const id of t.members) { const q = this.room.players.get(id); if (q?.car) { q.car.finished = { place: t.done.place, time: t.done.time }; q.bench = id !== p.id; } }
    this.room.broadcast({ t: 'ev', k: 'msg', text: `🏁 Team ${t.name} ist im Ziel (Platz ${t.done.place})` });
  }
  // jeder Takt: aktiver Fahrer weg (Verbindung verloren)? Nach 3 s übernimmt die nächste Person aus dem Team an der Stelle
  tick() {
    const R = this.room, now = R.race.time;
    for (const t of this.teams) {
      if (t.done) continue;
      const a = t.activeP;
      if (a && a.connected) { t.lostAt = 0; continue; }
      if (!t.lostAt) { t.lostAt = now; continue; }
      if (now - t.lostAt > 3 && a) { t.lostAt = 0; this.handover(t, a, false); }
    }
  }
  lateJoin(p) {          // Nachzügler kommt ins kleinste Team und wartet auf einen späteren Teil
    const t = [...this.teams].sort((a, b) => a.members.length - b.members.length)[0]; if (!t) return;
    p.team = t.k; t.members.push(p.id); p.bench = true;
    const i = t.members.length - 1; p.legs = []; for (let j = t.leg + 1; j < this.K; j++) if (j % t.members.length === i) p.legs.push(j);
  }
  // Fortschritt eines Teams (Checkpoints, stetig) für die Rangliste
  progress(t) {
    if (t.done) return 1e9 - t.done.place;
    const q = this.room.players.get(t.active); return q?.car ? this.room.progress(q) : 0;
  }
  order() { return [...this.teams].sort((a, b) => this.progress(b) - this.progress(a)); }
  // Info für einen Spieler (in jedem Zustand mitgeschickt)
  infoFor(p) {
    const t = this.teamOf(p); if (!t) return null;
    const G = this.room.course.gates.length, mine = (p.legs || []).filter(j => j > t.leg), nl = mine[0];
    return { k: t.k, leg: t.leg, K: this.K, drv: t.active, bench: p.bench ? 1 : 0, next: nl, at: nl === undefined ? null : this.bounds[nl] % G, done: t.done ? t.done.place : 0 };
  }
  results() {
    const R = this.room, ord = this.order();
    return ord.map((t, i) => ({ k: t.k, name: t.name, color: t.color, place: t.done ? t.done.place : i + 1, finished: !!t.done, time: t.done ? r2(t.done.time) : null,
      members: t.members.map(id => { const p = R.players.get(id); return { id, name: p?.name || '?', kind: p?.kind, legs: (p?.legs || []).map(j => j + 1) }; }),
      legTimes: t.legT.slice(1).map((x, j) => r2(x - t.legT[j])) }));
  }
}
