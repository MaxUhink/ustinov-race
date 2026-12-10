// Spiel-Sitzung. Aktuell lokal (Einzelspieler). Für Multiplayer wird eine NetSession mit derselben Schnittstelle ergänzt:
//   - sendet jeden Tick den Input per WebSocket an den Server (der dieselbe shared/sim.mjs autoritativ ausführt)
//   - empfängt race.snapshot() und gleicht den lokalen Zustand ab (Vorhersage + Interpolation der anderen Autos)
import { Race } from '../shared/sim.mjs';

export class LocalSession {
  constructor(world, course, localId = 'local') {
    this.localId = localId; this.race = new Race(world, course); this.race.addCar(localId);
    this.acc = 0; this.DT = 1 / 60;
  }
  get me() { return this.race.cars.get(this.localId); }
  update(frameDt, input) {
    this.acc = Math.min(this.acc + frameDt, 0.25);
    while (this.acc >= this.DT) { this.race.setInput(this.localId, input); this.race.step(this.DT); this.acc -= this.DT; }
  }
  respawn() { this.race.respawn(this.localId); }
}
