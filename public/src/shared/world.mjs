// Baut aus map_data.json die Spielwelt: Straßen-Index, Hindernisse (Kollisions-Polygone), Straßennamen-Labels.
import { ROAD_WIDTH, DEFAULT_ROAD_WIDTH, NON_DRIVABLE } from './config.mjs';
import { Grid, bbox, distPointSeg, pointInPoly } from './geometry.mjs';
import { COURSE } from './config.mjs';

export function roadHalfWidth(kind) { return (ROAD_WIDTH[kind] ?? DEFAULT_ROAD_WIDTH) / 2; }

export function buildWorld(map) {
  const world = {
    map, synthetic: !!map.meta?.synthetic,
    roads: [], decorRoads: [], shortcuts: [], buildings: [], schools: [], pitches: [], labels: [],
    obstacles: [], bounds: null,
    onRoad, roadDist, addObstacle, queryObstacles, addShortcut, streetAt
  };

  const segGrid = new Grid(25), segs = [], segNames = [];
  const obstGrid = new Grid(25);
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  const grow = pts => { for (const p of pts) { if (p[0] < minx) minx = p[0]; if (p[0] > maxx) maxx = p[0]; if (p[1] < miny) miny = p[1]; if (p[1] > maxy) maxy = p[1]; } };

  for (const w of map.ways) {
    grow(w.pts);
    if (w.type === 'highway') {
      if (NON_DRIVABLE.has(w.kind)) { world.decorRoads.push(w); continue; }
      const road = { id: w.id, kind: w.kind, name: w.name, pts: w.pts, nodes: w.nodes || [], hw: roadHalfWidth(w.kind) };
      world.roads.push(road);
      for (let i = 0; i < w.pts.length - 1; i++) {
        const a = w.pts[i], b = w.pts[i + 1], id = segs.length, hw = road.hw;
        segs.push([a[0], a[1], b[0], b[1], hw]); segNames[id] = road.name || '';
        segGrid.insert(id, Math.min(a[0], b[0]) - hw, Math.min(a[1], b[1]) - hw, Math.max(a[0], b[0]) + hw, Math.max(a[1], b[1]) + hw);
      }
    } else if (w.type === 'building') {
      world.buildings.push(w); addObstacle({ pts: w.pts, kind: w.school ? 'school' : 'building' });
    } else if (w.type === 'school') world.schools.push(w);
    else if (w.type === 'pitch') world.pitches.push(w);
  }
  world.bounds = { minx, miny, maxx, maxy };

  // Hauptschule (Peter-Ustinov-Gesamtschule): Schulgelände-Fläche mit passendem Namen; dessen Gebäude = "main"
  const cen = pts => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
  const named = [...world.schools, ...world.buildings.filter(b => b.school)].find(w => COURSE.mainSchoolName.test(w.name || ''));
  world.mainSchool = named || null;
  for (const b of world.buildings) {
    b.main = !!b.school && (!named ? true : (named.type === 'school' ? pointInPoly(...cen(b.pts), named.pts) : b === named));
  }
  const mainB = world.buildings.filter(b => b.main);
  world.mainSchoolCenter = named ? cen(named.pts) : (mainB.length ? cen(mainB.flatMap(b => b.pts)) : null);

  function onRoad(x, y) {
    let hit = false;
    segGrid.query(x - 1, y - 1, x + 1, y + 1, id => {
      if (hit) return; const s = segs[id];
      if (distPointSeg(x, y, s[0], s[1], s[2], s[3], null) <= s[4]) hit = true;
    });
    return hit;
  }
  // Abstand zum nächsten Fahrbahnrand (≤ 0: auf der Fahrbahn), höchstens bis 8 m gesucht
  function roadDist(x, y, max = 8) {
    let best = 8;
    segGrid.query(x - 8, y - 8, x + 8, y + 8, id => { const s = segs[id], d = distPointSeg(x, y, s[0], s[1], s[2], s[3], null) - s[4]; if (d < best) best = d; });
    if (best >= 8 && max > 8) {              // weit weg von jeder Straße: größeren Umkreis absuchen (für die stufenlose Verlangsamung auf der Wiese)
      best = max;
      segGrid.query(x - max, y - max, x + max, y + max, id => { const s = segs[id], d = distPointSeg(x, y, s[0], s[1], s[2], s[3], null) - s[4]; if (d < best) best = d; });
    }
    return best;
  }
  // Name der Straße, auf/neben der man gerade fährt (nächstgelegene benannte Fahrbahn, höchstens 12 m vom Rand entfernt), sonst ''
  function streetAt(x, y) {
    let best = 12, name = '';
    segGrid.query(x - 14, y - 14, x + 14, y + 14, id => { const sg = segs[id]; if (!segNames[id]) return; const d = distPointSeg(x, y, sg[0], sg[1], sg[2], sg[3], null) - sg[4]; if (d < best) { best = d; name = segNames[id]; } });
    return name;
  }
  function addObstacle(o) {
    o.bb = bbox(o.pts); const id = world.obstacles.length; world.obstacles.push(o);
    obstGrid.insert(id, o.bb[0], o.bb[1], o.bb[2], o.bb[3]);
  }
  // Schleichweg (Fußweg, der ein Stück abkürzt): ab jetzt befahrbar wie Straße
  function addShortcut(pts, hw) {
    world.shortcuts.push({ pts, hw });
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], id = segs.length; segs.push([a[0], a[1], b[0], b[1], hw]);
      segGrid.insert(id, Math.min(a[0], b[0]) - hw, Math.min(a[1], b[1]) - hw, Math.max(a[0], b[0]) + hw, Math.max(a[1], b[1]) + hw);
    }
  }
  function queryObstacles(x0, y0, x1, y1, cb) { obstGrid.query(x0, y0, x1, y1, id => cb(world.obstacles[id])); }

  world.labels = buildLabels(world.roads);
  return world;
}

