// Fußball-Modus im „Ustinov-Stadion“. Der Server rechnet Ball, Ballbesitz, Tore, Fähigkeiten und Raketen;
// die Fahrzeuge fahren wie im Rennen in jedem Browser selbst und melden ihre Position.
import { ARENA, soccerFormation } from '../public/src/shared/arena.mjs';

export const TEAM_COLOR = { r: '#e53935', b: '#1e88e5' };
export const TEAM_NAME = { r: 'Rot', b: 'Blau' };
export const ABIL = {                       // Fähigkeiten: Dauer und Abklingzeit (s)
  boost: { d: 3, cd: 8 }, rocket: { cd: 10 }, shield: { d: 3, cd: 12 }
};
export const NO_GOAL = 5;                 // s nach jedem Anstoß, in denen kein Tor zählt
const F = ARENA.soccer, BALL_R = 1.3, PICK = 3.2, CONTACT = 4.2, STEAL_TIME = 2, R_SPEED = 60, R_LIFE = 1.5, R_HIT = 2.8;
const r1 = v => Math.round(v * 10) / 10;

export class Soccer {
  constructor(room) {
    this.room = room; this.balls = []; this.score = { r: 0, b: 0 }; this.rockets = []; this.uid = 1;
    this.scorers = new Map(); this.golden = false; this.pause = 0; this.lastGoal = null; this.noGoalUntil = 0; this.lockMsgAt = -9;
  }
  lockLeft() { return Math.max(0, this.noGoalUntil - (this.room.race?.time || 0)); }
  racers() { return [...this.room.players.values()].filter(p => p.car); }
  start() {
    this.score = { r: 0, b: 0 }; this.scorers.clear(); this.golden = false; this.rockets = []; this.lastGoal = null;
    for (const p of this.racers()) { p.cd = { boost: 0, rocket: 0, shield: 0 }; p.shieldUntil = 0; p.contact = 0; }
    this.kickoff(false);
  }
  // Anstoß: alle auf ihre Startplätze, genau ein Ball in der Mitte
  kickoff(sendReset = true) {
    const R = this.room, ps = this.racers(), by = { r: ps.filter(p => p.team === 'r'), b: ps.filter(p => p.team !== 'r') };
    const form = soccerFormation(by.r.length, by.b.length), idx = { r: 0, b: 0 };
    this.noGoalUntil = (R.race?.time || 0) + NO_GOAL; this.lockMsgAt = -9;
    for (const p of ps) {
      const tm = p.team === 'r' ? 'r' : 'b', pose = form[tm][idx[tm]++];
      Object.assign(p.car, { x: pose.x, y: pose.y, heading: pose.heading, vx: 0, vy: 0 }); p.lastT = 0; p.contact = 0; p.p0 = pose;
      if (sendReset) p.conn?.send({ t: 'reset', x: pose.x, y: pose.y, h: pose.heading });
    }
    this.balls = [{ id: this.uid++, x: 0, y: 0, vx: 0, vy: 0, carrier: null, shotBy: null, shotAt: -9 }];
    this.rockets = [];
  }
  setBalls(n) {                            // Lehrkraft: Ball hinzufügen/entfernen (1–5)
    n = Math.max(1, Math.min(5, n));
    while (this.balls.length < n) this.balls.push({ id: this.uid++, x: (Math.random() - 0.5) * 20, y: (Math.random() - 0.5) * 30, vx: 0, vy: 0, carrier: null, shotBy: null, shotAt: -9 });
    while (this.balls.length > n) this.balls.pop();
    return this.balls.length;
  }
  carrying(p) { return this.balls.find(b => b.carrier === p.id); }

