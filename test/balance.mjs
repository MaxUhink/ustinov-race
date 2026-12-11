import { balanceCounts } from '../server/room.mjs';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHL ') + m); if (!c) process.exitCode = 1; };
const t = (n, s, f) => { const b = balanceCounts(n); ok(b.slow === s && b.fast === f, `${n} Fahrer: ${b.slow} langsamer (erste), ${b.fast} schneller (letzte) – erwartet ${s}/${f}`); };
t(1, 0, 0); t(2, 1, 1); t(3, 1, 1); t(5, 2, 1); t(10, 3, 2); t(20, 3, 4); t(30, 3, 6);
