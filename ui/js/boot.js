(async function () {
  const B = Boreal, h = B.h;
  B.cfg = await B.invoke('get_config');
  B.applyAppearance({ ...B.cfg });

  const nav = document.getElementById('nav'), stage = document.getElementById('stage');
  const sections = { dashboard: 'PLAY', worlds: 'PLAY', mods: 'MODS', plugins: 'MODS', pages: 'MODS', ai: 'SERVER', consoles: 'SERVER', terminal: 'SERVER', stats: 'SERVER', settings: 'APP', about: 'APP' };
  const mods = [...B.modules].sort((a, b) => a.order - b.order);
  const pages = {}, btns = {};
  let current = null, dyn = [], ind;

  mods.forEach((m) => {
    const p = h('section', { class: 'page', id: 'page-' + m.id }); stage.append(p); pages[m.id] = p;
    try { m.mount(p); } catch (e) { console.error('module ' + m.id, e); }
  });

  const apiInfo = await B.invoke('api_info').catch(() => ({ port: 0, token: '' }));

  async function loadDynamic() {
    try {
      const d = await B.invoke('list_studio_mods');
      dyn = d.items.filter((x) => x.enabled).flatMap((x) => (x.pages || []).map((pg, i) => ({ id: 'mod:' + x.id + ':' + i, title: pg.title || x.name || x.id, section: 'YOUR MODS', mod: x, pg, index: i })));
    } catch (e) { dyn = []; }
    // pages for dynamic mods (iframes load lazily on first visit)
    [...stage.querySelectorAll('.page[data-dyn]')].forEach((n) => { if (!dyn.find((x) => x.id === n.id.slice(5))) { n.remove(); delete pages[n.id.slice(5)]; } });
    dyn.forEach((x) => { if (!pages[x.id]) { const p = h('section', { class: 'page', id: 'page-' + x.id, 'data-dyn': '1' }); stage.append(p); pages[x.id] = p; } });
    buildNav();
  }

  function items() {
    const all = mods.filter((m) => !m.hidden).map((m) => ({ id: m.id, title: m.title, icon: m.icon, section: sections[m.id] || 'MORE', bottom: m.bottom }));
    const out = []; const order = ['PLAY', 'MODS', 'YOUR MODS', 'SERVER', 'APP', 'MORE'];
    const pool = [...all];
    order.forEach((s) => { const g = pool.filter((x) => x.section === s); if (g.length) { out.push({ sec: s }); g.forEach((x) => out.push(x)); } });
    return out;
  }

  function buildNav() {
    nav.innerHTML = ''; ind = h('div', { id: 'navInd' }); nav.append(ind);
    items().forEach((it) => {
      if (it.sec) {
        if (it.sec === 'APP') nav.append(h('div', { class: 'navgap' }));
        nav.append(h('div', { class: 'navsec' }, it.sec)); return;
      }
      const b = h('button', { class: 'navbtn', onclick: () => go(it.id), html: B.svg(it.icon) + '<span>' + B.esc(it.title) + '</span>' + (it.section === 'YOUR MODS' ? '<span class="tag">MOD</span>' : '') + (it.id === 'about' && B.updateInfo && B.updateInfo.newer ? '<span class="tag">UPDATE</span>' : '') });
      nav.append(b); btns[it.id] = b;
    });
    nav.append(h('div', { class: 'navfoot', id: 'navFoot' }, h('b', {}, 'Rimewright'), h('span', { id: 'navFootTxt' }, 'v' + (B.version || '0.3.8'))));
    const cn = current && (current.startsWith('mod:') || current === 'tick') ? 'pages' : current === 'details' ? (B.detailsFrom || 'plugins') : current;
    if (cn && btns[cn]) place(cn); else if (current) go(mods[0].id, true);
  }

  function place(id) { const b = btns[id]; if (!b) return; ind.style.top = b.offsetTop + 'px'; ind.style.height = b.offsetHeight + 'px'; }
  B.go = go;
  function go(id, force) {
    if (current === id && !force) return;
    current = id;
    const navId = (id.startsWith('mod:') || id === 'tick') ? 'pages' : id === 'details' ? (B.detailsFrom === 'tick' ? 'pages' : (B.detailsFrom || 'plugins')) : id;
    Object.keys(btns).forEach((k) => btns[k].classList.toggle('on', k === navId));
    Object.keys(pages).forEach((k) => pages[k].classList.toggle('on', k === id));
    place(navId);
    if (id.startsWith('mod:')) {
      const x = dyn.find((d) => d.id === id), p = pages[id];
      if (x && !p.querySelector('iframe')) {
        const url = `http://127.0.0.1:${apiInfo.port}/mods/${encodeURIComponent(x.mod.id)}/${x.pg.path}?token=${apiInfo.token}&mod=${encodeURIComponent(x.mod.id)}`;
        p.append(h('div', { class: 'modbar' }, h('button', { class: 'btn fit', onclick: () => go('pages') }, '← Pages'), h('b', {}, x.title), h('div', { class: 'grow' }), h('button', { class: 'btn fit', onclick: () => B.invoke('open_mod_window', { id: x.mod.id, path: x.pg.path, title: x.title, index: x.index }).catch((er) => B.toast(String(er), true)) }, 'Open in window')), h('iframe', { class: 'modframe', src: url }));
      }
    } else { const m = mods.find((q) => q.id === id); if (m && m.show) m.show(); }
    localStorage.setItem('page', id);
  }
  window.addEventListener('resize', () => current && place((current.startsWith('mod:') || current === 'tick') ? 'pages' : current === 'details' ? (B.detailsFrom || 'plugins') : current));
  B.on('modschanged', loadDynamic);

  B.addAction({ title: 'Start server', hint: 'Action', run: () => B.call('server_start').catch(() => {}) });
  B.addAction({ title: 'Stop server', hint: 'Action', run: () => B.call('server_stop') });
  B.addAction({ title: 'Freeze world', hint: 'btick freeze', run: () => B.call('tick_cmd', { cmd: 'btick freeze' }).catch(() => {}) });
  B.addAction({ title: 'Unfreeze world', hint: 'btick unfreeze', run: () => B.call('tick_cmd', { cmd: 'btick unfreeze' }).catch(() => {}) });
  B.addAction({ title: 'Step 1 tick', hint: 'btick step', run: () => B.call('tick_cmd', { cmd: 'btick step 1' }).catch(() => {}) });
  B.addAction({ title: 'Step 20 ticks (1 second)', hint: 'btick step 20', run: () => B.call('tick_cmd', { cmd: 'btick step 20' }).catch(() => {}) });
  B.addAction({ title: 'Sprint 100 ticks', hint: 'btick sprint', run: () => B.call('tick_cmd', { cmd: 'btick sprint 100' }).catch(() => {}) });
  B.addAction({ title: 'Open mods folder', hint: 'Action', run: async () => B.invoke('open_path', { path: await B.invoke('mods_dir_path') }) });

  await loadDynamic();
  // Look for a new version once at startup. Nothing is downloaded or installed without a click in About.
  if (B.cfg.auto_update_check !== false) {
    setTimeout(async () => {
      try {
        const r = await B.invoke('check_update');
        if (r && r.newer) {
          B.updateInfo = r; buildNav();
          if (B.cfg.auto_update_install !== false && r.asset && B.stats.phase === 'stopped') { B.toast(`Updating to ${r.latest}...`); B.emit('autoupdate', r); }
          else B.toast(`Rimewright ${r.latest} is available. Open About to install it.`);
        }
      } catch (e) { /* offline or no release: stay quiet */ }
    }, 4000);
  }
  const saved = localStorage.getItem('page');
  requestAnimationFrame(() => go(saved && (btns[saved]) ? saved : mods[0].id, true));
  try { (await B.invoke('get_logs', { since: 0 })).forEach((l) => B.emit('log', l)); } catch (e) {}
})();