  ability(p, k) {
    const R = this.room, t = R.race.time, a = ABIL[k];
    if (!a || !p.car || R.phase !== 'running' || this.pause > 0 || (p.cd[k] || 0) > t || p.stunUntil > t) return;
    p.cd[k] = t + a.cd;
    if (k === 'boost') { p.boostUntil = t + a.d; p.conn?.send({ t: 'fx', k: 'boost', d: a.d }); }
    else if (k === 'shield') { p.shieldUntil = t + a.d; p.conn?.send({ t: 'fx', k: 'shield', d: a.d }); }
    else if (k === 'rocket') { const c = p.car; this.rockets.push({ id: this.uid++, x: c.x + Math.cos(c.heading) * 3, y: c.y + Math.sin(c.heading) * 3, h: c.heading, owner: p.id, team: p.team, born: t }); }
  }
  shoot(p, power) {
    const R = this.room, b = this.carrying(p); if (!b || R.phase !== 'running') return;
    const pw = Math.max(0, Math.min(1, Number(power) || 0)), c = p.car, sp = 16 + 34 * pw;
    b.carrier = null; b.shotBy = p.id; b.shotAt = R.race.time;
    b.x = c.x + Math.cos(c.heading) * 3.4; b.y = c.y + Math.sin(c.heading) * 3.4;
    b.vx = Math.cos(c.heading) * sp + (c.vx || 0) * 0.5; b.vy = Math.sin(c.heading) * sp + (c.vy || 0) * 0.5;
  }

