// Rundkurs, Checkpoints, Richtungspfeile und Sackgassen-Absperrungen aus dem Straßennetz.
// Reine Logik (kein DOM) -> läuft im Browser und auf dem Server.
import { buildPlaces } from './places.mjs';
import { COURSE, CAR } from './config.mjs';
import { polyDistance, pointInPoly } from './geometry.mjs';

export function normName(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss').replace(/str\./g, 'strasse').replace(/[\s\-]+/g, '');
}

// ---------- Graph ----------
export function buildGraph(world) {
  const nodes = new Map();      // key -> {id,x,y,adj:[{edge,to}]}
  const edges = [];
  const key = (w, i) => (w.nodes && w.nodes[i] != null) ? 'n' + w.nodes[i] : 'c' + w.pts[i][0].toFixed(1) + ',' + w.pts[i][1].toFixed(1);
  const node = (k, p) => { let n = nodes.get(k); if (!n) nodes.set(k, n = { id: k, x: p[0], y: p[1], adj: [] }); return n; };
  for (const r of world.roads) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const ka = key(r, i), kb = key(r, i + 1);
      if (ka === kb) continue;
      const a = node(ka, r.pts[i]), b = node(kb, r.pts[i + 1]);
      const e = { i: edges.length, a: ka, b: kb, len: Math.hypot(b.x - a.x, b.y - a.y), hw: r.hw, name: r.name, norm: normName(r.name), kind: r.kind };
      if (e.len < 1e-6) continue;
      edges.push(e); a.adj.push({ edge: e, to: kb }); b.adj.push({ edge: e, to: ka });
    }
  }
  return { nodes, edges };
}

class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a; const top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}

function dijkstra(g, src, edgeOk, cost) {
  const dist = new Map([[src, 0]]), prev = new Map(), h = new Heap(); h.push(0, src);
  while (h.size) {
    const [d, u] = h.pop(); if (d > dist.get(u)) continue;
    for (const { edge, to } of g.nodes.get(u).adj) {
      if (edgeOk && !edgeOk(edge)) continue;
      const nd = d + cost(edge);
      if (nd < (dist.get(to) ?? Infinity)) { dist.set(to, nd); prev.set(to, { from: u, edge }); h.push(nd, to); }
    }
  }
  return { dist, prev };
}
function pathTo(prev, src, dst) {   // -> [{from,to,edge}]
  const out = []; let cur = dst;
  while (cur !== src) { const p = prev.get(cur); if (!p) return null; out.push({ from: p.from, to: cur, edge: p.edge }); cur = p.from; }
  return out.reverse();
}

