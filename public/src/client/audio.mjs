// Töne per Web Audio (selbst erzeugt, keine Dateien nötig). Wird beim ersten Tippen/Tastendruck freigeschaltet.
export function createAudio() {
  let ctx = null, muted = localStorage.getItem('ur-mute') === '1';
  const get = () => { if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ctx = new A(); } return ctx; };
  const unlock = () => { const c = get(); if (c && c.state === 'suspended') c.resume(); };
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, unlock, { passive: true });
  function tone(freq, start, dur, { type = 'square', vol = 0.18, to = null } = {}) {
    const c = get(); if (!c || muted || c.state !== 'running') return;
    const t0 = c.currentTime + start, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0); if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  return {
    unlock,
    get muted() { return muted; },
    toggle() { muted = !muted; localStorage.setItem('ur-mute', muted ? '1' : '0'); return muted; },
    countdown() { tone(440, 0, 0.22, { vol: 0.2 }); },                                           // 3 – 2 – 1
    go() { tone(880, 0, 0.7, { vol: 0.22 }); },                                                  // LOS!
    lap() { tone(660, 0, 0.12, { type: 'triangle', vol: 0.25 }); tone(990, 0.12, 0.2, { type: 'triangle', vol: 0.25 }); },   // Runde geschafft
    finish() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.14, 0.22, { type: 'triangle', vol: 0.25 })); tone(1047, 0.6, 0.9, { type: 'triangle', vol: 0.25 }); tone(784, 0.6, 0.9, { type: 'sine', vol: 0.15 }); },
    pick() { tone(784, 0, 0.08, { type: 'triangle', vol: 0.25 }); tone(1175, 0.08, 0.14, { type: 'triangle', vol: 0.25 }); },
    boost() { tone(220, 0, 0.5, { type: 'sawtooth', vol: 0.18, to: 880 }); },
    rocket() { tone(900, 0, 0.45, { type: 'sawtooth', vol: 0.16, to: 150 }); },
    hit() { tone(160, 0, 0.35, { type: 'square', vol: 0.25, to: 50 }); },
    slip() { tone(700, 0, 0.35, { type: 'sine', vol: 0.25, to: 200 }); },
    dark() { tone(110, 0, 0.5, { type: 'sine', vol: 0.3, to: 70 }); },
    reveal() { tone(392, 0, 0.18, { type: 'triangle', vol: 0.25 }); tone(523, 0.1, 0.35, { type: 'triangle', vol: 0.25 }); }       // Siegerehrung: Platz erscheint
  };
}
