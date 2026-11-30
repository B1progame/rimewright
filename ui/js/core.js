// Rimewright core: tiny module system + Tauri bridge. Add a feature by dropping a file in js/modules that calls Boreal.register({...}).
(function () {
  const T = window.__TAURI__;
  const B = (window.Boreal = {
    modules: [],
    cfg: null,
    stats: { phase: 'stopped', tick: {}, players: [], cpu: 0, mem_mb: 0, uptime: 0 },
    hist: { cpu: [], mem: [], tps: [], mspt: [] },
    logs: [],
    listeners: { stats: [], log: [], cfg: [] },
    invoke: (cmd, args) => T.core.invoke(cmd, args || {}),
    on(evt, fn) { (B.listeners[evt] = B.listeners[evt] || []).push(fn); },
    emit(evt, data) { (B.listeners[evt] || []).forEach((f) => { try { f(data); } catch (e) { console.error(e); } }); },
    register(m) { B.modules.push(m); },
  });

  // ---------- helpers
  B.h = function (tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => c != null && el.append(c.nodeType ? c : document.createTextNode(c)));
    return el;
  };
  B.esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  B.toast = (msg, bad) => {
    const t = B.h('div', { class: 'toast' + (bad ? ' bad' : '') }, msg);
    document.getElementById('toasts').append(t);
    setTimeout(() => { t.style.transition = 'opacity .4s'; t.style.opacity = 0; setTimeout(() => t.remove(), 450); }, bad ? 6000 : 3200);
  };
  B.call = async (cmd, args, okMsg) => {
    try { const r = await B.invoke(cmd, args); if (okMsg) B.toast(okMsg); return r; }
    catch (e) { B.toast(String(e), true); throw e; }
  };
  B.modal = (title, body, actions) => {
    const root = document.getElementById('modalRoot');
    const close = () => { root.innerHTML = ''; };
    const back = B.h('div', { class: 'back', onmousedown: (e) => e.target === back && close() },
      B.h('div', { class: 'modal' }, B.h('h2', {}, title), body, B.h('div', { class: 'row', style: 'margin-top:20px;justify-content:flex-end' }, ...(actions || []).map((a) => B.h('button', { class: 'btn fit ' + (a.cls || ''), onclick: () => a.fn(close) }, a.label)))));
    root.innerHTML = ''; root.append(back);
    return close;
  };
  B.fmt = { n1: (x) => (x == null || isNaN(x) ? '-' : (+x).toFixed(1)), up: (s) => { s = s | 0; const h = (s / 3600) | 0, m = ((s % 3600) / 60) | 0; return h ? `${h}h ${m}m` : m ? `${m}m ${s % 60}s` : `${s}s`; } };

  // deterministic world art from any string (used for worlds without a preview image)
  B.worldArt = (key) => {
    let h = 2166136261; for (const c of String(key)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    const rnd = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; };
    const cv = document.createElement('canvas'); cv.width = 480; cv.height = 260; const g = cv.getContext('2d');
    const hue = Math.floor(rnd() * 360);
    const sky = g.createLinearGradient(0, 0, 0, 260); sky.addColorStop(0, `hsl(${hue},70%,18%)`); sky.addColorStop(1, `hsl(${(hue + 50) % 360},75%,58%)`);
    g.fillStyle = sky; g.fillRect(0, 0, 480, 260);
    g.fillStyle = `hsla(${(hue + 40) % 360},100%,85%,.9)`; g.beginPath(); g.arc(70 + rnd() * 340, 60 + rnd() * 40, 26 + rnd() * 14, 0, 7); g.fill();
    for (let layer = 0; layer < 4; layer++) {
      g.fillStyle = `hsl(${(hue + 160 + layer * 12) % 360},${35 + layer * 8}%,${24 - layer * 4}%)`;
      g.beginPath(); g.moveTo(0, 260);
      const base = 120 + layer * 34, amp = 26 + rnd() * 30, f = 0.008 + rnd() * 0.012, ph = rnd() * 9;
      for (let x = 0; x <= 480; x += 8) g.lineTo(x, base + Math.sin(x * f + ph) * amp + Math.sin(x * f * 2.7 + ph) * amp * 0.4);
      g.lineTo(480, 260); g.fill();
    }
    return cv.toDataURL('image/jpeg', 0.85);
  };

  // ---------- window controls + material
  const win = T.window.getCurrentWindow();
  document.getElementById('wMin').onclick = () => win.minimize();
  document.getElementById('wMax').onclick = () => win.toggleMaximize();
  document.getElementById('wClose').onclick = () => win.close();

  B.applyAppearance = (cfg) => {
    const r = document.documentElement.style;
    r.setProperty('--accent', cfg.accent);
    r.setProperty('--accent2', B.shift(cfg.accent));
    r.setProperty('--panel-a', cfg.material === 'none' ? 0.78 : Math.max(0.18, Math.min(0.85, (cfg.panel ?? 0.42))));
    document.body.classList.toggle('solid', cfg.material === 'none');
    document.body.classList.toggle('noanim', !cfg.animations);
  };
  B.shift = (hex) => { // companion colour: rotate hue by ~55deg
    const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let hh = 0; const d = mx - mn, l = (mx + mn) / 2;
    if (d) { hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh *= 60; if (hh < 0) hh += 360; }
    const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    return `hsl(${(hh + 55) % 360},${Math.round(Math.max(60, s * 100))}%,${Math.round(Math.max(60, l * 100))}%)`;
  };

  // ---------- events from Rust
  T.event.listen('stats', (e) => {
    B.stats = e.payload;
    const push = (a, v) => { a.push(v); if (a.length > 120) a.shift(); };
    push(B.hist.cpu, e.payload.cpu); push(B.hist.mem, e.payload.mem_mb);
    push(B.hist.tps, e.payload.tick.mode ? e.payload.tick.rate || 0 : 0); push(B.hist.mspt, e.payload.tick.mspt || 0);
    [...document.body.classList].filter((c) => c.startsWith('s-')).forEach((c) => document.body.classList.remove(c));
    document.body.classList.add('s-' + e.payload.phase);
    document.getElementById('phaseText').textContent = { stopped: 'Offline', starting: 'Starting', running: 'Online', stopping: 'Stopping' }[e.payload.phase] || e.payload.phase;
    B.emit('stats', e.payload);
  });
  T.event.listen('server-log', (e) => { B.logs.push(e.payload); if (B.logs.length > 3000) B.logs.shift(); B.emit('log', e.payload); });
})();