// ---------- Kurs ----------
export function buildCourse(world, cfg = COURSE) {
  const g = buildGraph(world);
  const warnings = [], info = {};
  if (!g.nodes.size) throw new Error('Keine befahrbaren Straßen in den Kartendaten.');

  const streetNorm = cfg.streets.map(normName);
  const nodesOfStreet = n => { const s = new Set(); for (const e of g.edges) if (e.norm === n) { s.add(e.a); s.add(e.b); } return s; };
  const availableNames = () => [...new Set(g.edges.map(e => e.name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
  for (let i = 0; i < streetNorm.length; i++) {
    if (!nodesOfStreet(streetNorm[i]).size) throw new Error(`Straße "${cfg.streets[i]}" nicht in den Kartendaten. Vorhandene Namen: ${availableNames().join(', ')}`);
  }

  // Schulmittelpunkt (Hauptschule; sonst alle Schulgebäude/-flächen)
  let sc = world.mainSchoolCenter;
  if (!sc) {
    const sp = [...world.buildings.filter(b => b.school), ...world.schools].flatMap(b => b.pts);
    if (sp.length) sc = [sp.reduce((s, p) => s + p[0], 0) / sp.length, sp.reduce((s, p) => s + p[1], 0) / sp.length];
    else { sc = [0, 0]; warnings.push('Kein Schulgebäude in den Daten gefunden – Start wird nahe dem Kartenzentrum gesetzt.'); }
  } else if (!COURSE.mainSchoolName.test(world.mainSchool?.name || '')) warnings.push('Peter-Ustinov-Gesamtschule nicht namentlich gefunden.');
  info.schoolCenter = sc;

  // Startknoten: Knoten der Startstraße, der dem Schulgelände am nächsten liegt
  const nearest = set => { let best = null, bd = Infinity; for (const id of set) { const n = g.nodes.get(id); const d = Math.hypot(n.x - sc[0], n.y - sc[1]); if (d < bd) { bd = d; best = id; } } return [best, bd]; };
  const [startNode, startDist] = nearest(nodesOfStreet(streetNorm[0]));
  info.startDistToSchool = Math.round(startDist);
  if (startDist > 250) warnings.push(`Startstraße liegt ${Math.round(startDist)} m vom Schulgelände entfernt.`);

  // Legs: Start -> jede weitere Straße (anfahren + komplett entlang fahren) -> zurück zum Start (anderer Weg bevorzugt)
  const used = new Map();
  const cost = e => e.len * (1 + 10 * (used.get(e.i) || 0));
  const wideOk = e => e.hw * 2 >= cfg.routeMinWidth;      // keine Fußwege/schmalen Zufahrten im Rundkurs
  const legs = [];
  const mark = path => { for (const s of path) { used.set(s.edge.i, (used.get(s.edge.i) || 0) + 1); legs.push(s); } };
  let cur = startNode;
  for (let k = 1; k < streetNorm.length; k++) {
    const set = nodesOfStreet(streetNorm[k]);
    const r1 = dijkstra(g, cur, wideOk, cost);
    let entry = null, ed = Infinity;
    for (const id of set) { const d = r1.dist.get(id); if (d !== undefined && d < ed) { ed = d; entry = id; } }
    if (entry === null) throw new Error(`"${cfg.streets[k]}" ist vom bisherigen Kurs aus nicht erreichbar.`);
    mark(pathTo(r1.prev, cur, entry));
    const r2 = dijkstra(g, entry, e => e.norm === streetNorm[k] && wideOk(e), e => e.len);
    let exit = entry, xd = 0;
    for (const [id, d] of r2.dist) if (d > xd) { xd = d; exit = id; }
    if (exit !== entry) mark(pathTo(r2.prev, entry, exit));
    cur = exit;
  }
  const r3 = dijkstra(g, cur, wideOk, cost);
  if (cur !== startNode) {
    const back = pathTo(r3.prev, cur, startNode);
    if (!back) throw new Error('Rückweg zum Start nicht gefunden – Straßennetz nicht zusammenhängend?');
    mark(back);
  }
  if (!legs.length) throw new Error('Leerer Rundkurs.');

  // Segmente der Strecke (Richtung der Fahrt)
  let segs = legs.map(s => {
    const a = g.nodes.get(s.from), b = g.nodes.get(s.to);
    return { ax: a.x, ay: a.y, bx: b.x, by: b.y, len: s.edge.len, hw: s.edge.hw, from: s.from, name: s.edge.name };
  });
  // Startlinie ein Stück hinter den Startknoten schieben
  const off = Math.min(cfg.startOffset, segs[0].len * 0.5);
  if (off > 0.5) {
    const f = segs[0], t = off / f.len;
    const mx = f.ax + (f.bx - f.ax) * t, my = f.ay + (f.by - f.ay) * t;
    const first = { ...f, ax: mx, ay: my, len: f.len - off, from: null };
    const last = { ...f, bx: mx, by: my, len: off };
    segs = [first, ...segs.slice(1), last];
  }
  let acc = 0; for (const s of segs) { s.s0 = acc; s.tx = (s.bx - s.ax) / s.len; s.ty = (s.by - s.ay) / s.len; acc += s.len; }
  const route = { segs, length: acc };
  route.locate = s => { s = ((s % acc) + acc) % acc; let lo = 0, hi = segs.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (segs[m].s0 <= s) lo = m; else hi = m - 1; } return [lo, s - segs[lo].s0]; };
  route.pointAt = s => { const [i, d] = route.locate(s), g2 = segs[i]; return { x: g2.ax + g2.tx * d, y: g2.ay + g2.ty * d, tx: g2.tx, ty: g2.ty, hw: g2.hw, seg: i }; };

  // Prüfungen
  const reuse = [...used.values()].filter(c => c > 1).length / used.size;
  info.length = Math.round(acc); info.edges = used.size; info.reuse = Math.round(reuse * 100) / 100;
  if (acc < 400) warnings.push(`Rundkurs nur ${Math.round(acc)} m lang.`);
  if (acc > 6000) warnings.push(`Rundkurs sehr lang (${Math.round(acc)} m).`);
  if (reuse > 0.15) warnings.push(`${Math.round(reuse * 100)} % der Straßenabschnitte werden mehrfach befahren (Kurs geht teils hin und zurück).`);
  info.streetsDriven = [...new Set(segs.map(s => s.name).filter(Boolean))];

  // Checkpoints / Start-Ziel
  const n = Math.max(6, Math.round(acc / cfg.gateSpacing));
  const gates = [];
  let prevS = 0;
  for (let k = 0; k < n; k++) {
    let sNom = k * acc / n;
    if (k > 0) {       // Checkpoint in die Mitte eines langen, geraden Abschnitts nahe der Sollposition legen (nicht in Knicke);
      let best = null, bl = 0;                       // dabei immer hinter dem vorigen Checkpoint bleiben (strikt aufsteigend)
      for (let ds = -cfg.gateSpacing * 0.4; ds <= cfg.gateSpacing * 0.4; ds += 5) {
        const sc2 = sNom + ds; if (sc2 < prevS + 45 || sc2 > acc - 45) continue;
        const [i] = route.locate(sc2), sg = segs[i], mid = sg.s0 + sg.len / 2;
        if (sg.len > bl && mid >= prevS + 45 && mid <= acc - 45) { bl = sg.len; best = mid; }
      }
      sNom = (best !== null && bl >= 15) ? best : Math.max(sNom, prevS + 45);
    }
    prevS = sNom;
    const p = route.pointAt(sNom), half = p.hw + cfg.gateExtra + 1, nx = -p.ty, ny = p.tx;
    gates.push({ i: k, s: sNom, x: p.x, y: p.y, tx: p.tx, ty: p.ty, hw: p.hw, a: [p.x - nx * half, p.y - ny * half], b: [p.x + nx * half, p.y + ny * half] });
  }

  // Richtungspfeile an Kreuzungen (Grad >= 3): ein kleiner Pfeil in die neue Richtung (die durchgezogene Streckenlinie zeigt den Rest)
  const arrows = [];
  const degree = id => new Set(g.nodes.get(id).adj.map(a => a.to)).size;
  for (let i = 0; i < segs.length; i++) {
    const sg = segs[i], id = sg.from;
    if (!id || degree(id) < 3) continue;
    const prevSeg = segs[(i - 1 + segs.length) % segs.length];
    const dOut = Math.min(sg.len * 0.5, sg.hw + 7), dIn = Math.min(prevSeg.len * 0.5, prevSeg.hw + 12);
    if (arrows.some(a => Math.hypot(a.x - sg.ax, a.y - sg.ay) < 25)) continue;      // dicht beieinander liegende Kreuzungen: nur ein Pfeil
    arrows.push({ x: sg.ax + sg.tx * dOut, y: sg.ay + sg.ty * dOut, dx: sg.tx, dy: sg.ty, size: Math.min(2.6, Math.max(1.6, sg.hw * 0.5)) });
  }

  // Sackgassen: Nebenstraßen enden nach max. deadEndMax Metern (oder früher am Straßenende) mit einer Absperrung
  const routeEdges = new Set(used.keys());
  const routeNodes = new Set(); for (const s of legs) { routeNodes.add(s.from); routeNodes.add(s.to); }
  const barriers = [], visited = new Set();
  const queue = [];
  // Nur Nebenstraßen absperren, die irgendwohin führen (Rückkehr zum Kurs oder weiter weg). Reine Sackgassen bleiben offen –
  // man kann dort ohnehin nur umdrehen. So gibt es deutlich weniger Hindernisse.
  const leadsAway = (edge, from) => {
    const seen = new Set([edge.i]), stack = [{ node: edge.a === from ? edge.b : edge.a, d: edge.len }];
    let total = edge.len;
    while (stack.length) {
      const { node, d } = stack.pop();
      if (routeNodes.has(node) && node !== from) return true;
      for (const a of g.nodes.get(node).adj) {
        if (seen.has(a.edge.i) || routeEdges.has(a.edge.i)) continue;
        seen.add(a.edge.i); total += a.edge.len; if (total > cfg.deadEndOpen) return true;
        stack.push({ node: a.to, d: d + a.edge.len });
      }
    }
    return false;
  };
  for (const id of routeNodes) for (const { edge, to } of g.nodes.get(id).adj) if (!routeEdges.has(edge.i)) queue.push({ edge, from: id, d: 0, fromRoute: true, extra: !leadsAway(edge, id) });
  let curExtra = false;
  const placeBarrier = (edge, from, pos, why) => {
    const a = g.nodes.get(from), b = g.nodes.get(edge.a === from ? edge.b : edge.a);
    const t = Math.max(0, Math.min(1, pos / edge.len)), x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
    if (barriers.some(o => Math.hypot(o.x - x, o.y - y) < 3)) return;
    const tx = (b.x - a.x) / edge.len, ty = (b.y - a.y) / edge.len, hl = edge.hw + 0.7, th = 2.0, nx = -ty, ny = tx;
    barriers.push({
      extra: curExtra, x, y, tx, ty, halfLen: hl, why, name: edge.name,
      pts: [[x - nx * hl - tx * th, y - ny * hl - ty * th], [x + nx * hl - tx * th, y + ny * hl - ty * th], [x + nx * hl + tx * th, y + ny * hl + ty * th], [x - nx * hl + tx * th, y - ny * hl + ty * th]]
    });
  };
  while (queue.length) {
    const { edge, from, d, fromRoute, extra } = queue.shift(); curExtra = !!extra;
    if (visited.has(edge.i)) continue; visited.add(edge.i);
    const to = edge.a === from ? edge.b : edge.a;
    const minOff = fromRoute ? Math.min(cfg.barrierMinOffset, edge.len * 0.8) : 0;
    if (d + edge.len >= cfg.deadEndMax) { placeBarrier(edge, from, Math.max(minOff, cfg.deadEndMax - d), '60m'); continue; }
    if (routeNodes.has(to)) { placeBarrier(edge, from, edge.len / 2, 'Abkürzung'); continue; }
    const next = g.nodes.get(to).adj.filter(a => a.edge !== edge && !routeEdges.has(a.edge.i));
    if (!next.length) { if (extra) placeBarrier(edge, from, Math.max(minOff, Math.min(edge.len - 1.2, cfg.deadEndMax - d)), 'Ende'); continue; }   // Straßenende: nur bei „viel“
    for (const a of next) queue.push({ edge: a.edge, from: to, d: d + edge.len, fromRoute: false, extra });
  }
  // Hindernis-Menge (Lehrkraft): wenig = jede zweite nötige Sperre, mittel = alle nötigen, viel = zusätzlich Sackgassen (bis +50 %)
  const base = barriers.filter(b => !b.extra), extra = barriers.filter(b => b.extra);
  const lvl = cfg.obstacles || 'mittel';
  const chosen = lvl === 'wenig' ? base.filter((b, k) => k % 2 === 0) : lvl === 'viel' ? [...base, ...extra.slice(0, Math.ceil(base.length * 0.5))] : base;
  barriers.length = 0; chosen.forEach((b, k) => { b.i = k; barriers.push(b); });
  for (const b of barriers) world.addObstacle({ pts: b.pts, kind: 'barrier', bi: b.i });

  // Aufstellplätze hinter der Startlinie
  const spawn = i => {
    const back = 6 + 6 * Math.floor(i / 3), p = route.pointAt(-back);       // 3 Autos pro Reihe, bis ca. 40 Fahrer
    const lat = ((i % 3) - 1) * Math.min(3.4, p.hw * 0.5);
    return { x: p.x - p.ty * lat, y: p.y + p.tx * lat, heading: Math.atan2(p.ty, p.tx) };
  };

  // Orte (Zebrastreifen, Schulen, Bäcker …) mit Spezialeffekten
  const places = buildPlaces(world.map, route, lvl);
  world.zones = places.zones; world.kids = places.spots;
  info.places = { kreuzungen: places.spots.length, boxen: places.boxes.length, marken: places.marks.length };

  // Kurven (für Schilder und Pfeile): Richtungsänderung über 20 m von mehr als ca. 23°
  const curves = findCurves(route);
  // Schleichwege: wenige Fußwege, die ein Stück abkürzen (befahrbar, unauffällig wie ein Fußweg gezeichnet)
  const shortcuts = findShortcuts(world, route, gates, places, barriers);
  info.shortcuts = shortcuts.map(c => Math.round(c.saving));
  // Schikanen: zwei versetzte Baustellen-Absperrungen auf geraden Stücken -> kurzer Spurwechsel links/rechts
  const chicanes = placeChicanes(world, route, curves, gates, places, barriers, shortcuts, cfg.chicanes || 0);
  info.chicanes = chicanes.length;
  // PUG-Ringe auf der Strecke: Hindernisse auf einer Fahrbahnhälfte (abwechselnd links/rechts), nicht in Kurven, nicht am Zebrastreifen
  const pugs = [], L = route.length, stepP = 160 / ({ wenig: 0.5, mittel: 1, viel: 1.5 }[lvl] || 1);   // seltener als vorher (110 m)
  let side = 1;
  for (let s0 = 90; s0 < L - 45; s0 += stepP) {
    let s1 = s0; const bad = s => curves.some(c => Math.abs(c.s - s) < 22) || gates.some(gt => Math.abs(gt.s - s) < 8);
    while (s1 < s0 + 30 && bad(s1)) s1 += 3;
    if (bad(s1)) continue;
    const p = route.pointAt(s1);
    if (places.spots.some(k => Math.hypot(k.x - p.x, k.y - p.y) < 25) || barriers.some(b => Math.hypot(b.x - p.x, b.y - p.y) < 12)) continue;
    if (shortcuts.some(c => Math.abs(c.s0 - s1) < 20 || Math.abs(c.s1 - s1) < 20)) continue;
    if (chicanes.some(c => s1 > c.s1 - 35 && s1 < c.s2 + 35)) continue;                     // nicht in die Schikane
    const r = 1.0, lat = side * Math.max(1.6, p.hw - 1.5),         // nah am Rand: ragt nur ~2,5 m in die Fahrbahn
      x = p.x - p.ty * lat, y = p.y + p.tx * lat; side = -side;
    const pts = []; for (let k = 0; k < 8; k++) pts.push([x + Math.cos(k * Math.PI / 4) * r, y + Math.sin(k * Math.PI / 4) * r]);
    pugs.push({ i: pugs.length, x, y, r, tx: p.tx, ty: p.ty, s: s1 }); world.addObstacle({ pts, kind: 'pug', pi: pugs.length - 1 });
  }
  info.pugs = pugs.length; info.curves = curves.length;

  return { route, gates, arrows, barriers, spawn, graph: g, warnings, info, laps: cfg.laps, countdown: cfg.countdown, startNode, places, curves, pugs, shortcuts, chicanes, spectators: placeSpectators(world, route) };
}

// Kurven entlang der Route: Scheitel (s, Richtung d>0 = rechts), Schild 45 m vorher, Richtungstafel am Scheitel außen
export function findCurves(route) {
  const L = route.length, out = []; if (!L) return out;
  const hAt = s => { const p = route.pointAt(((s % L) + L) % L); return Math.atan2(p.ty, p.tx); };
  const turn = s => Math.atan2(Math.sin(hAt(s + 10) - hAt(s - 10)), Math.cos(hAt(s + 10) - hAt(s - 10)));
  let best = null;
  for (let s = 0; s < L; s += 2) {
    const d = turn(s);
    if (Math.abs(d) > 0.4) { if (!best || Math.abs(d) > Math.abs(best.d)) best = { s, d }; }
    else if (best) { out.push(best); best = null; }
  }
  if (best) out.push(best);
  return out.filter((c, i) => !out.some((o, j) => j !== i && Math.abs(o.s - c.s) < 18 && Math.abs(o.d) > Math.abs(c.d)))
    .map(c => ({ s: c.s, d: c.d, right: c.d > 0, apex: route.pointAt(c.s), adv: route.pointAt(((c.s - 45) % L + L) % L) }));
}

// Schleichwege: Fuß-/Radweg-Stück, das zwei Stellen der Strecke verbindet und dabei mindestens 30 m spart.
// Nicht über Start/Ziel, höchstens 1 Checkpoint übersprungen (das Rundenzählen verzeiht bis zu 2), frei von Hindernissen.
// Höchstens 2 pro Strecke (1 bei kurzen), Ersparnis gedeckelt, damit sie nur ein kleiner Vorteil sind.
const SC_KINDS = new Set(['footway', 'path', 'cycleway', 'pedestrian', 'track']);
const _sn = {};
export function findShortcuts(world, route, gates, places, barriers) {
  if (!world.decorRoads?.length || !world.addShortcut) return [];
  const L = route.length, segs = route.segs, HW = 1.8;
  const proj = (x, y) => { let best = null; for (const sg of segs) { let t = (x - sg.ax) * sg.tx + (y - sg.ay) * sg.ty; t = Math.max(0, Math.min(sg.len, t)); const d = Math.hypot(x - sg.ax - sg.tx * t, y - sg.ay - sg.ty * t); if (!best || d < best.d) best = { d, s: sg.s0 + t, hw: sg.hw }; } return best; };
  const freeAt = (x, y) => { let ok = true; world.queryObstacles(x - 4, y - 4, x + 4, y + 4, o => { if (ok && polyDistance(x, y, o.pts, _sn) < CAR.circleR + 0.35) ok = false; }); return ok; };
  const clear = pts => { for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.2)); for (let k = 0; k <= n; k++) if (!freeAt(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)) return false; } return true; };
  // Fußweg-Netz als Graph (OSM-Wege teilen sich Knoten an den Enden/Kreuzungen)
  const key = q => Math.round(q[0] * 2) + ',' + Math.round(q[1] * 2), V = new Map();
  const vert = q => { const k = key(q); let v = V.get(k); if (!v) V.set(k, v = { k, q, adj: [], pr: proj(q[0], q[1]) }); return v; };
  for (const w of world.decorRoads) {
    if (!SC_KINDS.has(w.kind)) continue;
    for (let i = 0; i < w.pts.length - 1; i++) {
      const a = vert(w.pts[i]), b = vert(w.pts[i + 1]), d = Math.hypot(b.q[0] - a.q[0], b.q[1] - a.q[1]);
      if (d > 0.01) { a.adj.push([b, d]); b.adj.push([a, d]); }
    }
  }
  const entries = [...V.values()].filter(v => v.pr.d < v.pr.hw + 7 && v.pr.s > 50 && v.pr.s < L - 50);
  const cands = [];
  for (const u of entries) {             // kürzeste Fußwege ab dieser Einfahrt (bis 260 m)
    const dist = new Map([[u, 0]]), prev = new Map(), todo = [u];
    while (todo.length) {
      let bi = 0; for (let k = 1; k < todo.length; k++) if (dist.get(todo[k]) < dist.get(todo[bi])) bi = k;
      const x = todo.splice(bi, 1)[0], dx = dist.get(x);
      for (const [y, d] of x.adj) { const nd = dx + d; if (nd > 260 || nd >= (dist.get(y) ?? Infinity)) continue; dist.set(y, nd); prev.set(y, x); todo.push(y); }
    }
    for (const v of entries) {
      if (v === u || !dist.has(v)) continue;
      const ds = v.pr.s - u.pr.s; if (ds <= 0 || ds > 320) continue;
      const lp = dist.get(v) + u.pr.d + v.pr.d, saving = ds - lp;
      if (saving < 25 || saving > 100) continue;
      if (gates.filter(g => g.s > u.pr.s && g.s < v.pr.s).length > 2) continue;
      const path = []; for (let x = v; x; x = prev.get(x)) { path.unshift(x.q); if (x === u) break; }
      let away = 0; for (let k = 0; k < path.length - 1; k++) { const m = proj((path[k][0] + path[k + 1][0]) / 2, (path[k][1] + path[k + 1][1]) / 2); away = Math.max(away, m.d - m.hw); }
      for (const q of path) { const m = proj(q[0], q[1]); away = Math.max(away, m.d - m.hw); }
      if (away < 6) continue;            // nur Gehweg neben der Straße: kein Schleichweg
      cands.push({ path, s0: u.pr.s, s1: v.pr.s, saving });
    }
  }
  // dazu Trampelpfade: gerade Abkürzung über freie Fläche (Wiese, Hof), wo die Strecke einen Bogen macht
  for (let a = 60; a < L - 120; a += 6) {
    const pa = route.pointAt(a);
    for (let b = a + 60; b < Math.min(a + 260, L - 50); b += 6) {
      const pb = route.pointAt(b), ch = Math.hypot(pb.x - pa.x, pb.y - pa.y), saving = b - a - ch;
      if (saving < 30 || saving > 70 || ch < 25) continue;
      const m = proj((pa.x + pb.x) / 2, (pa.y + pb.y) / 2); if (m.d - m.hw < 8) continue;
      if (gates.filter(g => g.s > a && g.s < b).length > 2) continue;
      cands.push({ path: [[pa.x + (pb.x - pa.x) * 0.15, pa.y + (pb.y - pa.y) * 0.15], [(pa.x + pb.x) / 2, (pa.y + pb.y) / 2], [pa.x + (pb.x - pa.x) * 0.85, pa.y + (pb.y - pa.y) * 0.85]], s0: a, s1: b, saving, chord: true });
    }
  }
  cands.sort((p, q) => (q.chord ? 0 : 20) + q.saving - (p.chord ? 0 : 20) - p.saving);   // echte Fußwege bevorzugen
  const out = [], max = L < 1100 ? 1 : 2;
  for (const c of cands) {
    if (out.length >= max) break;
    if (out.some(o => c.s0 < o.s1 + 80 && c.s1 > o.s0 - 80)) continue;
    const mid = c.path;
    const pa = route.pointAt(c.s0), pb = route.pointAt(c.s1);
    const pts = [[pa.x, pa.y], ...mid, [pb.x, pb.y]].map(q => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]);
    if (!clear(pts)) continue;                                     // ganzer Weg frei von Gebäuden und Absperrungen
    const near = q => places.spots.some(k => Math.hypot(k.x - q[0], k.y - q[1]) < 15) || barriers.some(b => Math.hypot(b.x - q[0], b.y - q[1]) < 8);
    if (pts.some(near)) continue;
    world.addShortcut(pts, HW);
    out.push({ pts, s0: c.s0, s1: c.s1, saving: c.saving, hw: HW, chord: !!c.chord });
  }
  return out;
}