// Straßennamen: Abschnitte gleichen Namens zu durchgehenden Linien verbinden (OSM teilt Straßen in viele kurze Stücke),
// dann alle ~150 m ein Namensschild auf die Fahrbahn. Wichtig = lange Straßen oder Haupt-/Sammelstraßen.
export const IMPORTANT_STREETS = 14;
function chainsByName(roads) {
  const by = new Map();
  for (const r of roads) if (r.name) { if (!by.has(r.name)) by.set(r.name, []); by.get(r.name).push(r); }
  const out = [];
  const key = p => Math.round(p[0] * 2) + ',' + Math.round(p[1] * 2);
  for (const [name, rs] of by) {
    const left = rs.map(r => ({ pts: r.pts.slice(), hw: r.hw, kind: r.kind }));
    let total = 0; for (const r of left) for (let i = 1; i < r.pts.length; i++) total += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]);
    const major = rs.some(r => /^(primary|secondary|tertiary)/.test(r.kind));
    while (left.length) {
      const c = left.shift(); let grown = true;
      while (grown) {
        grown = false;
        for (let k = 0; k < left.length; k++) {
          const o = left[k], ce = key(c.pts.at(-1)), cs = key(c.pts[0]), os = key(o.pts[0]), oe = key(o.pts.at(-1));
          if (ce === os) c.pts.push(...o.pts.slice(1));
          else if (ce === oe) c.pts.push(...o.pts.slice(0, -1).reverse());
          else if (cs === oe) c.pts.unshift(...o.pts.slice(0, -1));
          else if (cs === os) c.pts.unshift(...o.pts.slice(1).reverse());
          else continue;
          c.hw = Math.max(c.hw, o.hw); left.splice(k, 1); grown = true; break;
        }
      }
      out.push({ name, pts: c.pts, hw: c.hw, total, major });
    }
  }
  return out;
}
function buildLabels(roads) {
  const labels = [], chains = chainsByName(roads);
  const rank = [...new Set(chains.slice().sort((a, b) => b.total - a.total).map(c => c.name))];
  const imp = new Set(rank.slice(0, IMPORTANT_STREETS)); for (const c of chains) if (c.major) imp.add(c.name);
  for (const r of chains) {
    const pts = r.pts, cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = cum[cum.length - 1];
    const size = Math.max(2.4, Math.min(4.2, r.hw * 1.05));
    const tl = r.name.length * size * 0.58;
    if (L < tl * 1.15) continue;
    const spacing = Math.max(150, tl * 2.5);
    const n = Math.max(1, Math.round(L / spacing));
    const at = s => {
      let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
      const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
    };
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) * L / n;
      if (s - tl / 2 < 0 || s + tl / 2 > L) continue;
      const a = at(s - tl / 2), b = at(s + tl / 2), c = at(s);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < tl * 0.9) continue;     // nicht über einen Knick schreiben
      let ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;
      labels.push({ text: r.name, x: c[0], y: c[1], ang, size, hw: r.hw, imp: imp.has(r.name) });
    }
  }
  return labels;
}
