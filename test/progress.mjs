// Rundenzählung: übersprungene Checkpoints werden verziehen, die Ziellinie aber nie.
import fs from 'node:fs';
import { buildWorld } from '../public/src/shared/world.mjs';
import { buildCourse } from '../public/src/shared/course.mjs';
import { courseConfig } from '../public/src/shared/config.mjs';
import { Race } from '../public/src/shared/sim.mjs';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHL ') + m); if (!c) process.exitCode = 1; };
const world = buildWorld(JSON.parse(fs.readFileSync(new URL('../public/map_data.json', import.meta.url), 'utf8')));
const course = buildCourse(world, courseConfig('kurz')), gs = course.gates, n = gs.length;
const race = new Race(world, course); race.laps = 2; race.phase = 'running';
const car = race.addCar(1);
const cross = i => { const g = gs[i]; const px = g.x - g.tx * 2, py = g.y - g.ty * 2; car.x = g.x + g.tx * 2; car.y = g.y + g.ty * 2; race._progress(car, px, py); };
cross(1); ok(car.next === 2, 'Checkpoint 1 normal gezählt');
cross(3); ok(car.next === 4, 'Checkpoint 2 verpasst, 3 zählt trotzdem');
car.next = n - 1; cross(1); ok(car.next === n - 1 && car.lap === 0, 'Ziellinie verpasst: Tor 1 dahinter zählt nicht');
cross(0); ok(car.lap === 1 && car.next === 1, 'Ziellinie (vorletztes Tor verpasst) zählt die Runde');
const g = gs[2]; car.next = 2; car.x = g.x - g.tx * 2; car.y = g.y - g.ty * 2; race._progress(car, g.x + g.tx * 2, g.y + g.ty * 2);
ok(car.next === 2, 'Rückwärts durch ein Tor zählt nicht');
car.next = n - 1; cross(0); ok(car.finished && car.finished.place === 1, 'Nach 2 Runden im Ziel');
