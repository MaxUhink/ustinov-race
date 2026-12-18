// Canvas-Rendering. Alle Zeichnungen in Weltmeter-Koordinaten (Kamera = Transform).
import { zoom } from './zoom.mjs';
import { hopOf } from './session.mjs';
import { soccerStations, STATION_R } from '../shared/arena.mjs';
import { CAR, PHYS, ROAD_STYLE, ROAD_WIDTH, DEFAULT_ROAD_WIDTH } from '../shared/config.mjs';
import { ITEMS } from '../shared/items.mjs';
import { kidsAt, PLACE_ICON } from '../shared/places.mjs';
import { drawVehicle } from './vehicles.mjs';
import { buildScenery } from './scenery.mjs';

const imgRing = new Image(); imgRing.src = 'assets/pug-ring.png';
const imgLogo = new Image(); imgLogo.src = 'assets/pug-logo.png';
const ready = im => im.complete && im.naturalWidth > 0;

const COL = {
  grass: '#8fbf7a', school: '#cfe3a6', schoolEdge: '#7fa04f', pitch: '#6fae5e', pitchLine: 'rgba(255,255,255,.85)',
  casing: '#4a4d52', building: '#c9bcab', buildingEdge: '#8b7c6a', schoolB: '#f08a3c', schoolBEdge: '#9c4a10'
};

