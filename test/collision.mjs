// Kollisionstests (karten-unabhängig): Gebäude und Absperrung dürfen auch bei Vollgas nicht durchfahren werden.
import fs from 'node:fs';
import { buildWorld } from '../public/src/shared/world.mjs';
import { buildCourse } from '../public/src/shared/course.mjs';
import { Race } from '../public/src/shared/sim.mjs';
import { pointInPoly } from '../public/src/shared/geometry.mjs';

const world = buildWorld(JSON.parse(fs.readFileSync(new URL('../public/map_data.json', import.meta.url))));
const course = buildCourse(world);
let fail = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const blocked = (x, y) => world.obstacles.some(o => pointInPoly(x, y, o.pts));

function ram(pose, label, seconds = 6) {
  const race = new Race(world, course); race.phase = 'running'; race.addCar('t');
  const car = race.cars.get('t'); Object.assign(car, pose);
  race.setInput('t', { throttle: 1, brake: 0, steer: 0, handbrake: false });
  let inside = false;
  for (let i = 0; i < 60 * seconds; i++) { race.step(1 / 60); if (blocked(car.x, car.y)) inside = true; }
  ok(!inside, `${label}: Fahrzeugmitte nie im Hindernis (Treffer: ${car.hits})`);
  ok(car.hits > 0, `${label}: Aufprall erkannt`);
}
// Absperrung: von 25 m vor einer freien Absperrung losfahren (Anlauf muss frei sein)
const bar = course.barriers.find(b => ![8, 16, 24].some(d => blocked(b.x - d * b.tx, b.y - d * b.ty)) && world.onRoad(b.x - 24 * b.tx, b.y - 24 * b.ty));
ok(!!bar, 'freie Absperrung für Test gefunden');
if (bar) ram({ x: bar.x - 24 * bar.tx, y: bar.y - 24 * bar.ty, heading: Math.atan2(bar.ty, bar.tx) }, 'Absperrung');
// Haus: von Westen mit freiem Anlauf auf ein Gebäude zufahren
for (const h of world.buildings.filter(b => !b.school)) {
  const [x0, y0, x1, y1] = [Math.min(...h.pts.map(p => p[0])), Math.min(...h.pts.map(p => p[1])), Math.max(...h.pts.map(p => p[0])), Math.max(...h.pts.map(p => p[1]))];
  const cy = (y0 + y1) / 2, sx = x0 - 20;
  if ([0, 5, 10, 15, 19].some(d => blocked(sx + d, cy))) continue;
  ram({ x: sx, y: cy, heading: 0 }, 'Haus', 4); break;
}
const p = course.route.pointAt(100);
ok(world.onRoad(p.x, p.y), 'onRoad: Kurs-Punkt liegt auf der Straße');
ok(!world.onRoad(world.bounds.minx - 50, world.bounds.miny - 50), 'onRoad: weit abseits nicht');
process.exit(fail ? 1 : 0);
