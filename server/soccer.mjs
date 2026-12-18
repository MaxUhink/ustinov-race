// Fußball-Modus im „Ustinov-Stadion“. Der Server rechnet Ball, Berührungen, Tore, Fähigkeiten und Raketen;
// die Fahrzeuge fahren wie im Rennen in jedem Browser selbst und melden ihre Position.
//
// Ball: Er wird nicht mehr aufgenommen oder mitgeführt, sondern physikalisch weggeschossen – je nach Tempo und Winkel der Berührung fliegt er weiter und
// schneller. Ausnahme „Annahme“: kommt der Ball von einem Mitspieler (Pass), prallt er nicht ab, sondern bleibt beim Annehmenden und lässt sich weiterführen.
// Gezielter Schuss: Schuss-Knopf (gedrückt halten = stärker) schießt den Ball, der vor dem Auto liegt. Mit leichter Zielhilfe zum Tor oder zu einem Mitspieler.
import { ARENA, soccerFormation, soccerStations, STATION_R, MAX_CHARGES } from '../public/src/shared/arena.mjs';
import { CAR } from '../public/src/shared/config.mjs';

import { TEAM_KEYS, TEAM_COLOR, TEAM_NAME } from '../public/src/shared/teams.mjs';
export { TEAM_KEYS, TEAM_COLOR, TEAM_NAME };
export const ABIL = {                       // Fähigkeiten: Dauer (s). Statt Abklingzeit gibt es Ladungen (je 2), die man an den Stationen wieder auflädt.
  boost: { d: 3 }, rocket: {}, shield: { d: 3 }
};
export const NO_GOAL = 5;                 // s nach jedem Anstoß, in denen kein Tor zählt
const F = ARENA.soccer, BALL_R = 1.3, KICK_R = CAR.circleR + BALL_R, KICK_RANGE = KICK_R + 1.6, MAX_BALL = 58;
const R_SPEED = 60, R_LIFE = 1.6, R_HIT = 2.8, R_TURN = 3.6, R_RANGE = 75, R_CONE = 0.85;
const r1 = v => Math.round(v * 10) / 10;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const newBall = (id, x = 0, y = 0) => ({ id, x, y, vx: 0, vy: 0, lastId: null, lastTeam: null, lastAt: -9, assist: null });

export class Soccer {
  constructor(room) {
    this.room = room; this.balls = []; this.score = { r: 0, b: 0 }; this.rockets = []; this.uid = 1; this.stations = soccerStations();
    this.scorers = new Map(); this.golden = false; this.pause = 0; this.lastGoal = null; this.noGoalUntil = 0; this.lockMsgAt = -9;
  }
  lockLeft() { return Math.max(0, this.noGoalUntil - (this.room.race?.time || 0)); }
  racers() { return [...this.room.players.values()].filter(p => p.car); }
  start() {
    this.score = { r: 0, b: 0 }; this.scorers.clear(); this.golden = false; this.rockets = []; this.lastGoal = null;
    for (const p of this.racers()) { p.ch = { boost: MAX_CHARGES, rocket: MAX_CHARGES, shield: MAX_CHARGES }; p.rc = {}; p.shieldUntil = 0; p.cx0 = undefined; }
    this.kickoff(false);
  }
  // Anstoß: alle auf ihre Startplätze, genau ein Ball in der Mitte
  kickoff(sendReset = true) {
    const R = this.room, ps = this.racers(), by = { r: ps.filter(p => p.team === 'r'), b: ps.filter(p => p.team !== 'r') };
    const form = soccerFormation(by.r.length, by.b.length), idx = { r: 0, b: 0 };
    this.noGoalUntil = (R.race?.time || 0) + NO_GOAL; this.lockMsgAt = -9;
    for (const p of ps) {
      const tm = p.team === 'r' ? 'r' : 'b', pose = form[tm][idx[tm]++];
      Object.assign(p.car, { x: pose.x, y: pose.y, heading: pose.heading, vx: 0, vy: 0 }); p.lastT = 0; p.cx0 = undefined; p.p0 = pose;
      if (sendReset) p.conn?.send({ t: 'reset', x: pose.x, y: pose.y, h: pose.heading });
    }
    this.balls = [newBall(this.uid++)];
    this.rockets = [];
  }
  setBalls(n) {                            // Lehrkraft: Ball hinzufügen/entfernen (1–5)
    n = Math.max(1, Math.min(5, n));
    while (this.balls.length < n) this.balls.push(newBall(this.uid++, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 30));
    while (this.balls.length > n) this.balls.pop();
    return this.balls.length;
  }
  // Ball in Schussreichweite vor/neben dem Auto?
  ballNear(p) {
    const c = p.car, fx = Math.cos(c.heading), fy = Math.sin(c.heading); let best = null, bd = 1e9;
    for (const b of this.balls) for (const off of CAR.circleOffsets) { const d = Math.hypot(b.x - (c.x + fx * off), b.y - (c.y + fy * off)); if (d < KICK_RANGE && d < bd) { bd = d; best = b; } }
    return best;
  }
  canKick(p) { return !!this.ballNear(p) && !(p.stunUntil > (this.room.race?.time || 0)); }