const ZOOM2D = { '-2': 0.45, '-1': 0.68, 0: 1, 1: 1.45, 2: 2.1 };
export function createRenderer(canvas, world, course) {
  const ctx = canvas.getContext('2d');
  const cam = { x: 0, y: 0, ppm: 8 };
  let debug = false;
  const skids = [];   // Reifenspuren [x1,y1,x2,y2,alpha]

  const poly = pts => { const p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); p.closePath(); return p; };
  const line = pts => { const p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); return p; };

  // Straßen: je Typ ein Pfad, damit nur ~10 Strokes pro Frame nötig sind
  // … und in 120-m-Kacheln zerlegt: pro Bild werden nur die sichtbaren Kacheln gezeichnet (wichtig für langsame Handys)
  const RC = 120, groups = new Map(), tiles = new Map();
  const scRoads = (course.shortcuts || []).map(c => ({ kind: 'footway', pts: c.pts, w: 2.4 }));      // Schleichwege: wie ein Fußweg, nur etwas breiter
  for (const r of [...world.roads, ...world.decorRoads, ...scRoads]) {
    const kind = r.kind, width = r.w || (r.hw ? r.hw * 2 : 1.2), k = kind + '|' + width;
    if (!groups.has(k)) groups.set(k, { key: k, kind, width, decor: !r.hw });
    let prev = null;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1], tk = Math.floor((a[0] + b[0]) / 2 / RC) + ':' + Math.floor((a[1] + b[1]) / 2 / RC);
      let t = tiles.get(tk); if (!t) { const [tx, ty] = tk.split(':').map(Number); tiles.set(tk, t = { x: tx * RC, y: ty * RC, paths: new Map() }); }
      let path = t.paths.get(k); if (!path) t.paths.set(k, path = new Path2D());
      if (prev !== tk + '|' + (i - 1)) path.moveTo(a[0], a[1]);
      path.lineTo(b[0], b[1]); prev = tk + '|' + i;
    }
  }
  const routeNames = new Set(course.info?.streetsDriven || []);
  const roadGroups = [...groups.values()].sort((a, b) => a.width - b.width), roadTiles = [...tiles.values()];
  const scenery = buildScenery(world);

  const buildingsPath = new Path2D(), schoolPath = new Path2D(), school2Path = new Path2D();
  for (const b of world.buildings) (b.main ? schoolPath : b.school ? school2Path : buildingsPath).addPath(poly(b.pts));
  const areaPaths = world.schools.map(s => poly(s.pts));
  const pitchPaths = world.pitches.map(s => poly(s.pts));
  const routePath = new Path2D();
  course.route.segs.forEach((s, i) => { if (i === 0) routePath.moveTo(s.ax, s.ay); routePath.lineTo(s.bx, s.by); });
  routePath.closePath();
  const chevrons = [];
  for (let s = 4; s < course.route.length; s += 9) { const q = course.route.pointAt(s); chevrons.push({ x: q.x, y: q.y, a: Math.atan2(q.ty, q.tx) }); }

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, Q.dpr);
    const w = Math.floor(innerWidth * dpr), h = Math.floor(innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return dpr;
  }

  function drawCar(c, color, label, mine, sc = 1, labelPx = 0) {
    const hp = hopOf(c);                                   // Treffer/Sprung: Auto „hüpft“ (größer, Schatten bleibt am Boden)
    if (hp) { ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(c.x + .3, c.y + .4, CAR.length * .5 * sc, CAR.width * .55 * sc, c.heading, 0, 7); ctx.fill(); sc *= 1 + Math.sin(Math.PI * hp.f) * (hp.big ? 0.55 : hp.jump ? 0.4 : 0.2); }
    ctx.save(); ctx.translate(c.x, c.y); ctx.scale(sc, sc); ctx.rotate(c.heading + (c.spin || 0));
    const L = CAR.length, W = CAR.width;
    if (c.boostT > 0 || (c.flags & 2)) { const f = 1.6 + Math.random() * 1.2; ctx.fillStyle = 'rgba(255,170,30,.9)'; ctx.beginPath(); ctx.moveTo(-L / 2, -W * .3); ctx.lineTo(-L / 2 - f, 0); ctx.lineTo(-L / 2, W * .3); ctx.fill(); ctx.fillStyle = 'rgba(255,240,150,.95)'; ctx.beginPath(); ctx.moveTo(-L / 2, -W * .15); ctx.lineTo(-L / 2 - f * .55, 0); ctx.lineTo(-L / 2, W * .15); ctx.fill(); }
    drawVehicle(ctx, c.kind || 'auto', color, c);
    ctx.restore();
    if (label) {
      const fs = labelPx ? labelPx / cam.ppm : 1.6;
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(-cam.a); ctx.translate(0, -3.2 * sc); ctx.font = `bold ${fs}px system-ui, Arial`; ctx.textAlign = 'center';
      ctx.lineWidth = fs * .22; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.strokeText(label, 0, 0);
      ctx.fillStyle = mine ? '#ffd54f' : '#fff'; ctx.fillText(label, 0, 0); ctx.restore();
    }
  }

  // Eigenes Fahrzeug: leuchtender, pulsierender Ring darunter und ein „DU“-Pfeil darüber – immer gut zu finden
  function drawMine(c) {
    const t = performance.now() / 1000, r = 3.9 + 0.3 * Math.sin(t * 5);
    ctx.save(); ctx.translate(c.x, c.y);
    ctx.fillStyle = 'rgba(255,235,59,.28)'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 1.0; ctx.strokeStyle = 'rgba(0,0,0,.9)'; ctx.stroke();
    ctx.lineWidth = .6; ctx.strokeStyle = '#ffeb3b'; ctx.stroke();
    ctx.restore();
  }
  function drawMineTag(c) {
    const t = performance.now() / 1000, bob = Math.sin(t * 4) * .3;
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(-(cam.a || 0)); ctx.translate(0, 4.4 + bob); ctx.scale(1.45, 1.45);   // unter dem Auto: verdeckt nichts, was vorne liegt
    ctx.fillStyle = '#ffeb3b'; ctx.strokeStyle = '#000'; ctx.lineWidth = .3; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.roundRect(-2.1, .5, 4.2, 2.1, .6); ctx.moveTo(-.8, .5); ctx.lineTo(0, -.7); ctx.lineTo(.8, .5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffeb3b'; ctx.fillRect(-.75, .3, 1.5, .4);
    ctx.fillStyle = '#000'; ctx.font = 'bold 1.6px system-ui, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('DU', 0, 1.55);
    ctx.textBaseline = 'alphabetic'; ctx.restore();
  }

  // Ustinov-Stadion / Übungsplatz
  function drawArena() {
    const A = world.arena, hl = A.L / 2, hw = A.W / 2;
    if (A.kind === 'soccer') {
      for (let i = 0; i < A.L / 10; i++) { ctx.fillStyle = i % 2 ? '#5aa04a' : '#64ad53'; ctx.fillRect(-hl + i * 10, -hw, 10, A.W); }
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = .35;
      ctx.strokeRect(-hl, -hw, A.L, A.W); ctx.beginPath(); ctx.moveTo(0, -hw); ctx.lineTo(0, hw); ctx.stroke();
      const k = A.W / 68;                             // Markierungen wachsen mit dem Feld (Maße für 68 m Breite)
      ctx.beginPath(); ctx.arc(0, 0, 9.15 * k, 0, Math.PI * 2); ctx.stroke();
      for (const s of [-1, 1]) { ctx.strokeRect(s < 0 ? -hl : hl - 16.5 * k, -20 * k, 16.5 * k, 40 * k); ctx.strokeRect(s < 0 ? -hl : hl - 5.5 * k, -9.2 * k, 5.5 * k, 18.4 * k); }
      if (ready(imgRing)) { ctx.globalAlpha = .55; ctx.drawImage(imgRing, -8 * k, -8 * k, 16 * k, 16 * k); ctx.globalAlpha = 1; }
      for (const s of [-1, 1]) {                       // Tore: links Rot verteidigt, rechts Blau
        const x0 = s < 0 ? -hl - A.goalD : hl, g = A.goalW / 2;
        ctx.fillStyle = s < 0 ? 'rgba(229,57,53,.35)' : 'rgba(30,136,229,.35)'; ctx.fillRect(x0, -g, A.goalD, A.goalW);
        ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = .12;
        for (let y = -g; y <= g; y += 1.2) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + A.goalD, y); ctx.stroke(); }
        for (let x = x0; x <= x0 + A.goalD; x += 1.2) { ctx.beginPath(); ctx.moveTo(x, -g); ctx.lineTo(x, g); ctx.stroke(); }
        ctx.strokeStyle = '#fff'; ctx.lineWidth = .6; ctx.beginPath(); ctx.moveTo(s * hl, -g); ctx.lineTo(s * hl, g); ctx.stroke();
      }
      for (const st of soccerStations(A)) {            // Aufladestationen: Ecken und Mitte der Längsseiten
        const col = { boost: '#ffc400', rocket: '#e53935', shield: '#1e88e5' }[st.k];
        ctx.globalAlpha = .4; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(st.x, st.y, STATION_R, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
        ctx.strokeStyle = '#fff'; ctx.lineWidth = .5; ctx.setLineDash([2, 1.2]); ctx.stroke(); ctx.setLineDash([]);
        ctx.save(); ctx.translate(st.x, st.y); ctx.rotate(-cam.a); ctx.font = '8px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#000'; ctx.fillText({ boost: '⚡', rocket: '🚀', shield: '🛡️' }[st.k], 0, .5); ctx.restore();
      }
    } else {
      ctx.fillStyle = '#6d7178'; ctx.fillRect(-hl, -hw, A.L, A.W);
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = .3; ctx.setLineDash([2, 2]);
      for (let x = -hl + 15; x < hl; x += 15) { ctx.beginPath(); ctx.moveTo(x, -hw); ctx.lineTo(x, hw); ctx.stroke(); }
      ctx.setLineDash([]);
      ctx.save(); ctx.font = 'bold 9px system-ui, Arial'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillText('ÜBUNGSPLATZ', 0, 40); ctx.restore();
      if (ready(imgRing)) { ctx.globalAlpha = .35; ctx.drawImage(imgRing, -10, -10, 20, 20); ctx.globalAlpha = 1; }
      for (const [x, y] of A.cones || []) { ctx.fillStyle = '#ff7a1a'; ctx.beginPath(); ctx.arc(x, y, .75, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, .3, 0, 7); ctx.fill(); }
    }
    ctx.fillStyle = '#3b4048'; for (const o of world.obstacles) if (o.kind === 'wall') { ctx.beginPath(); o.pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = 'rgba(240,240,240,.9)'; for (const o of world.obstacles) if (o.kind === 'net') { ctx.beginPath(); o.pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.fill(); }
  }
  function drawBall(x, y) {
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(x + .35, y + .35, 1.3, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#222'; ctx.lineWidth = .15; ctx.beginPath(); ctx.arc(x, y, 1.3, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x, y, .42, 0, 7); ctx.fill();
    for (let k = 0; k < 5; k++) { const a = k * 1.2566; ctx.beginPath(); ctx.arc(x + Math.cos(a) * .95, y + Math.sin(a) * .95, .22, 0, 7); ctx.fill(); }
  }
  function arrow(a) {
    ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(Math.atan2(a.dy, a.dx));
    const s = a.size;
    ctx.fillStyle = 'rgba(255,213,79,.95)'; ctx.strokeStyle = 'rgba(60,40,0,.8)'; ctx.lineWidth = .15;
    ctx.beginPath(); ctx.moveTo(s * 1.1, 0); ctx.lineTo(0, -s * .95); ctx.lineTo(0, -s * .38); ctx.lineTo(-s * 1.0, -s * .38);
    ctx.lineTo(-s * 1.0, s * .38); ctx.lineTo(0, s * .38); ctx.lineTo(0, s * .95); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  const last = {};
  // Automatische Qualität: läuft das Bild zu langsam (< ~40 Bilder/s), wird schrittweise vereinfacht (nie wieder hoch während derselben Strecke)
  const Q = { lvl: 0, dpr: 1.5, ema: 16, bad: 0, t: 0 };
  const LV = [{ dpr: 1.5 }, { dpr: 1.15 }, { dpr: 0.9 }];
  try { const s = +localStorage.getItem('ur-q'); if (s > 0) { Q.lvl = Math.min(2, s); Q.dpr = LV[Q.lvl].dpr; } } catch {}
  function adapt(view) {
    const now = performance.now(), dt = now - (Q.t || now); Q.t = now;
    if (view || dt <= 0 || dt > 250) return;
    Q.ema += (dt - Q.ema) * 0.08;
    Q.bad = Q.ema > 25 ? Q.bad + dt : Math.max(0, Q.bad - dt * 0.5);
    if (Q.bad > 1500 && Q.lvl < 2) { Q.lvl++; Q.dpr = LV[Q.lvl].dpr; Q.bad = 0; Q.ema = 16; try { localStorage.setItem('ur-q', Q.lvl); } catch {} }
  }
  function render(session, hudInfo, view) {
    adapt(view);
    const dpr = resize(), car = session.viewCar || session.me;
    // Kamera: folgt dem Auto, Zoom nimmt mit Tempo ab
    if (view) { cam.x = view.x; cam.y = view.y; cam.ppm = view.ppm; cam.init = true; }       // Tafel-Ansicht: feste Kamera über der ganzen Strecke
    else {
      const sp = Math.min(Math.hypot(car.vx, car.vy) / PHYS.maxSpeed, 1);
      const targetPpm = (innerHeight / (80 + 55 * sp)) * ZOOM2D[zoom.get()];
      cam.ppm += (targetPpm - cam.ppm) * 0.05;
      const lx = car.x + car.vx * 0.35, ly = car.y + car.vy * 0.35;
      cam.x += (lx - cam.x) * 0.15; cam.y += (ly - cam.y) * 0.15;
      if (!cam.init) { cam.x = car.x; cam.y = car.y; cam.init = true; }
    }
    const k = cam.ppm * dpr, W = canvas.width, H = canvas.height;
    const rot = !view && !document.body.classList.contains('norot');            // Karte dreht sich mit: Fahrzeug zeigt immer nach oben
    if (rot) { if (cam.rot === undefined) cam.rot = car.heading; let d = car.heading - cam.rot; d = Math.atan2(Math.sin(d), Math.cos(d)); cam.rot += d * 0.12; }
    cam.a = rot ? -Math.PI / 2 - cam.rot : 0;
    const py = rot ? H * 0.64 : H / 2;
    last.k = k; last.W = W; last.py = py; last.dpr = dpr;
    let vx0, vx1, vy0, vy1;
    if (rot) { const R = Math.hypot(W / 2, Math.max(py, H - py)) / k + 4; vx0 = cam.x - R; vx1 = cam.x + R; vy0 = cam.y - R; vy1 = cam.y + R; }
    else { vx0 = cam.x - W / 2 / k; vx1 = cam.x + W / 2 / k; vy0 = cam.y - H / 2 / k; vy1 = cam.y + H / 2 / k; }

    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = COL.grass; ctx.fillRect(0, 0, W, H);
    ctx.setTransform(k, 0, 0, k, W / 2, py); if (cam.a) ctx.rotate(cam.a); ctx.translate(-cam.x, -cam.y);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const vb = [vx0, vx1, vy0, vy1];
    if (Q.lvl < 1) scenery.drawGround(ctx, vb);

    if (world.arena) drawArena();
    // Flächen
    ctx.fillStyle = COL.school; ctx.strokeStyle = COL.schoolEdge; ctx.lineWidth = .5; ctx.setLineDash([2, 1.5]);
    for (const p of areaPaths) { ctx.fill(p); ctx.stroke(p); }
    ctx.setLineDash([]);
    ctx.fillStyle = COL.pitch; ctx.strokeStyle = COL.pitchLine; ctx.lineWidth = .35;
    for (const p of pitchPaths) { ctx.fill(p); ctx.stroke(p); }

    // Straßen: erst Einfassung, dann Belag
    const vt = roadTiles.filter(t => t.x + RC > vx0 - 15 && t.x < vx1 + 15 && t.y + RC > vy0 - 15 && t.y < vy1 + 15);
    const strokeAll = (g, style, w) => { ctx.strokeStyle = style; ctx.lineWidth = w; for (const t of vt) { const p = t.paths.get(g.key); if (p) ctx.stroke(p); } };
    for (const g of roadGroups) if (!g.decor) strokeAll(g, '#a6cf8c', g.width + 12);            // Grünstreifen (bis 6 m: halbes Tempo)
    for (const g of roadGroups) if (!g.decor) strokeAll(g, '#cfcac0', g.width + 5);             // Gehweg (bis 2,5 m: 75 % Tempo)
    for (const g of roadGroups) if (!g.decor) strokeAll(g, COL.casing, g.width + 0.7);          // Bordstein
    for (const g of roadGroups) strokeAll(g, g.decor ? '#c2b6a2' : (ROAD_STYLE[g.kind] || ROAD_STYLE.default), g.width);
    if (!view && Q.lvl < 2) { ctx.lineCap = 'butt'; ctx.setLineDash([3, 4]);                       // Mittellinie
      for (const g of roadGroups) if (!g.decor && g.width >= 6) strokeAll(g, 'rgba(255,255,255,.35)', .22);
      ctx.setLineDash([]); ctx.lineCap = 'round'; }
    // Haupt-Rundkurs: durchgezogene Linie (Nebenstraßen/Sackgassen haben keine) + kleine Richtungs-Winkel
    const lw = view ? Math.max(1.2, 3 / cam.ppm) : 1.1;
    ctx.strokeStyle = 'rgba(40,30,0,.55)'; ctx.lineWidth = lw + .5; ctx.stroke(routePath);
    ctx.strokeStyle = 'rgba(255,213,79,.95)'; ctx.lineWidth = lw; ctx.stroke(routePath);
    if (!view) {
      ctx.strokeStyle = 'rgba(60,40,0,.9)'; ctx.lineWidth = .35;
      for (const c of chevrons) {
        if (c.x < vx0 - 3 || c.x > vx1 + 3 || c.y < vy0 - 3 || c.y > vy1 + 3) continue;
        ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.a); ctx.beginPath(); ctx.moveTo(-.5, -.6); ctx.lineTo(.3, 0); ctx.lineTo(-.5, .6); ctx.stroke(); ctx.restore();
      }
    }
    for (const a of course.arrows) if (a.x > vx0 - 10 && a.x < vx1 + 10 && a.y > vy0 - 10 && a.y < vy1 + 10) arrow(a);

    // Checkpoints
    for (const g of course.gates) {
      if (g.x < vx0 - 20 || g.x > vx1 + 20 || g.y < vy0 - 20 || g.y > vy1 + 20) continue;
      const isNext = g.i === car.next;
      if (g.i === 0) {
        ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(Math.atan2(g.ty, g.tx));
        const n = Math.round(g.hw * 2 / 1), cs = g.hw * 2 / n;
        for (let r = 0; r < n; r++) for (let c = 0; c < 2; c++) { ctx.fillStyle = (r + c) % 2 ? '#111' : '#fff'; ctx.fillRect(-1 + c, -g.hw + r * cs, 1, cs); }
        ctx.restore();
      } else {
        ctx.strokeStyle = isNext ? 'rgba(80,255,140,.95)' : 'rgba(255,255,255,.55)'; ctx.lineWidth = isNext ? .55 : .3; ctx.setLineDash([1.2, 1]);
        ctx.beginPath(); ctx.moveTo(g.a[0], g.a[1]); ctx.lineTo(g.b[0], g.b[1]); ctx.stroke(); ctx.setLineDash([]);
        ctx.font = 'bold 2.2px system-ui, Arial'; ctx.textAlign = 'center'; ctx.fillStyle = isNext ? '#5dff9a' : 'rgba(255,255,255,.85)';
        ctx.lineWidth = .4; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.save(); ctx.translate(g.b[0], g.b[1] - 0.8); ctx.rotate(-cam.a); ctx.strokeText(String(g.i), 0, 0); ctx.fillText(String(g.i), 0, 0); ctx.restore();
      }
    }

    // Reifenspuren
    ctx.lineWidth = .3; ctx.lineCap = 'butt';
    { const B = [new Path2D(), new Path2D(), new Path2D()];                 // gebündelt nach Helligkeit: 3 Striche statt Hunderten
      for (let i = skids.length - 1; i >= 0; i--) { const s = skids[i]; s[4] -= 0.0025; if (s[4] <= 0) { skids.splice(i, 1); continue; } const b = B[Math.min(2, Math.floor(s[4] * 6))]; b.moveTo(s[0], s[1]); b.lineTo(s[2], s[3]); }
      B.forEach((b, i) => { ctx.strokeStyle = `rgba(20,20,20,${(i + 0.5) / 6})`; ctx.stroke(b); }); }
    ctx.lineCap = 'round';
    if (car.slip > 3.2 && car.onRoad) {
      const fx = Math.cos(car.heading), fy = Math.sin(car.heading);
      for (const side of [-.8, .8]) { const x = car.x - fx * 1.4 - fy * side, y = car.y - fy * 1.4 + fx * side; const prev = car._skid && car._skid[side > 0 ? 1 : 0]; if (prev) skids.push([prev[0], prev[1], x, y, .5]); (car._skid ||= [])[side > 0 ? 1 : 0] = [x, y]; }
      if (skids.length > 240) skids.splice(0, 60);
    } else car._skid = null;

    // Gebäude (mit Schatten)
    ctx.save(); ctx.translate(.9, .9); ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fill(schoolPath); ctx.fill(school2Path); ctx.restore();
    scenery.drawRoofs(ctx, vb);
    ctx.fillStyle = '#f5cfa6'; ctx.strokeStyle = '#b07a45'; ctx.lineWidth = .35; ctx.fill(school2Path); ctx.stroke(school2Path);
    ctx.fillStyle = COL.schoolB; ctx.strokeStyle = COL.schoolBEdge; ctx.lineWidth = .45; ctx.fill(schoolPath); ctx.stroke(schoolPath);
    if (world.mainSchool && world.mainSchoolCenter) {      // Schullogo groß auf dem Schulgelände
      const c = world.mainSchoolCenter;
      if (c[0] > vx0 - 60 && c[0] < vx1 + 60 && c[1] > vy0 - 60 && c[1] < vy1 + 60) {
        if (ready(imgLogo)) {
          const w = 64, h = w * imgLogo.naturalHeight / imgLogo.naturalWidth;
          ctx.fillStyle = 'rgba(255,255,255,.86)'; ctx.beginPath(); ctx.roundRect(c[0] - w / 2 - 3, c[1] - h / 2 - 3, w + 6, h + 6, 4); ctx.fill();
          ctx.drawImage(imgLogo, c[0] - w / 2, c[1] - h / 2, w, h);
          ctx.save(); ctx.translate(c[0], c[1] + h / 2 + 6); ctx.rotate(-(cam.a || 0)); ctx.font = 'bold 6px system-ui, Arial'; ctx.textAlign = 'center'; ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.fillStyle = '#17324d'; ctx.strokeText('PETER-USTINOV-GESAMTSCHULE', 0, 0); ctx.fillText('PETER-USTINOV-GESAMTSCHULE', 0, 0); ctx.restore();
        } else {
          ctx.font = 'bold 3px system-ui, Arial'; ctx.textAlign = 'center'; ctx.lineWidth = .6; ctx.strokeStyle = 'rgba(80,30,0,.9)'; ctx.fillStyle = '#fff';
          const t = world.mainSchool.name || 'Schule'; ctx.strokeText(t, c[0], c[1]); ctx.fillText(t, c[0], c[1]);
        }
      }
    }

    if (Q.lvl < 2) scenery.drawTrees(ctx, vb);

    // Hindernisse am Straßenende: Reihe aus PUG-Farbkreisen (Kollisionsfläche = Platte, 4 m tief)
    for (const b of course.barriers) {
      if (b.x < vx0 - 10 || b.x > vx1 + 10 || b.y < vy0 - 10 || b.y > vy1 + 10) continue;
      const open = session.openSet?.has(b.i), mineOpen = open && !session.me.open?.has(b.i);
      ctx.save(); if (open) ctx.globalAlpha = mineOpen ? 0.75 : 0.28 + 0.12 * Math.sin(performance.now() / 90);
      ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.ty, b.tx) + Math.PI / 2);
      const L = b.halfLen * 2, T = 2.0;
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.strokeStyle = 'rgba(60,70,90,.8)'; ctx.lineWidth = .18; ctx.beginPath(); ctx.roundRect(-b.halfLen, -T, L, T * 2, 1.2); ctx.fill(); ctx.stroke();
      if (ready(imgRing)) { const n = Math.max(1, Math.round(L / (T * 2))), d = Math.min(L / n, T * 2.3); for (let i = 0; i < n; i++) ctx.drawImage(imgRing, -b.halfLen + (i + .5) * (L / n) - d / 2, -d / 2, d, d); }
      else { const n = Math.max(3, Math.round(L / 0.9)), sl = L / n; for (let i = 0; i < n; i++) { ctx.fillStyle = i % 2 ? '#fff' : '#d32f2f'; ctx.fillRect(-b.halfLen + i * sl, -0.6, sl + .02, 1.2); } }
      ctx.restore();
    }

    // Zuschauer auf dem Schulgelände (jubeln)
    { const tt = performance.now() / 1000, FC = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#8e24aa', '#fb8c00', '#00acc1', '#f06292'];
      for (const f of course.spectators || []) {
        if (f.x < vx0 - 5 || f.x > vx1 + 5 || f.y < vy0 - 5 || f.y > vy1 + 5) continue;
        const j = 1 + Math.abs(Math.sin(tt * (5 + f.i % 3) + f.i)) * 0.18, a = Math.sin(tt * 8 + f.i) * 0.5;
        ctx.strokeStyle = '#f2c9a0'; ctx.lineWidth = .22; ctx.beginPath(); ctx.moveTo(f.x - .7 * j, f.y - .5 + a * .3); ctx.lineTo(f.x, f.y); ctx.lineTo(f.x + .7 * j, f.y - .5 - a * .3); ctx.stroke();
        ctx.fillStyle = FC[f.i % FC.length]; ctx.beginPath(); ctx.arc(f.x, f.y, .55 * j, 0, 7); ctx.fill();
        ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(f.x, f.y, .28 * j, 0, 7); ctx.fill();
      }
    }
    // Schikanen: rot-weiß gestreifte Baustellen-Absperrungen
    for (const c of course.chicanes || []) for (const pt of c.parts) {
      if (pt.x < vx0 - 15 || pt.x > vx1 + 15 || pt.y < vy0 - 15 || pt.y > vy1 + 15) continue;
      ctx.save(); ctx.translate(pt.x, pt.y); ctx.rotate(Math.atan2(pt.ty, pt.tx));
      ctx.fillStyle = '#fff'; ctx.fillRect(-0.8, -pt.w / 2, 1.6, pt.w);
      ctx.fillStyle = '#d32f2f'; for (let y = -pt.w / 2; y < pt.w / 2; y += 1.2) ctx.fillRect(-0.8, y, 1.6, Math.min(0.6, pt.w / 2 - y));
      ctx.strokeStyle = '#222'; ctx.lineWidth = .35; ctx.strokeRect(-0.8, -pt.w / 2, 1.6, pt.w);
      ctx.fillStyle = Math.floor(performance.now() / 350) % 2 ? '#ffb300' : '#7a5600';   // blinkende Warnleuchten
      for (let y = -pt.w / 2 + .5; y <= pt.w / 2 - .4; y += Math.max(1.4, (pt.w - 1) / 3)) { ctx.beginPath(); ctx.arc(0, y, .45, 0, 7); ctx.fill(); }
      ctx.restore();
    }
    // PUG-Logos auf der Strecke (Hindernisse, nach Berührung 3 s durchfahrbar)
    for (const pg of course.pugs || []) {
      if (pg.x < vx0 - 5 || pg.x > vx1 + 5 || pg.y < vy0 - 5 || pg.y > vy1 + 5) continue;
      ctx.globalAlpha = session.me?.pugT?.[pg.i] > 0 ? 0.3 : 1;     // nach Berührung 3 s durchfahrbar: blass
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.arc(pg.x + .35, pg.y + .35, pg.r + .2, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(pg.x, pg.y, pg.r + .2, 0, 7); ctx.fill();
      ctx.strokeStyle = '#d32f2f'; ctx.lineWidth = .45; ctx.setLineDash([.9, .6]); ctx.beginPath(); ctx.arc(pg.x, pg.y, pg.r + .55, 0, 7); ctx.stroke(); ctx.setLineDash([]);   // rot-weißer Warnrand
      if (ready(imgRing)) ctx.drawImage(imgRing, pg.x - pg.r, pg.y - pg.r, pg.r * 2, pg.r * 2);
      else { const C = ['#e94e1b', '#2a9fd6', '#f4b400', '#8bb83a', '#b4318e', '#0097a7']; for (let i = 0; i < 6; i++) { ctx.strokeStyle = C[i]; ctx.lineWidth = .5; ctx.beginPath(); ctx.arc(pg.x, pg.y, pg.r * .7, i * 1.047, (i + 1) * 1.047); ctx.stroke(); } }
    }
    ctx.globalAlpha = 1;
    // Kurvenschilder: Vorwarnschild 45 m vor jeder Kurve (bleibt aufrecht lesbar)
    if (!view) for (const c of course.curves || []) {
      const a = c.adv, x = a.x - a.ty * (a.hw + 2.5), y = a.y + a.tx * (a.hw + 2.5);
      if (x < vx0 - 8 || x > vx1 + 8 || y < vy0 - 8 || y > vy1 + 8) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate(-(cam.a || 0)); const S = 2.6;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#d32f2f'; ctx.lineWidth = .45; ctx.beginPath(); ctx.roundRect(-S, -S, 2 * S, 2 * S, .6); ctx.fill(); ctx.stroke();
      if (!c.right) ctx.scale(-1, 1);
      ctx.strokeStyle = '#111'; ctx.lineWidth = .55; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-.8, 1.6); ctx.lineTo(-.8, -.2); ctx.quadraticCurveTo(-.8, -1, 0, -1); ctx.lineTo(.4, -1); ctx.stroke();
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.moveTo(.3, -1.9); ctx.lineTo(1.5, -1); ctx.lineTo(.3, -.1); ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    // Orte: Zebrastreifen, Schulkinder, Markierungen (Bäcker, Schule, Kirche …)
    { const clk = session.race?.time || 0, KC = ['#e53935', '#1e88e5', '#fdd835', '#43a047'];
      for (const sp of course.places?.spots || []) {
        if (sp.x < vx0 - 30 || sp.x > vx1 + 30 || sp.y < vy0 - 30 || sp.y > vy1 + 30) continue;
        if (sp.zebra) { ctx.save(); ctx.translate(sp.x, sp.y); ctx.rotate(Math.atan2(sp.ty, sp.tx)); ctx.fillStyle = 'rgba(255,255,255,.92)'; for (let i = -3; i <= 3; i++) ctx.fillRect(i * 1.3 - .45, -sp.hw, .9, sp.hw * 2); ctx.restore(); }
        if (clk > 8) for (const k of kidsAt(sp, clk)) {
          const bob = k.walking ? Math.sin(clk * 9 + k.i) * .12 : 0;
          ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.arc(k.x + .2, k.y + .2, .8, 0, 7); ctx.fill();
          ctx.save(); ctx.translate(k.x, k.y + bob); ctx.scale(1.45, 1.45); ctx.translate(-k.x, -(k.y + bob));   // größer
          ctx.strokeStyle = 'rgba(255,23,68,.9)'; ctx.lineWidth = .35; ctx.beginPath(); ctx.arc(k.x, k.y + bob, 1.45, 0, 7); ctx.stroke();   // signalroter Ring
          if (k.senior) {   // ältere Menschen: grauer Mantel, weiße Haare, Gehstock
            ctx.fillStyle = k.i % 2 ? '#7d6e63' : '#8d99ae'; ctx.beginPath(); ctx.arc(k.x, k.y + bob, .95, 0, 7); ctx.fill();
            ctx.fillStyle = '#f5f5f5'; ctx.beginPath(); ctx.arc(k.x, k.y + bob, .5, 0, 7); ctx.fill();
            ctx.strokeStyle = '#5d4037'; ctx.lineWidth = .22; ctx.beginPath(); ctx.moveTo(k.x + .9, k.y + bob - .3); ctx.lineTo(k.x + 1.5, k.y + bob + .8); ctx.stroke();
          } else {
            ctx.fillStyle = KC[k.i % 4]; ctx.beginPath(); ctx.arc(k.x, k.y + bob, .8, 0, 7); ctx.fill();
            ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.arc(k.x, k.y + bob, .42, 0, 7); ctx.fill();
          }
          ctx.restore();
          if (!k.walking) { ctx.save(); ctx.translate(k.x, k.y - 1.6); ctx.rotate(-cam.a); ctx.font = '2.2px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#000'; ctx.fillText('⚠️', 0, 0); ctx.restore(); }
        }
      }
      for (const m of course.places?.marks || []) {
        if (m.x < vx0 - 15 || m.x > vx1 + 15 || m.y < vy0 - 15 || m.y > vy1 + 15 || m.typ === 'zebrastreifen') continue;
        ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(-cam.a); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = '4px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; ctx.fillText(PLACE_ICON[m.typ] || '📍', 0, 0);
        if (cam.ppm > 4) { const t = m.name.length > 26 ? m.name.slice(0, 25) + '…' : m.name; ctx.font = 'bold 1.9px system-ui, Arial'; ctx.lineWidth = .4; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.fillStyle = '#fff'; ctx.strokeText(t, 0, 3.2); ctx.fillText(t, 0, 3.2); }
        ctx.restore();
      }
      ctx.textBaseline = 'alphabetic'; }

    // Straßennamen
    const px = cam.ppm;
    for (const l of world.labels) {
      if (!l.imp && !routeNames.has(l.text)) continue;                   // nur wichtige Straßen und die der Strecke
      if (l.size * px < (view ? 3.5 : 7)) continue;
      if (l.x < vx0 - 40 || l.x > vx1 + 40 || l.y < vy0 - 40 || l.y > vy1 + 40) continue;
      if (course.places?.spots.some(sp => Math.hypot(sp.x - l.x, sp.y - l.y) < 12)) continue;      // Namen nicht über Zebrastreifen/Kindern
      ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.ang + (Math.cos(l.ang + cam.a) < 0 ? Math.PI : 0));
      ctx.font = `bold ${l.size * 0.8}px system-ui, Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.globalAlpha = .7; ctx.lineWidth = l.size * .16; ctx.strokeStyle = 'rgba(40,42,46,.85)'; ctx.strokeText(l.text, 0, 0);
      ctx.fillStyle = '#fff'; ctx.fillText(l.text, 0, 0); ctx.globalAlpha = 1; ctx.restore();
    }
    ctx.textBaseline = 'alphabetic';

    // Autos
    if (session.boxes) {   // Item-Blasen, Raketen
      const tt = performance.now() / 1000; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const b of session.boxes) {
        if (b.type === 'catchup' && !session.cu) continue;                          // Katapult sehen nur die Letzten
        const ghost = session.taken.has(b.id) && session.soon?.has(b.id);         // 1 s vor dem Wiedererscheinen blass sichtbar
        if ((session.taken.has(b.id) && !ghost) || b.x < vx0 - 5 || b.x > vx1 + 5 || b.y < vy0 - 5 || b.y > vy1 + 5) continue;
        const ga = ghost ? .35 : 1;
        const y = b.y + Math.sin(tt * 3 + b.id) * 0.35;
        const pr = 3.2 + Math.sin(tt * 5 + b.id) * .35, col = ITEMS[b.type]?.color || '#ffc400';   // Farbe je Item-Art
        ctx.globalAlpha = .4 * ga; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(b.x, y, pr + 1.1, 0, 7); ctx.fill(); ctx.globalAlpha = ga;
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(b.x, y, pr, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(b.x, y, pr - .6, 0, 7); ctx.fill();
        ctx.font = '4.2px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; ctx.fillStyle = '#000'; ctx.save(); ctx.translate(b.x, y); ctx.rotate(-cam.a); ctx.fillText(b.icon || ITEMS[b.type].icon, 0, .2); ctx.restore();
        ctx.globalAlpha = 1;
      }
      ctx.font = '4px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';   // Bananen auf der Straße
      for (const bn of session.bananas || []) { ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(bn[0] + .3, bn[1] + .4, 1.6, 1.1, 0, 0, 7); ctx.fill(); ctx.save(); ctx.translate(bn[0], bn[1]); ctx.rotate(-cam.a); ctx.fillText('🍌', 0, .2); ctx.restore(); }
      ctx.font = '2.8px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
      for (const r of [...session.rockets, ...(session.srk || [])]) { ctx.save(); ctx.translate(r[0], r[1]); ctx.rotate(r[2]); ctx.fillStyle = 'rgba(255,140,0,.85)'; ctx.beginPath(); ctx.moveTo(-1.2, -.5); ctx.lineTo(-3 - Math.random(), 0); ctx.lineTo(-1.2, .5); ctx.fill(); ctx.fillStyle = '#e0e0e0'; ctx.beginPath(); ctx.roundRect(-1.4, -.6, 2.8, 1.2, .5); ctx.fill(); ctx.fillStyle = '#e53935'; ctx.beginPath(); ctx.arc(1.4, 0, .6, 0, 7); ctx.fill(); ctx.restore(); }
      ctx.textBaseline = 'alphabetic';
    }
    for (const c of session.race.cars.values()) {          // Stern: bunt wechselnder Ring
      if (!((c.flags & 16) || (c === session.me && c.starT > 0))) continue;
      const hue = (performance.now() / 4) % 360; ctx.strokeStyle = `hsl(${hue},95%,55%)`; ctx.lineWidth = .7;
      ctx.beginPath(); ctx.arc(c.x, c.y, 3.1, 0, Math.PI * 2); ctx.stroke();
    }
    for (const c of session.race.cars.values()) {          // Rammbock aktiv: goldener, pulsierender Schild
      if (!((c.flags & 8) || (c === session.me && c.ramT > 0))) continue;
      const pr = 2.6 + 0.3 * Math.sin(performance.now() / 80);
      ctx.fillStyle = 'rgba(255,193,7,.22)'; ctx.strokeStyle = 'rgba(255,160,0,.95)'; ctx.lineWidth = .4;
      ctx.beginPath(); ctx.arc(c.x, c.y, pr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (session.bumpT > 0) {          // Lehrer-Effekt Rempeln: Ring um jedes Fahrzeug
      ctx.strokeStyle = 'rgba(255,90,60,.85)'; ctx.lineWidth = .35;
      for (const c of session.race.cars.values()) { ctx.beginPath(); ctx.arc(c.x, c.y, 2.1, 0, Math.PI * 2); ctx.stroke(); }
    }
    if (view) {
      const sc = Math.max(1, 22 / (CAR.length * cam.ppm));       // Fahrzeuge vergrößert, damit man sie auf der Tafel erkennt
      for (const c of session.race.cars.values()) drawCar(c, c.color || '#1e88e5', c.name ?? String(c.id), false, sc, view.labelPx || 15);
    } else {
      for (const c of session.race.cars.values()) if (c !== car && !(c.flags & 128) && !c.benched && c.x > vx0 - 6 && c.x < vx1 + 6 && c.y > vy0 - 6 && c.y < vy1 + 6) drawCar(c, c.color || '#1e88e5', c.name ?? String(c.id), false);
      const own = car === session.me;             // Staffel: Kamera auf dem Team-Auto – dann ohne „DU“-Markierung
      if (own) drawMine(car);
      drawCar(car, car.color || '#e53935', car.name ?? '', own);
      if (own) drawMineTag(car);
    }

    if (session.balls) for (const b of session.balls) { const q = session.ballPos(b); drawBall(q.x, q.y); }
    if (debug) drawDebug();
    return cam;
  }

  function drawDebug() {
    ctx.lineWidth = .3; ctx.strokeStyle = 'rgba(255,0,255,.8)';
    for (const e of course.graph.edges) { const a = course.graph.nodes.get(e.a), b = course.graph.nodes.get(e.b); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    ctx.fillStyle = '#f0f'; for (const n of course.graph.nodes.values()) ctx.fillRect(n.x - .5, n.y - .5, 1, 1);
    ctx.strokeStyle = 'rgba(0,200,255,.9)'; for (const o of world.obstacles) { if (o.kind === 'building' || o.kind === 'school') continue; ctx.beginPath(); o.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.stroke(); }
  }

  // Bildschirm (CSS-Pixel) -> Welt (Meter), für Maus-/Finger-Steuerung
  function screenToWorld(sx, sy) {
    if (!last.k) return null;
    const dx = (sx * last.dpr - last.W / 2) / last.k, dy = (sy * last.dpr - last.py) / last.k, c = Math.cos(-(cam.a || 0)), s = Math.sin(-(cam.a || 0));
    return { x: cam.x + dx * c - dy * s, y: cam.y + dx * s + dy * c };
  }
  function worldToScreen(x, y) {
    if (!last.k) return null;
    const dx = x - cam.x, dy = y - cam.y, c = Math.cos(cam.a || 0), s = Math.sin(cam.a || 0);
    return { x: (last.W / 2 + (dx * c - dy * s) * last.k) / last.dpr, y: (last.py + (dx * s + dy * c) * last.k) / last.dpr };
  }
  const reset = () => { cam.init = false; cam.rot = undefined; skids.length = 0; };
  return { render, reset, toggleDebug: () => (debug = !debug), cam, screenToWorld, worldToScreen, angle: () => cam.a || 0 };
}

function centroid(pts) { let x = 0, y = 0; for (const p of pts) { x += p[0]; y += p[1]; } return [x / pts.length, y / pts.length]; }
