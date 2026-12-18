// Arenen ohne Straßenkarte: „Ustinov-Stadion“ (Fußball) und „Übungsplatz“ (freies Fahren, Items ausprobieren).
// Liefert eine Welt (gleiche Schnittstelle wie buildWorld) und einen „Kurs“ (gleiche Schnittstelle wie buildCourse), damit Physik,
// Renderer, Items und Server unverändert weiterarbeiten. Koordinaten: Spielfeldmitte = (0,0), lange Achse = x.
import { Grid, bbox } from './geometry.mjs';

export const ARENA = {
  soccer:   { L: 220, W: 136, goalW: 30, goalD: 8 },
  practice: { L: 150, W: 100 }
};

function emptyWorld() {
  const obstGrid = new Grid(25);
  const world = {
    roads: [], decorRoads: [], buildings: [], schools: [], pitches: [], labels: [], obstacles: [],
    onRoad: () => true,
    addObstacle(o) { o.bb = bbox(o.pts); const id = world.obstacles.length; world.obstacles.push(o); obstGrid.insert(id, o.bb[0], o.bb[1], o.bb[2], o.bb[3]); },
    queryObstacles(x0, y0, x1, y1, cb) { obstGrid.query(x0, y0, x1, y1, id => cb(world.obstacles[id])); }
  };
  return world;
}
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export function buildArena(kind) {
  const world = emptyWorld(), A = ARENA[kind], hl = A.L / 2, hw = A.W / 2, t = 3;
  world.arena = { kind, ...A };
  if (kind === 'soccer') {
    const g = A.goalW / 2, d = A.goalD;
    world.addObstacle({ pts: rect(-hl - d - t, -hw - t, hl + d + t, -hw), kind: 'wall' });   // Banden oben/unten
    world.addObstacle({ pts: rect(-hl - d - t, hw, hl + d + t, hw + t), kind: 'wall' });
    for (const s of [-1, 1]) {
      const x = s * hl;
      world.addObstacle({ pts: s < 0 ? rect(x - t, -hw, x, -g) : rect(x, -hw, x + t, -g), kind: 'wall' });   // Torlinie neben dem Tor
      world.addObstacle({ pts: s < 0 ? rect(x - t, g, x, hw) : rect(x, g, x + t, hw), kind: 'wall' });
      const bx = x + s * d;                                                                                        // Tornetz (Rückwand + Seiten)
      world.addObstacle({ pts: s < 0 ? rect(bx - t, -g - t, bx, g + t) : rect(bx, -g - t, bx + t, g + t), kind: 'net' });
      world.addObstacle({ pts: s < 0 ? rect(bx, -g - t, x, -g) : rect(x, -g - t, bx, -g), kind: 'net' });
      world.addObstacle({ pts: s < 0 ? rect(bx, g, x, g + t) : rect(x, g, bx, g + t), kind: 'net' });
    }
  } else {
    world.addObstacle({ pts: rect(-hl - t, -hw - t, hl + t, -hw), kind: 'wall' });
    world.addObstacle({ pts: rect(-hl - t, hw, hl + t, hw + t), kind: 'wall' });
    world.addObstacle({ pts: rect(-hl - t, -hw, -hl, hw), kind: 'wall' });
    world.addObstacle({ pts: rect(hl, -hw, hl + t, hw), kind: 'wall' });
    const cones = [];                                                                                              // Pylonen-Slalom
    for (let i = 0; i < 8; i++) cones.push([-50 + i * 11, i % 2 ? -26 : -34]);
    for (const [x, y] of cones) { const r = 0.7, pts = []; for (let k = 0; k < 8; k++) pts.push([x + Math.cos(k * Math.PI / 4) * r, y + Math.sin(k * Math.PI / 4) * r]); world.addObstacle({ pts, kind: 'cone' }); }
    world.arena.cones = cones;
  }
  world.bounds = { minx: -hl - 15, miny: -hw - 10, maxx: hl + 15, maxy: hw + 10 };
  const course = {
    arena: kind, route: { segs: [], length: 0, pointAt: () => ({ x: 0, y: 0, tx: 1, ty: 0, hw: 10 }) },
    gates: [], arrows: [], barriers: [], warnings: [], info: {}, graph: { edges: [], nodes: new Map() },
    bb: [-hl - 12, -hw - 8, hl + 12, hw + 8],
    spawn(i, team) {
      if (kind === 'soccer' && team) {                    // Anstoß: jedes Team in seiner Hälfte, Blick zur Mitte
        const s = team === 'r' ? -1 : 1, col = Math.floor(i / 5), row = i % 5;
        return { x: s * (24 + col * 14), y: (row - 2) * 18, heading: s < 0 ? 0 : Math.PI };
      }
      const col = i % 8, row = Math.floor(i / 8);         // Übungsplatz: nebeneinander (6 m), weitere Reihen dahinter – niemand steht vor einem anderen Auto
      return { x: -40 - row * 8, y: hw - 8 - col * 6, heading: 0 };
    }
  };
  return { world, course };
}

