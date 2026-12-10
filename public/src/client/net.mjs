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
    w.onclose = () => { if (closed) return; onStatus(everOpen ? 'reconnecting' : 'failed'); tries++; if (everOpen || tries < 3) timer = setTimeout(open, Math.min(1000 * tries, 4000)); };
    w.onerror = () => {};
  }
  open();
  return {
    send(o) { const s = JSON.stringify(o); if (ws && ws.readyState === 1) ws.send(s); else if (o.t !== 'p') queue.push(s); },
    get open() { return !!ws && ws.readyState === 1; },
    close() { closed = true; clearTimeout(timer); ws && ws.close(); }
  };
}
