// Umgebung (nur Aussehen): Rasen-Textur, Dächer nach Gebäudeart, Bäume/Büsche in Gärten.
// Alles wird einmal vorberechnet und in 120-m-Kacheln als Path2D abgelegt; pro Bild werden nur sichtbare Kacheln gefüllt.
import { Grid, distPointSeg, pointInPoly } from '../shared/geometry.mjs';

const CH = 120;                                     // Kachelgröße in m
const hash = (x, y, s = 0) => { let h = Math.imul((x | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((y | 0) + s * 7919, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x27d4eb2f); h ^= h >>> 13; return (h >>> 0) / 4294967296; };

const ROOF_TILE = ['#b5533c', '#a24a37', '#8e4433', '#c0664a', '#5a5e66', '#4a4e55', '#7a4f3e'];   // Ziegel rot/braun, Schiefer anthrazit
const FLAT = { garage: '#a7abaf', garages: '#a7abaf', carport: '#b5b8bb', shed: '#9c8f7c', roof: '#b5b8bb', service: '#9ea2a6', allotment_house: '#9c8f7c' };
const FLAT_BIG = new Set(['apartments', 'commercial', 'retail', 'office', 'civic', 'industrial', 'sports_hall', 'sports_centre', 'public', 'toilets']);
const TREE = ['#4f8a3c', '#5b9a45', '#467d36', '#64a04c'];

// Polygon an einer Halbebene abschneiden (n·(p-c) >= 0), für die Schattenseite des Satteldachs
function clipHalf(pts, cx, cy, nx, ny) {
  const out = [], inside = p => (p[0] - cx) * nx + (p[1] - cy) * ny >= 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], ia = inside(a), ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) { const da = (a[0] - cx) * nx + (a[1] - cy) * ny, db = (b[0] - cx) * nx + (b[1] - cy) * ny, t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
const addPoly = (path, pts) => { pts.forEach((q, i) => i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])); path.closePath(); };

