// Baut aus map_data.json die Spielwelt: Straßen-Index, Hindernisse (Kollisions-Polygone), Straßennamen-Labels.
import { ROAD_WIDTH, DEFAULT_ROAD_WIDTH, NON_DRIVABLE } from './config.mjs';
import { Grid, bbox, distPointSeg, pointInPoly } from './geometry.mjs';
import { COURSE } from './config.mjs';

export function roadHalfWidth(kind) { return (ROAD_WIDTH[kind] ?? DEFAULT_ROAD_WIDTH) / 2; }

export function buildWorld(map) {
  const world = {
    map, synthetic: !!map.meta?.synthetic,
    roads: [], decorRoads: [], buildings: [], schools: [], pitches: [], labels: [],
    obstacles: [], bounds: null,
    onRoad, addObstacle, queryObstacles
  };

  const segGrid = new Grid(25), segs = [];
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
        segs.push([a[0], a[1], b[0], b[1], hw]);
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
  function addObstacle(o) {
    o.bb = bbox(o.pts); const id = world.obstacles.length; world.obstacles.push(o);
    obstGrid.insert(id, o.bb[0], o.bb[1], o.bb[2], o.bb[3]);
  }
  function queryObstacles(x0, y0, x1, y1, cb) { obstGrid.query(x0, y0, x1, y1, id => cb(world.obstacles[id])); }

  world.labels = buildLabels(world.roads);
  return world;
}

// Straßennamen entlang der Straßen: Position, Winkel (lesbar gedreht), Schriftgröße (m)
function buildLabels(roads) {
  const labels = [];
  for (const r of roads) {
    if (!r.name) continue;
    const pts = r.pts, cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = cum[cum.length - 1];
    const size = Math.max(2.6, Math.min(5, r.hw * 1.15));
    const tl = r.name.length * size * 0.58;
    if (L < tl * 1.1) continue;
    const spacing = Math.max(140, tl * 2.2);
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
      let ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;
      labels.push({ text: r.name, x: c[0], y: c[1], ang, size, hw: r.hw });
    }
  }
  return labels;
}