// Anstoß-Aufstellung: bei jedem Anstoß anders. Beide Teams ziehen aus denselben (gespiegelten) Plätzen, damit es fair bleibt.
// rnd: Zufallsfunktion (0..1). Gibt Posen für nr rote und nb blaue Spieler zurück (Reihenfolge = Spielerreihenfolge).
export function soccerFormation(nr, nb, rnd = Math.random) {
  const slots = []; for (let c = 0; c < 5; c++) for (let r = 0; r < 6; r++) slots.push([24 + c * 17, (r - 2.5) * 22]);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const n = Math.min(slots.length, Math.max(nr, nb)), base = shuffle(slots.slice()).slice(0, n);
  const team = (cnt, sign) => shuffle(base.slice()).slice(0, cnt).map(([x, y]) => ({ x: sign * (x + (rnd() - 0.5) * 6), y: Math.max(-55, Math.min(55, y + (rnd() - 0.5) * 8)), heading: sign < 0 ? 0 : Math.PI }));
  const fill = (list, cnt, sign) => { while (list.length < cnt) list.push({ x: sign * (24 + rnd() * 70), y: (rnd() - 0.5) * 100, heading: sign < 0 ? 0 : Math.PI }); return list; };
  return { r: fill(team(nr, -1), nr, -1), b: fill(team(nb, 1), nb, 1) };
}

// Aufladestationen im Stadion (Fußball): Ecken und Mitte der Längsseiten, punktsymmetrisch angeordnet (für beide Teams gleich fair).
// Wer in einer Station steht, lädt die jeweilige Fähigkeit wieder auf (je 1 Ladung pro Sekunde, höchstens 2).
export const STATION_R = 7.5, MAX_CHARGES = 2;
export function soccerStations(A = ARENA.soccer) {
  const x = A.L / 2 - 10, y = A.W / 2 - 10;
  return [{ x: -x, y: -y, k: 'boost' }, { x, y, k: 'boost' }, { x, y: -y, k: 'rocket' }, { x: -x, y, k: 'rocket' }, { x: 0, y: -y, k: 'shield' }, { x: 0, y, k: 'shield' }];
}

// Item-Blasen auf dem Übungsplatz: ein Raster, alle Sorten
export function arenaBoxes(kinds) {
  const out = []; let k = 0;
  for (let ix = 0; ix < 5; ix++) for (let iy = 0; iy < 3; iy++) out.push({ id: out.length, x: -40 + ix * 20, y: -2 + iy * 14, type: kinds[k++ % kinds.length] });
  return out;
}

// Übungsfahrzeuge: fahren gleichmäßig im Kreis (Ziele für Rakete und Rammbock)
export function dummyPose(i, t) {
  const cx = 40, cy = 10, r = 14 + i * 7, w = (0.35 - i * 0.06) * (i % 2 ? -1 : 1), a = t * w + i * 2;
  return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, heading: a + (w > 0 ? Math.PI / 2 : -Math.PI / 2), vx: -Math.sin(a) * r * w, vy: Math.cos(a) * r * w };
}
