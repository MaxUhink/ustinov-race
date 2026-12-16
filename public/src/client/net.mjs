// WebSocket-Verbindung mit automatischem Wiederverbinden. Nachrichten sind JSON-Objekte {t: ...}.
export function serverUrl() {
  const q = new URLSearchParams(location.search).get('server');
  const base = q || (window.SERVER_URL || '') || location.origin;
  return base.replace(/^http/, 'ws').replace(/\/+$/, '') + '/ws';
}
export function createNet(onMsg, onStatus) {
  let ws = null, closed = false, tries = 0, timer = null, everOpen = false; const queue = [];
  function open() {
    let w; try { w = new WebSocket(serverUrl()); } catch (e) { onStatus('error'); return; }
    ws = w;
    w.onopen = () => { tries = 0; everOpen = true; onStatus('open'); while (queue.length) w.send(queue.shift()); };
    w.onmessage = e => { try { onMsg(JSON.parse(e.data)); } catch (err) { console.error(err); } };
    w.onclose = () => { if (closed || ws !== w) return; tries++; onStatus(everOpen ? 'reconnecting' : tries >= 3 ? 'failed' : 'connecting'); timer = setTimeout(open, Math.min(1000 * tries, 5000)); };   // nie aufgeben: weiter versuchen
    w.onerror = () => {};
  }
  open();
  return {
    send(o) { const s = JSON.stringify(o); if (ws && ws.readyState === 1) ws.send(s); else if (o.t !== 'p') queue.push(s); },
    get open() { return !!ws && ws.readyState === 1; },
    reconnect() { clearTimeout(timer); const w = ws; ws = null; try { w && w.close(); } catch {} open(); },   // hängende Verbindung (z. B. Schul-WLAN) neu aufbauen
    close() { closed = true; clearTimeout(timer); ws && ws.close(); }
  };
}