export function buildScenery(world) {
  const chunks = new Map(), trees = [];
  const chunk = (x, y) => { const k = Math.floor(x / CH) + ':' + Math.floor(y / CH); let c = chunks.get(k); if (!c) chunks.set(k, c = { x: Math.floor(x / CH) * CH, y: Math.floor(y / CH) * CH, fills: new Map(), ridges: new Path2D(), shadow: new Path2D(), dark: new Path2D(), gravel: new Path2D(), treeShadow: new Path2D(), crowns: TREE.map(() => new Path2D()), lights: new Path2D(), bush: new Path2D(), empty: true }); return c; };
  const fill = (c, col) => { let p = c.fills.get(col); if (!p) c.fills.set(col, p = new Path2D()); return p; };

  // Straßen-Raster (für Dachrichtung und Baumabstand)
  const g = new Grid(20), segs = [];
  for (const r of [...world.roads, ...world.decorRoads]) {
    const hw = r.hw ? r.hw + 1.8 : 0.7;               // Fahrbahn + Gehweg bzw. schmaler Fußweg
    for (let i = 0; i < r.pts.length - 1; i++) { const a = r.pts[i], b = r.pts[i + 1], id = segs.length; segs.push([a[0], a[1], b[0], b[1], hw, !r.hw]); g.insert(id, Math.min(a[0], b[0]) - hw, Math.min(a[1], b[1]) - hw, Math.max(a[0], b[0]) + hw, Math.max(a[1], b[1]) + hw); }
  }
  // --- Dächer
  for (const b of world.buildings) {
    if (b.main || b.school || b.pts.length < 3) continue;          // Schulgebäude zeichnet der Renderer wie bisher (Farbe = Orientierung)
    const pts = b.pts, n = pts.length;
    let cx = 0, cy = 0; for (const p of pts) { cx += p[0]; cy += p[1]; } cx /= n; cy /= n;
    const c = chunk(cx, cy); c.empty = false;
    c.shadow.moveTo(pts[0][0] + .9, pts[0][1] + .9); for (let i = 1; i < n; i++) c.shadow.lineTo(pts[i][0] + .9, pts[i][1] + .9); c.shadow.closePath();
    const typ = b.tags?.building || 'yes', h = hash(Math.round(cx * 3), Math.round(cy * 3));
    let area = 0; for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; } area = Math.abs(area) / 2;
    const big = area > 320 && typ !== 'church';                     // große Gebäude: Flachdach
    if (FLAT[typ] || FLAT_BIG.has(typ) || big) {
      const col = FLAT[typ] || (h < 0.5 ? '#c4c1ba' : '#b9b6ae');
      addPoly(fill(c, col), pts);
      if (FLAT_BIG.has(typ) || big) {                                      // Flachdach mit Kiesrand: kleiner Innenrand
        const inner = pts.map(p => [cx + (p[0] - cx) * 0.86, cy + (p[1] - cy) * 0.86]); addPoly(c.gravel, inner);
      }
      continue;
    }
    // Satteldach: First entlang der längsten Seite, eine Dachhälfte dunkler
    let ux = 1, uy = 0, best = 0;
    for (let i = 0; i < n; i++) { const a = pts[i], q = pts[(i + 1) % n], l = Math.hypot(q[0] - a[0], q[1] - a[1]); if (l > best) { best = l; ux = (q[0] - a[0]) / l; uy = (q[1] - a[1]) / l; } }
    if (typ !== 'church') {                                         // Wohnhäuser: First meist parallel zur nächsten Straße
      let bd = 30, sx = 0, sy = 0; const out = {};
      g.query(cx - 30, cy - 30, cx + 30, cy + 30, id => { const sg = segs[id]; const d = distPointSeg(cx, cy, sg[0], sg[1], sg[2], sg[3], out); if (d < bd) { bd = d; sx = sg[2] - sg[0]; sy = sg[3] - sg[1]; } });
      const l = Math.hypot(sx, sy); if (l > 0) { ux = sx / l; uy = sy / l; }
    }
    let nx = -uy, ny = ux; if (nx * 0.6 + ny * 0.8 < 0) { nx = -nx; ny = -ny; }     // Schattenseite nach Südosten
    const col = typ === 'church' ? '#4f5660' : ROOF_TILE[Math.floor(h * ROOF_TILE.length)];
    addPoly(fill(c, col), pts);
    const dark = clipHalf(pts, cx, cy, nx, ny); if (dark.length > 2) addPoly(c.dark, dark);
    // First = Teil der Mittellinie innerhalb des Umrisses
    const ts = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i], q = pts[(i + 1) % n], ex = q[0] - a[0], ey = q[1] - a[1], den = ux * ey - uy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((a[0] - cx) * ey - (a[1] - cy) * ex) / den, s = ((a[0] - cx) * uy - (a[1] - cy) * ux) / den;
      if (s >= 0 && s <= 1) ts.push(t);
    }
    ts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < ts.length; i += 2) if (ts[i] <= 0 && ts[i + 1] >= 0) { c.ridges.moveTo(cx + ux * ts[i], cy + uy * ts[i]); c.ridges.lineTo(cx + ux * ts[i + 1], cy + uy * ts[i + 1]); }
  }

  // --- Bäume und Büsche in Gärten (nicht auf Straßen, Wegen, Gebäuden, Sportplätzen; nicht im Stadion/Übungsplatz)
  if (!world.arena && world.bounds && Number.isFinite(world.bounds.minx)) {
    const blocked = [...world.pitches, ...world.schools.filter(s => s === world.mainSchool)].map(p => p.pts);
    const B = world.bounds, step = 7;
    for (let gx = Math.floor(B.minx / step); gx * step < B.maxx; gx++) for (let gy = Math.floor(B.miny / step); gy * step < B.maxy; gy++) {
      const h = hash(gx, gy, 1); if (h > 0.4) continue;
      const bush = h < 0.1, r = bush ? 1.0 + hash(gx, gy, 2) * 0.8 : 1.8 + hash(gx, gy, 3) * 2.0;
      const x = gx * step + hash(gx, gy, 4) * step, y = gy * step + hash(gx, gy, 5) * step;
      let ok = true;
      g.query(x - r - 3, y - r - 3, x + r + 3, y + r + 3, id => { if (!ok) return; const s = segs[id]; if (distPointSeg(x, y, s[0], s[1], s[2], s[3], null) < s[4] + r * 0.85) ok = false; });
      if (!ok) continue;
      world.queryObstacles(x - r - 1, y - r - 1, x + r + 1, y + r + 1, o => { if (!ok || !o.pts) return; if (pointInPoly(x, y, o.pts)) { ok = false; return; } for (let i = 0; i < o.pts.length; i++) { const a = o.pts[i], b = o.pts[(i + 1) % o.pts.length]; if (distPointSeg(x, y, a[0], a[1], b[0], b[1], null) < r * 0.6 + 0.4) { ok = false; return; } } });
      if (!ok || blocked.some(p => pointInPoly(x, y, p))) continue;
      trees.push({ x, y, r, bush, s: hash(gx, gy, 6) });
      const c = chunk(x, y); c.empty = false;
      if (bush) { c.bush.moveTo(x + r, y); c.bush.arc(x, y, r, 0, Math.PI * 2); continue; }
      c.treeShadow.moveTo(x + r + 1.2, y + 1.4); c.treeShadow.arc(x + 1.2, y + 1.4, r, 0, Math.PI * 2);
      const crown = c.crowns[Math.floor(hash(gx, gy, 6) * TREE.length)];
      for (let k = 0; k < 5; k++) {                                 // Krone aus mehreren Kreisen = natürlicher Umriss
        const a = k * 1.2566 + h * 6, d = k === 0 ? 0 : r * 0.42, rr = k === 0 ? r * 0.75 : r * 0.55, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
        crown.moveTo(px + rr, py); crown.arc(px, py, rr, 0, Math.PI * 2);
      }
      c.lights.moveTo(x - r * 0.3 + r * 0.38, y - r * 0.3); c.lights.arc(x - r * 0.3, y - r * 0.3, r * 0.38, 0, Math.PI * 2);
    }
  }
  // --- Straßenbäume vor der Schule (Foto der AG: geschnittene Platanen auf der Schulseite der Falkenstraße)
  if (!world.arena && world.mainSchoolCenter) {
    const C = world.mainSchoolCenter, SP = 12, RANGE = 95;
    for (const r of world.roads) {
      if (r.name !== 'Falkenstraße' || !r.hw) continue;
      let carry = 0;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const a = r.pts[i], b = r.pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 0.1) continue;
        const ux = dx / L, uy = dy / L;
        for (let d = carry; d < L; d += SP) {
          const px = a[0] + ux * d, py = a[1] + uy * d; if (Math.hypot(px - C[0], py - C[1]) > RANGE) continue;
          let nx = -uy, ny = ux; if ((C[0] - px) * nx + (C[1] - py) * ny < 0) { nx = -nx; ny = -ny; }      // Seite zur Schule
          const off = r.hw + 3.2, x = px + nx * off, y = py + ny * off, rr = 2.7, k = Math.round(x * 3 + y * 7);
          let ok = true;
          g.query(x - 3, y - 3, x + 3, y + 3, id => { const s2 = segs[id]; if (!s2[5] && distPointSeg(x, y, s2[0], s2[1], s2[2], s2[3], null) < s2[4] - 1.2) ok = false; });
          world.queryObstacles(x - 1, y - 1, x + 1, y + 1, o => { if (o.pts && pointInPoly(x, y, o.pts)) ok = false; });
          if (!ok) continue;
          trees.push({ x, y, r: rr, bush: false, s: hash(k, 1, 6), avenue: true });
          const c = chunk(x, y); c.empty = false;
          c.treeShadow.moveTo(x + rr + 1.2, y + 1.4); c.treeShadow.arc(x + 1.2, y + 1.4, rr, 0, Math.PI * 2);
          const crown = c.crowns[0]; crown.moveTo(x + rr, y); crown.arc(x, y, rr, 0, Math.PI * 2);
          c.lights.moveTo(x - rr * 0.3 + rr * 0.38, y - rr * 0.3); c.lights.arc(x - rr * 0.3, y - rr * 0.3, rr * 0.38, 0, Math.PI * 2);
        }
        carry = ((carry - L) % SP + SP) % SP;
      }
    }
  }
  const list = [...chunks.values()].filter(c => !c.empty);

  // --- Rasen-Textur (40-m-Kachel, dezent)
  let pattern = null;
  function grass(ctx) {
    if (pattern) return pattern;
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
    g.fillStyle = '#8fbf7a'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 60; i++) { const x = hash(i, 7, 9) * 256, y = hash(i, 8, 9) * 256, r = 18 + hash(i, 9, 9) * 40; g.fillStyle = hash(i, 3, 9) < 0.5 ? 'rgba(120,170,95,.18)' : 'rgba(165,205,130,.16)'; for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { g.beginPath(); g.arc(x + ox, y + oy, r, 0, 7); g.fill(); } }
    for (let i = 0; i < 2600; i++) { const x = hash(i, 1, 8) * 256, y = hash(i, 2, 8) * 256, v = hash(i, 3, 8); g.fillStyle = v < 0.5 ? 'rgba(70,120,55,.22)' : 'rgba(190,225,160,.22)'; g.fillRect(x, y, 1.6, 1.6); }
    pattern = ctx.createPattern(cv, 'repeat'); pattern.setTransform?.(new DOMMatrix().scale(40 / 256));
    return pattern;
  }

  const visible = (v, pad = 10) => list.filter(c => c.x + CH > v[0] - pad && c.x < v[1] + pad && c.y + CH > v[2] - pad && c.y < v[3] + pad);
  return {
    trees,
    drawGround(ctx, v) { ctx.fillStyle = grass(ctx); ctx.fillRect(v[0], v[2], v[1] - v[0], v[3] - v[2]); },
    drawRoofs(ctx, v) {
      const vis = visible(v);
      ctx.fillStyle = 'rgba(0,0,0,.22)'; for (const c of vis) ctx.fill(c.shadow);
      ctx.strokeStyle = 'rgba(40,30,25,.55)'; ctx.lineWidth = 0.25;
      for (const c of vis) for (const [col, p] of c.fills) { ctx.fillStyle = col; ctx.fill(p); ctx.stroke(p); }
      ctx.fillStyle = 'rgba(0,0,0,.24)'; for (const c of vis) ctx.fill(c.dark);
      ctx.fillStyle = 'rgba(0,0,0,.07)'; for (const c of vis) ctx.fill(c.gravel);
      ctx.strokeStyle = 'rgba(255,240,220,.35)'; ctx.lineWidth = 0.3; for (const c of vis) ctx.stroke(c.ridges);
    },
    drawTrees(ctx, v) {
      const vis = visible(v);
      ctx.fillStyle = 'rgba(0,0,0,.2)'; for (const c of vis) ctx.fill(c.treeShadow);
      ctx.fillStyle = '#3f7230'; for (const c of vis) ctx.fill(c.bush);
      for (let i = 0; i < TREE.length; i++) { ctx.fillStyle = TREE[i]; for (const c of vis) ctx.fill(c.crowns[i]); }
      ctx.fillStyle = 'rgba(200,235,150,.28)'; for (const c of vis) ctx.fill(c.lights);
    }
  };
}
