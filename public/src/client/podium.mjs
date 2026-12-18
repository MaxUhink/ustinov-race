// Siegerehrung: erst Platz 3, dann 2, dann 1 (nur die vorhandenen), danach Ergebnis dieses Rennens, schnellste Runde und Gesamtwertung.
import { KINDS } from './vehicles.mjs';
export const fmtTime = s => s == null ? '–' : `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function showPodium(root, res, myId, extra = '', onReveal = () => {}) {
  if (res.soccer) return soccerPodium(root, res, extra, onReveal);
  if (res.relay) return relayPodium(root, res, myId, extra, onReveal);
  const fin = res.list.filter(e => e.finished), top = fin.slice(0, 3);
  const byPlace = [null, top[0], top[1], top[2]];
  const step = p => { const e = byPlace[p]; return `<div class="step p${p}${e ? '' : ' empty'}" data-p="${p}"><div class="who">${e ? `<div class="name">${esc(e.name)}</div><div class="kind" style="background:${e.color}">${KINDS[e.kind]?.icon || '🚗'}</div><div class="time">${fmtTime(e.time)}</div>${e.say ? `<div class="say">„${esc(e.say)}“</div>` : ''}` : ''}</div><div class="block">${p}</div></div>`; };
  const who = e => `<span class="dot" style="display:inline-block;background:${e.color};vertical-align:middle"></span> ${KINDS[e.kind]?.icon || ''} ${esc(e.name)}`;
  const hasPts = res.list.some(e => e.points !== undefined), tr = res.teamRace;
  const rows = res.list.map(e => `<tr class="${e.id === myId ? 'me' : ''}"><td>${e.finished ? e.place + '.' : '–'}</td><td>${who(e)}</td><td>${e.finished ? fmtTime(e.time) : 'nicht im Ziel'}</td>${tr ? `<td>${e.finished ? '+' + (e.tpoints || 0) : '–'}</td>` : ''}${hasPts ? `<td>+${e.points || 0}</td>` : ''}<td>${fmtTime(e.best)}${res.fastest && e.id === res.fastest.id ? ' ⏱️' : ''}</td></tr>`).join('');
  const fastest = res.fastest ? `<p class="fast">⏱️ Schnellste Runde: <b>${esc(res.fastest.name)}</b> – ${fmtTime(res.fastest.time)}</p>` : '';
  const tot = (res.total || []).filter(t => t.races > 0);
  const total = tot.length ? `<h2 style="margin-top:16px">🏅 Gesamtwertung nach ${res.raceCount} Rennen</h2><table class="board"><tr><th>Platz</th><th>Fahrer</th><th>Punkte</th><th>Siege</th></tr>${tot.map((t, i) => `<tr class="${t.id === myId ? 'me' : ''}"><td>${i + 1}.</td><td>${who(t)}</td><td><b>${t.points}</b></td><td>${t.wins}</td></tr>`).join('')}</table>` : '';
  const NM = { r: 'Rot', b: 'Blau' }, teamBox = tr ? `<div class="soccerScore"><b class="r">${tr.score.r}</b><span>:</span><b class="b">${tr.score.b}</b></div>
    <h2 style="text-align:center">${tr.winner ? `🏆 Team ${NM[tr.winner]} gewinnt das Rennen!` : '🤝 Unentschieden zwischen den Teams'}</h2>
    <p class="muted" style="text-align:center">Gesamt nach ${tr.races} Team-Rennen: <b style="color:#ff6b66">Rot ${tr.total.r}</b> : <b style="color:#64b5f6">${tr.total.b} Blau</b></p>` : '';
  root.innerHTML = `<h1>${fin.length ? '🏆 Siegerehrung' : 'Rennen beendet'}</h1>
    ${tr ? `<div class="card show" style="margin-bottom:10px">${teamBox}</div>` : ''}${fin.length ? `<div class="stage">${step(2)}${step(1)}${step(3)}</div>` : ''}
    <div class="rest card" style="margin-top:14px"><h2>Dieses Rennen</h2><table class="board"><tr><th>Platz</th><th>Fahrer</th><th>Zeit</th>${tr ? '<th>Team-Pkt.</th>' : ''}${hasPts ? '<th>Punkte</th>' : ''}<th>Beste Runde</th></tr>${rows}</table>${fastest}${total}${extra}</div>`;
  root.classList.remove('hidden');
  const timers = []; let k = 0;
  const reveal = p => { root.querySelector(`.step.p${p}`)?.classList.add('show'); onReveal(p); if (p === 1) confetti(); };
  const order = [3, 2, 1].filter(p => byPlace[p]);
  order.forEach(p => timers.push(setTimeout(() => reveal(p), 900 + 3200 * k++)));
  timers.push(setTimeout(() => root.querySelector('.rest').classList.add('show'), 900 + 3200 * k));
  if (!order.length) root.querySelector('.rest').classList.add('show');
  return { stop() { timers.forEach(clearTimeout); document.querySelectorAll('.confetti').forEach(n => n.remove()); root.classList.add('hidden'); root.innerHTML = ''; } };
}
function confetti() {
  const cols = ['#ffd54f', '#ef5350', '#42a5f5', '#66bb6a', '#ab47bc', '#fff'];
  for (let i = 0; i < 90; i++) {
    const d = document.createElement('div'); d.className = 'confetti';
    d.style.left = Math.random() * 100 + 'vw'; d.style.background = cols[i % cols.length]; d.style.animationDuration = 2.5 + Math.random() * 3 + 's'; d.style.animationDelay = Math.random() * 1.2 + 's';
    d.style.transform = `rotate(${Math.random() * 360}deg)`; document.body.appendChild(d); setTimeout(() => d.remove(), 8000);
  }
}

// Fußball: Siegerteam, Endstand, Torschützen
function soccerPodium(root, res, extra, onReveal) {
  const N = { r: 'Rot', b: 'Blau' }, w = res.winner, s = res.score;
  const scorers = (res.scorers || []).map(e => `<tr><td><span class="dot" style="display:inline-block;background:${e.team === 'r' ? '#e53935' : '#1e88e5'};vertical-align:middle"></span> ${KINDS[e.kind]?.icon || ''} ${esc(e.name)}</td><td><b>${e.goals}</b> ⚽</td></tr>`).join('');
  const team = t => (res.teams?.[t] || []).map(esc).join(', ');
  root.innerHTML = `<h1>${w ? `🏆 Team ${N[w]} gewinnt!` : '🤝 Unentschieden'}</h1>
    <div class="soccerScore"><b class="r">${s.r}</b><span>:</span><b class="b">${s.b}</b></div>
    <div class="rest card show" style="margin-top:14px">${scorers ? `<h2>⚽ Torschützen</h2><table class="board">${scorers}</table>` : '<p class="muted">Keine Tore gefallen.</p>'}
    <p class="muted" style="margin-top:10px"><b style="color:#ff6b66">Rot:</b> ${team('r')}<br><b style="color:#64b5f6">Blau:</b> ${team('b')}</p>${extra}</div>`;
  root.classList.remove('hidden');
  const t = setTimeout(() => { onReveal(1); if (w) confetti(); }, 600);
  return { stop() { clearTimeout(t); document.querySelectorAll('.confetti').forEach(n => n.remove()); root.classList.add('hidden'); root.innerHTML = ''; } };
}

// Staffel: Teams nach Zieleinlauf, mit Mitgliedern (welche Teile) und Zeiten der Teilstrecken
function relayPodium(root, res, myId, extra, onReveal) {
  const T = res.relay.teams, w = T.find(t => t.finished && t.place === 1);
  const rows = T.map(t => `<tr class="${t.members.some(m => m.id === myId) ? 'me' : ''}"><td>${t.finished ? t.place + '.' : '–'}</td><td><span class="dot" style="display:inline-block;background:${t.color};vertical-align:middle"></span> <b>Team ${esc(t.name)}</b><br><small>${t.members.map(m => `${KINDS[m.kind]?.icon || ''} ${esc(m.name)}${m.legs.length ? ' (Teil ' + m.legs.join(', ') + ')' : ''}`).join(' · ')}</small></td><td>${t.finished ? fmtTime(t.time) : 'nicht im Ziel'}</td><td><small>${t.legTimes.map(fmtTime).join(' · ')}</small></td></tr>`).join('');
  root.innerHTML = `<h1>${w ? `🏆 Team ${esc(w.name)} gewinnt die Staffel!` : 'Staffel beendet'}</h1>
    ${w ? `<div class="soccerScore"><b style="color:${w.color}">🏃 ${esc(w.name)}</b></div>` : ''}
    <div class="rest card show" style="margin-top:14px"><h2>Ergebnis (${res.relay.legs} Teile pro Team)</h2><table class="board"><tr><th>Platz</th><th>Team</th><th>Zeit</th><th>Teilzeiten</th></tr>${rows}</table>${extra}</div>`;
  root.classList.remove('hidden');
  const t = setTimeout(() => { onReveal(1); if (w) confetti(); }, 600);
  return { stop() { clearTimeout(t); document.querySelectorAll('.confetti').forEach(n => n.remove()); root.classList.add('hidden'); root.innerHTML = ''; } };
}