  ability(p, k) {
    const R = this.room, t = R.race.time, a = ABIL[k];
    if (!a || !p.car || R.phase !== 'running' || this.pause > 0 || (p.ch?.[k] || 0) <= 0 || p.stunUntil > t) return;
    if ((k === 'boost' && p.boostUntil > t) || (k === 'shield' && p.shieldUntil > t)) return;    // läuft noch: keine Ladung verschwenden
    p.ch[k]--;
    if (k === 'boost') { p.boostUntil = t + a.d; p.conn?.send({ t: 'fx', k: 'boost', d: a.d }); }
    else if (k === 'shield') { p.shieldUntil = t + a.d; p.conn?.send({ t: 'fx', k: 'shield', d: a.d }); }
    else if (k === 'rocket') { const c = p.car; this.rockets.push({ id: this.uid++, x: c.x + Math.cos(c.heading) * 3, y: c.y + Math.sin(c.heading) * 3, h: c.heading, owner: p.id, team: p.team, born: t }); }
  }
  // Schuss: Ball vor dem Auto in Fahrtrichtung; leichte Zielhilfe zum Tor, sonst zu einem Mitspieler vor dir
  shoot(p, power) {
    const R = this.room, t = R.race.time, b = R.phase === 'running' && p.stunUntil <= t && this.ballNear(p); if (!b) return;
    const pw = clamp(Number(power) || 0, 0, 1), c = p.car, sp = 16 + 34 * pw;
    let dir = c.heading, target = null;
    const gx = p.team === 'r' ? F.L / 2 : -F.L / 2, ag = wrap(Math.atan2(-c.y, gx - c.x) - c.heading);
    if (Math.abs(ag) < 0.38 && Math.hypot(gx - c.x, c.y) < 120) dir = c.heading + ag * 0.75;                  // grob aufs Tor: leicht zur Tormitte gezogen
    else {
      let best = 0.62;
      for (const q of this.racers()) {
        if (q === p || q.team !== p.team || q.stunUntil > t) continue;
        const dx = q.car.x + (q.car.vx || 0) * 0.5 - c.x, dy = q.car.y + (q.car.vy || 0) * 0.5 - c.y, d = Math.hypot(dx, dy); if (d < 10 || d > 110) continue;
        const a = wrap(Math.atan2(dy, dx) - c.heading); if (Math.abs(a) < best) { best = Math.abs(a); target = q; dir = c.heading + a * 0.8; }
      }
    }
    b.vx = Math.cos(dir) * sp + (c.vx || 0) * 0.3; b.vy = Math.sin(dir) * sp + (c.vy || 0) * 0.3;
    b.lastId = p.id; b.lastTeam = p.team; b.lastAt = t; b.assist = target ? { id: target.id, until: t + 1.4 } : null;
  }
  // Berührung Ball ↔ Auto (drei Kreise entlang des Autos, Position zwischen zwei Takten zwischenberechnet)
  touch(b, p, pos, t) {
    const c = p.car, fx = Math.cos(c.heading), fy = Math.sin(c.heading);
    for (const off of CAR.circleOffsets) {
      const cx = pos.x + fx * off, cy = pos.y + fy * off; let dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy);
      if (d >= KICK_R) continue;
      if (d < 0.01) { dx = fx; dy = fy; d = 1; }
      const nx = dx / d, ny = dy / d; b.x = cx + nx * KICK_R; b.y = cy + ny * KICK_R;
      const vrn = (b.vx - (c.vx || 0)) * nx + (b.vy - (c.vy || 0)) * ny;
      if (vrn >= 0) continue;                                      // entfernt sich schon
      const pass = b.lastTeam === p.team && b.lastId !== p.id && t - b.lastAt < 4;
      if (pass) { b.vx = (c.vx || 0) + nx * 2.2; b.vy = (c.vy || 0) + ny * 2.2; }          // Annahme: Ball bleibt beim Mitspieler
      else { const j = -(1 + 0.8) * vrn + 2.5; b.vx += nx * j; b.vy += ny * j; }           // Schuss durch Berührung: Tempo und Winkel bestimmen die Flugbahn
      const s = Math.hypot(b.vx, b.vy); if (s > MAX_BALL) { b.vx *= MAX_BALL / s; b.vy *= MAX_BALL / s; }
      b.lastId = p.id; b.lastTeam = p.team; b.lastAt = t; b.assist = null;
    }
  }

  tick(dt) {
    const R = this.room, t = R.race.time, ps = this.racers();
    if (this.pause > 0) { this.pause -= dt; if (this.pause <= 0) this.kickoff(); return; }
    // Aufladestationen
    for (const p of ps) {
      if (!p.ch) continue;
      for (const st of this.stations) {
        if (Math.hypot(p.car.x - st.x, p.car.y - st.y) > STATION_R) continue;
        if (p.ch[st.k] >= MAX_CHARGES) { p.rc[st.k] = 0; continue; }
        p.rc[st.k] = (p.rc[st.k] || 0) + dt;
        if (p.rc[st.k] >= 1) { p.rc[st.k] = 0; p.ch[st.k]++; }
      }
    }
    // Bälle
    const sub = 4, h = dt / sub;
    for (const b of this.balls) {
      for (let i = 0; i < sub; i++) {
        if (b.assist && t < b.assist.until) {                                // Zielhilfe: Ball krümmt sich leicht zum anvisierten Mitspieler
          const q = R.players.get(b.assist.id), sp = Math.hypot(b.vx, b.vy);
          if (q?.car && sp > 6) { const want = Math.atan2(q.car.y + (q.car.vy || 0) * 0.4 - b.y, q.car.x + (q.car.vx || 0) * 0.4 - b.x), cur = Math.atan2(b.vy, b.vx), na = cur + clamp(wrap(want - cur), -1.1 * h, 1.1 * h); b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp; }
        }
        b.x += b.vx * h; b.y += b.vy * h; const f = Math.exp(-0.7 * h); b.vx *= f; b.vy *= f;
        const hw = F.W / 2 - BALL_R, hl = F.L / 2 - BALL_R, inGoal = Math.abs(b.y) < F.goalW / 2 - BALL_R && this.lockLeft() <= 0;
        if (b.y < -hw) { b.y = -hw; b.vy = Math.abs(b.vy) * 0.8; } if (b.y > hw) { b.y = hw; b.vy = -Math.abs(b.vy) * 0.8; }
        if (!inGoal) { if (b.x < -hl) { b.x = -hl; b.vx = Math.abs(b.vx) * 0.8; } if (b.x > hl) { b.x = hl; b.vx = -Math.abs(b.vx) * 0.8; } }
        else if (Math.abs(b.x) > F.L / 2 + BALL_R) return this.goal(b.x > 0 ? 'r' : 'b', b);     // rechts liegt das Tor von Blau -> Tor für Rot
        const fr = (i + 1) / sub;
        for (const p of ps) {
          if (p.stunUntil > t || p.airUntil > t) continue;                   // betäubte oder springende Fahrzeuge berühren den Ball nicht
          const c = p.car, ax = p.cx0 ?? c.x, ay = p.cy0 ?? c.y;
          this.touch(b, p, { x: ax + (c.x - ax) * fr, y: ay + (c.y - ay) * fr }, t);
        }
      }
    }
    for (const p of ps) { p.cx0 = p.car.x; p.cy0 = p.car.y; }
    // Raketen: fliegen geradeaus, lenken aber leicht auf Gegner vor ihnen ein; Schild und Sprung schützen
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      let tgt = null, bd = R_RANGE;
      for (const q of ps) {
        if (q.team === r.team || q.airUntil > t) continue;
        const dx = q.car.x - r.x, dy = q.car.y - r.y, d = Math.hypot(dx, dy); if (d >= bd) continue;
        if (Math.abs(wrap(Math.atan2(dy, dx) - r.h)) < R_CONE) { bd = d; tgt = q; }
      }
      if (tgt) r.h += clamp(wrap(Math.atan2(tgt.car.y - r.y, tgt.car.x - r.x) - r.h), -R_TURN * dt, R_TURN * dt);
      r.x += Math.cos(r.h) * R_SPEED * dt; r.y += Math.sin(r.h) * R_SPEED * dt;
      if (t - r.born > R_LIFE || Math.abs(r.x) > F.L / 2 + 8 || Math.abs(r.y) > F.W / 2 + 2) { this.rockets.splice(i, 1); continue; }
      const hit = ps.find(q => q.team !== r.team && q.airUntil <= t && Math.hypot(q.car.x - r.x, q.car.y - r.y) < R_HIT);
      if (!hit) continue;
      this.rockets.splice(i, 1);
      if (hit.shieldUntil > t) continue;
      hit.stunUntil = t + 1; hit.stunKind = 'rocket'; hit.conn?.send({ t: 'fx', k: 'stun', d: 1, by: R.players.get(r.owner)?.name || '?', kind: 'rocket' });
    }
  }
  lockBounce(b, p) {         // in den ersten Sekunden nach dem Anstoß zählt kein Tor
    const R = this.room, t = R.race.time, s = Math.sign(b.x);
    b.x = s * (F.L / 2 - BALL_R - 1); b.vx = -s * 8; b.vy = 0;
    if (p && t - this.lockMsgAt > 2) { this.lockMsgAt = t; p.conn?.send({ t: 'ev', k: 'msg', big: true, text: `🔒 Noch ${Math.ceil(this.lockLeft())} s – direkt nach dem Anstoß zählt kein Tor!` }); }
  }
  event(p, text) { for (const q of this.room.players.values()) q.conn?.send({ t: 'ev', k: 'msg', text, big: false }); }
  goal(team, b) {
    const R = this.room, p = R.players.get(b.lastId);
    this.score[team]++;
    const own = p && p.team !== team;
    if (p && !own) this.scorers.set(p.id, (this.scorers.get(p.id) || 0) + 1);
    this.lastGoal = { team, name: p?.name || '' };
    R.broadcast({ t: 'ev', k: 'goal', team, name: p?.name || '', own, score: this.score });
    R.log(`Tor für ${TEAM_NAME[team]} (${p?.name || '?'}) – ${this.score.r}:${this.score.b}`);
    const s = R.settings;
    if (this.golden || (s.endType === 'tore' && this.score[team] >= s.endValue)) return R.finishRace(false);
    this.balls = []; this.pause = 2.5;      // kurze Jubelpause, dann Anstoß mit wieder genau einem Ball
  }
  timeLeft() { const s = this.room.settings; return s.endType === 'zeit' ? Math.max(0, s.endValue * 60 - this.room.race.time) : null; }
  checkTime() {
    const left = this.timeLeft(); if (left === null || left > 0 || this.golden) return false;
    if (this.score.r === this.score.b) { this.golden = true; this.room.broadcast({ t: 'ev', k: 'msg', text: '⚽ Unentschieden – Golden Goal! Das nächste Tor gewinnt.', big: true }); return false; }
    this.room.finishRace(false); return true;
  }
  stateFor() {
    return { balls: this.balls.map(b => [b.id, r1(b.x), r1(b.y), r1(b.vx), r1(b.vy), 0]), score: this.score, left: this.timeLeft() === null ? null : Math.ceil(this.timeLeft()),
      golden: this.golden, pause: this.pause > 0, ng: Math.ceil(this.lockLeft()), srk: this.rockets.map(r => [r1(r.x), r1(r.y), Math.round(r.h * 100) / 100]) };
  }
  results() {
    const s = this.score, winner = s.r > s.b ? 'r' : s.b > s.r ? 'b' : null;
    const scorers = [...this.scorers].map(([id, n]) => { const p = this.room.players.get(id); return p ? { name: p.name, team: p.team, kind: p.kind, goals: n } : null; }).filter(Boolean).sort((a, b) => b.goals - a.goals);
    const teams = { r: [], b: [] }; for (const p of this.racers()) teams[p.team]?.push(p.name);
    return { t: 'results', soccer: true, score: s, winner, scorers, teams };
  }
}