// Schikanen: auf geraden, breiten Stücken; nicht an Kurven, Checkpoints, Querungen, Absperrungen, Schleichwegen.
// Absperrung A sperrt eine Seite (Gehweg und gut ein Drittel der Fahrbahn), 34 m weiter sperrt B die andere Seite. Es bleiben ~60 % der Fahrbahn frei.
export const CHICANE_GAP = 34;          // Abstand der beiden Absperrungen (vorher 17 m: zu enger Slalom)
export function placeChicanes(world, route, curves, gates, places, barriers, shortcuts, n) {
  if (!n) return [];
  const L = route.length, out = [], cands = [];
  const head = s => { const p = route.pointAt(s); return Math.atan2(p.ty, p.tx); };
  const turn = (a, b) => { let d = head(b) - head(a); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
  for (let s = 90; s < L - 80; s += 5) {
    const e = s + CHICANE_GAP;
    let ok = true;
    for (let t = s - 15; t <= e + 15 && ok; t += 5) if (route.pointAt(t).hw < 3.2) ok = false;
    if (!ok || turn(s - 25, e + 25) > 0.15) continue;
    if (curves.some(c => c.s > s - 50 && c.s < e + 40)) continue;
    if (gates.some(g => g.s > s - 12 && g.s < e + 12)) continue;
    const pm = route.pointAt((s + e) / 2);
    if (places.spots.some(k => Math.hypot(k.x - pm.x, k.y - pm.y) < 40)) continue;
    if (barriers.some(b => Math.hypot(b.x - pm.x, b.y - pm.y) < 25)) continue;
    if (shortcuts.some(c => (c.s0 > s - 40 && c.s0 < e + 40) || (c.s1 > s - 40 && c.s1 < e + 40))) continue;
    cands.push(s);
  }
  // gleichmäßig verteilen: je Abschnitt der Kandidat nächst der Abschnittsmitte
  for (let k = 0; k < n; k++) {
    const mid = (k + 0.5) * L / n; let best = null;
    for (const s of cands) if (!out.some(c => Math.abs(c.s1 - s) < 150) && (best === null || Math.abs(s - mid) < Math.abs(best - mid))) best = s;
    if (best === null || Math.abs(best - mid) > L / n) continue;
    const sgn = out.length % 2 ? -1 : 1, hw = route.pointAt(best).hw, c = { s1: best, s2: best + CHICANE_GAP, sgn, hw, parts: [] };
    for (const [sAt, lo, hi] of [[c.s1, -hw - 3.2, -hw * 0.25], [c.s2, hw * 0.25, hw + 3.2]]) {
      const a = route.pointAt(sAt - 0.8), b = route.pointAt(sAt + 0.8), nx = -a.ty, ny = a.tx, l0 = lo * sgn, l1 = hi * sgn;
      const pts = [[a.x + nx * l0, a.y + ny * l0], [b.x + nx * l0, b.y + ny * l0], [b.x + nx * l1, b.y + ny * l1], [a.x + nx * l1, a.y + ny * l1]];
      world.addObstacle({ pts, kind: 'chicane' });
      c.parts.push({ pts, x: (a.x + b.x) / 2 + nx * (l0 + l1) / 2, y: (a.y + b.y) / 2 + ny * (l0 + l1) / 2, tx: a.tx, ty: a.ty, w: Math.abs(l1 - l0) });
    }
    out.push(c);
  }
  return out.sort((a, b) => a.s1 - b.s1);
}
// Ideallinie durch die Schikanen (seitlicher Versatz in m, + = links der Fahrtrichtung): für die Computer-Fahrer
export function chicaneLane(course, s) {
  for (const c of course.chicanes || []) {
    const off = 0.4 * c.hw * c.sgn;      // A sperrt die rechte Seite (sgn 1) -> links vorbei, bei B rechts vorbei
    if (s < c.s1 - 30 || s > c.s2 + 30) continue;
    if (s < c.s1 - 12) return off * (s - (c.s1 - 30)) / 18;
    if (s < c.s1 + 2) return off;
    if (s < c.s2 - 2) return off - 2 * off * (s - (c.s1 + 2)) / (c.s2 - c.s1 - 4);
    if (s < c.s2 + 12) return -off;
    return -off * (1 - (s - (c.s2 + 12)) / 18);
  }
  return 0;
}

// Zuschauer: kleine jubelnde Figuren auf dem Schulgelände neben Start und Ziel (nur Deko, keine Hindernisse)
export function placeSpectators(world, route, max = 36) {
  const L = route.length, out = [], tmp = {};
  const inSchool = (x, y) => world.schools.some(sc => pointInPoly(x, y, sc.pts));
  const free = (x, y) => { if (world.roadDist && world.roadDist(x, y) < 1.2) return false; let ok = true; world.queryObstacles(x - 2, y - 2, x + 2, y + 2, o => { if (ok && polyDistance(x, y, o.pts, tmp) < 1.0) ok = false; }); return ok; };
  for (const pass of [true, false]) {             // erst nur Schulgelände; falls dort kein Platz, neben dem Start
    for (let d = 0; d < 170 && out.length < max; d += 2.5) for (const s of [d, L - d]) for (const side of [1, -1]) {
      if (out.length >= max) break;
      const p = route.pointAt(s), lat = side * (p.hw + 4 + ((s * 7.3) % 4)), x = p.x - p.ty * lat, y = p.y + p.tx * lat;
      if (pass && !inSchool(x, y)) continue;
      if (!pass && d > 60) continue;
      if (out.some(o => Math.hypot(o.x - x, o.y - y) < 2.2) || !free(x, y)) continue;
      out.push({ x, y, face: Math.atan2(p.y - y, p.x - x), i: out.length });
    }
    if (out.length >= 8) break;
  }
  return out;
}
