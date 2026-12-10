// Kollisionstests: Gebäude und Absperrung dürfen auch bei Vollgas nicht durchfahren werden.
import fs from 'node:fs';
import { buildWorld } from '../public/src/shared/world.mjs';
import { buildCourse } from '../public/src/shared/course.mjs';
import { Race } from '../public/src/shared/sim.mjs';
import { pointInPoly } from '../public/src/shared/geometry.mjs';

const world = buildWorld(JSON.parse(fs.readFileSync(new URL('../public/map_data.json', import.meta.url))));
const course = buildCourse(world);
let fail = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };

function ram(startPose, label, seconds = 8) {
  const race = new Race(world, course); race.phase = 'running'; race.addCar('t');
  const car = race.cars.get('t'); Object.assign(car, startPose);
  race.setInput('t', { throttle: 1, brake: 0, steer: 0, handbrake: false });
  let inside = false, minSpeed = 99, maxSpeed = 0;
  for (let i = 0; i < 60 * seconds; i++) {
    race.step(1 / 60);
    for (const o of world.obstacles) if (pointInPoly(car.x, car.y, o.pts)) inside = true;
    maxSpeed = Math.max(maxSpeed, Math.abs(car.speed));
  }
  ok(!inside, `${label}: Fahrzeugmitte nie im Hindernis (Treffer: ${car.hits}, Vmax ${maxSpeed.toFixed(1)} m/s)`);
  ok(car.hits > 0, `${label}: Aufprall wurde erkannt`);
}
// Absperrung der Amselweg-Sackgasse (Süden): von der Falkenstraße aus nach Süden fahren
const b = course.barriers.find(x => x.name === 'Amselweg');
ram({ x: b.x - 40 * b.tx, y: b.y - 40 * b.ty, heading: Math.atan2(b.ty, b.tx) }, 'Absperrung Amselweg');
// Haus: direkt auf ein Gebäude zielen
const house = world.buildings.find(w => !w.school);
const cx = house.pts.reduce((s, p) => s + p[0], 0) / house.pts.length, cy = house.pts.reduce((s, p) => s + p[1], 0) / house.pts.length;
ram({ x: cx - 30, y: cy, heading: 0 }, 'Haus');
// Straßenerkennung
ok(world.onRoad(0, 60) && !world.onRoad(60, 100), 'onRoad: Straße ja, Wiese nein');
process.exit(fail ? 1 : 0);