  tick(dt) {
    const R = this.room, t = R.race.time, ps = this.racers();
    if (this.pause > 0) { this.pause -= dt; if (this.pause <= 0) this.kickoff(); return; }
    // Ballbesitz: Ball klebt vor dem Träger
    for (const b of this.balls) {
      if (b.carrier !== null) {
        const p = R.players.get(b.carrier);
        if (!p || !p.car || !p.connected) { b.carrier = null; continue; }
        const c = p.car; b.x = c.x + Math.cos(c.heading) * 2.9; b.y = c.y + Math.sin(c.heading) * 2.9; b.vx = c.vx || 0; b.vy = c.vy || 0;
        if (Math.abs(b.x) > F.L / 2 + BALL_R && Math.abs(b.y) < F.goalW / 2) {   // ins Tor geführt
          if (this.lockLeft() <= 0) return this.goal(b.x > 0 ? 'r' : 'b', b);
          this.lockBounce(b, p); continue;                                        // Torsperre nach dem Anstoß: Ball springt zurück
        }
        // Ball abnehmen: 2 s Kontakt mit einem Gegner – oder sofort durch einen Gegner mit Schild. Ballträger mit Schild ist immun.
        const shielded = p.shieldUntil > t, opp = ps.filter(q => q.team !== p.team && q.stunUntil <= t && Math.hypot(q.car.x - c.x, q.car.y - c.y) < CONTACT);
        if (shielded || !opp.length) { p.contact = 0; continue; }
        const tackler = opp.find(q => q.shieldUntil > t);
        p.contact += dt;
        if (tackler || p.contact >= STEAL_TIME) { const q = tackler || opp[0]; b.carrier = q.id; p.contact = 0; this.event(q, `🦶 ${q.name} erobert den Ball!`); }
        continue;
      }
      // freier Ball: rollen, bremsen, an Banden abprallen
      const sub = 4, h = dt / sub;
      for (let i = 0; i < sub; i++) {
        b.x += b.vx * h; b.y += b.vy * h; const f = Math.exp(-0.7 * h); b.vx *= f; b.vy *= f;
        const hw = F.W / 2 - BALL_R, hl = F.L / 2 - BALL_R, inGoal = Math.abs(b.y) < F.goalW / 2 - BALL_R && this.lockLeft() <= 0;
        if (b.y < -hw) { b.y = -hw; b.vy = Math.abs(b.vy) * 0.8; } if (b.y > hw) { b.y = hw; b.vy = -Math.abs(b.vy) * 0.8; }
        if (!inGoal) { if (b.x < -hl) { b.x = -hl; b.vx = Math.abs(b.vx) * 0.8; } if (b.x > hl) { b.x = hl; b.vx = -Math.abs(b.vx) * 0.8; } }
        else if (Math.abs(b.x) > F.L / 2 + BALL_R) return this.goal(b.x > 0 ? 'r' : 'b', b);     // rechts liegt das Tor von Blau -> Tor für Rot
      }
      // aufnehmen: nächstes Fahrzeug in Reichweite (der Schütze erst nach 0,5 s wieder)
      let best = null, bd = PICK;
      for (const p of ps) {
        if (p.stunUntil > t || (p.id === b.shotBy && t - b.shotAt < 0.5) || this.carrying(p)) continue;
        const d = Math.hypot(p.car.x - b.x, p.car.y - b.y); if (d < bd) { bd = d; best = p; }
      }
      if (best) { b.carrier = best.id; best.contact = 0; }
    }
    // Raketen fliegen geradeaus und treffen nur Gegner; Schild schützt
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i]; r.x += Math.cos(r.h) * R_SPEED * dt; r.y += Math.sin(r.h) * R_SPEED * dt;
      if (t - r.born > R_LIFE || Math.abs(r.x) > F.L / 2 + 8 || Math.abs(r.y) > F.W / 2 + 2) { this.rockets.splice(i, 1); continue; }
      const hit = ps.find(q => q.team !== r.team && Math.hypot(q.car.x - r.x, q.car.y - r.y) < R_HIT);
      if (!hit) continue;
      this.rockets.splice(i, 1);
      if (hit.shieldUntil > t) continue;
      hit.stunUntil = t + 1; hit.conn?.send({ t: 'fx', k: 'stun', d: 1, by: R.players.get(r.owner)?.name || '?' });
      const b = this.carrying(hit);
      if (b) { b.carrier = null; b.shotBy = hit.id; b.shotAt = t; b.vx = Math.cos(r.h) * 10; b.vy = Math.sin(r.h) * 10; }
    }
  }
  lockBounce(b, p) {         // in den ersten Sekunden nach dem Anstoß zählt kein Tor
    const R = this.room, t = R.race.time, s = Math.sign(b.x);
    b.carrier = null; b.shotBy = p?.id ?? null; b.shotAt = t; b.x = s * (F.L / 2 - BALL_R - 1); b.vx = -s * 8; b.vy = 0;
    if (p && t - this.lockMsgAt > 2) { this.lockMsgAt = t; p.conn?.send({ t: 'ev', k: 'msg', big: true, text: `🔒 Noch ${Math.ceil(this.lockLeft())} s – direkt nach dem Anstoß zählt kein Tor!` }); }
  }
  event(p, text) { for (const q of this.room.players.values()) q.conn?.send({ t: 'ev', k: 'msg', text, big: false }); }
  goal(team, b) {
    const R = this.room, p = R.players.get(b.carrier ?? b.shotBy);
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
    return { balls: this.balls.map(b => [b.id, r1(b.x), r1(b.y), r1(b.vx), r1(b.vy), b.carrier ?? 0]), score: this.score, left: this.timeLeft() === null ? null : Math.ceil(this.timeLeft()),
      golden: this.golden, pause: this.pause > 0, ng: Math.ceil(this.lockLeft()), srk: this.rockets.map(r => [r1(r.x), r1(r.y), Math.round(r.h * 100) / 100]) };
  }
  results() {
    const s = this.score, winner = s.r > s.b ? 'r' : s.b > s.r ? 'b' : null;
    const scorers = [...this.scorers].map(([id, n]) => { const p = this.room.players.get(id); return p ? { name: p.name, team: p.team, kind: p.kind, goals: n } : null; }).filter(Boolean).sort((a, b) => b.goals - a.goals);
    const teams = { r: [], b: [] }; for (const p of this.racers()) teams[p.team]?.push(p.name);
    return { t: 'results', soccer: true, score: s, winner, scorers, teams };
  }
}
