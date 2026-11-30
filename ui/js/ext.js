// Extensions on top of core.js: page headers, command palette, appearance defaults, update helpers.
(function () {
  const B = Boreal, h = B.h;

  B.icons = {'Home': '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/>', 'Worlds': '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.6 3.6 5.4 3.6 8.5s-1 5.9-3.6 8.5c-2.6-2.6-3.6-5.4-3.6-8.5s1-5.9 3.6-8.5z"/>', 'Plugins': '<path d="M9 3v4M15 3v4"/><path d="M6 7h12v4a6 6 0 0 1-12 0V7z"/><path d="M12 17v4"/>', 'Terminal': '<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="m7.5 10 3 2.5-3 2.5M13 15.5h4"/>', 'Stats': '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', 'Settings': '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>'};
  B.svg = (inner) => '<svg viewBox="0 0 24 24">' + inner + '</svg>';
  B.pageHeader = (icon, title, lead, right) => h('div', { class: 'phead' }, h('div', { class: 'pic', html: B.svg(icon) }), h('div', {}, h('h2', {}, title), h('p', { class: 'lead' }, lead)), right ? h('div', { class: 'right' }, ...[].concat(right)) : null);

  const baseApply = B.applyAppearance;
  B.applyAppearance = (cfg) => {
    baseApply({ ...cfg, panel: cfg.panel ?? +(localStorage.getItem('panelOpacity') || 0.74) });
    const r = document.documentElement.style;
    r.setProperty('--panel-a', cfg.material === 'none' ? 0.9 : Math.max(0.3, Math.min(0.95, cfg.panel ?? +(localStorage.getItem('panelOpacity') || 0.74))));
  };

  // ---------- command palette (Ctrl+K)
  B.actions = [];
  B.addAction = (a) => B.actions.push(a);
  let open = false;
  B.palette = () => {
    if (open) return; open = true;
    const root = document.getElementById('pal');
    const all = [...B.modules.filter((m) => !m.hidden).map((m) => ({ title: 'Go to ' + m.title, hint: 'Page', icon: m.icon, run: () => B.go(m.id) })), ...B.actions];
    let sel = 0, shown = all;
    const list = h('div', { class: 'list' });
    const input = h('input', { placeholder: 'Type a page or action...', autofocus: true });
    const close = () => { root.innerHTML = ''; open = false; };
    const draw = () => {
      list.innerHTML = '';
      shown.forEach((a, i) => list.append(h('div', { class: 'it' + (i === sel ? ' sel' : ''), html: B.svg(a.icon || '<circle cx="12" cy="12" r="3"/>') + '<span>' + B.esc(a.title) + '</span><small>' + B.esc(a.hint || '') + '</small>', onclick: () => { close(); a.run(); } })));
      const s = list.querySelector('.sel'); if (s) s.scrollIntoView({ block: 'nearest' });
    };
    input.oninput = () => { const q = input.value.toLowerCase(); shown = all.filter((a) => a.title.toLowerCase().includes(q)); sel = 0; draw(); };
    input.onkeydown = (e) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowDown') { sel = Math.min(shown.length - 1, sel + 1); draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
      else if (e.key === 'Enter' && shown[sel]) { close(); shown[sel].run(); }
    };
    root.append(h('div', { class: 'back', onmousedown: (e) => e.target.classList.contains('back') && close() }, h('div', { class: 'pal' }, input, list)));
    draw(); setTimeout(() => input.focus(), 30);
  };
  document.getElementById('searchBtn').onclick = () => B.palette();
  window.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); B.palette(); } });

  // ---------- easter egg: click the logo 7 times (or type "rime" anywhere) for a few seconds of frost
  const frost = () => {
    if (document.getElementById('frost')) return;
    const cv = h('canvas', { id: 'frost' }); document.body.append(cv);
    const w = (cv.width = innerWidth), ht = (cv.height = innerHeight), g = cv.getContext('2d');
    const flakes = Array.from({ length: 140 }, () => ({ x: Math.random() * w, y: -Math.random() * ht, r: 1 + Math.random() * 3.2, v: 1 + Math.random() * 2.4, d: Math.random() * 6 }));
    const t0 = performance.now();
    document.body.classList.add('frostmode');
    B.toast('You found the frost. Rimewright is named after the ice that grows on a wright\'s tools overnight.');
    (function tick(t) {
      const age = t - t0; g.clearRect(0, 0, w, ht);
      g.globalAlpha = Math.max(0, Math.min(1, (6200 - age) / 1200));
      flakes.forEach((f) => { f.y += f.v; f.x += Math.sin(f.d + age / 700) * 0.8; if (f.y > ht + 6) { f.y = -6; f.x = Math.random() * w; } g.fillStyle = '#e6fbff'; g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.fill(); });
      if (age < 6400) requestAnimationFrame(tick); else { cv.remove(); document.body.classList.remove('frostmode'); }
    })(t0);
  };
  let clicks = 0, last = 0, typed = '';
  document.getElementById('appLogo').addEventListener('click', (e) => {
    const now = Date.now(); clicks = now - last < 700 ? clicks + 1 : 1; last = now;
    e.currentTarget.classList.remove('wob'); void e.currentTarget.offsetWidth; e.currentTarget.classList.add('wob');
    if (clicks >= 7) { clicks = 0; frost(); }
  });
  window.addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.key.length !== 1) return; typed = (typed + e.key.toLowerCase()).slice(-4); if (typed === 'rime') { typed = ''; frost(); } });

  window.__TAURI__.event.listen('studio-toast', (e) => B.toast(e.payload));
  window.__TAURI__.event.listen('mods-changed', () => B.emit('modschanged'));
})();
