(function () {
  const B = Boreal, h = B.h;
  const power = '<svg viewBox="0 0 24 24"><path d="M12 3v8"/><path d="M6.4 6.8a8 8 0 1 0 11.2 0"/></svg>';
  const I = {
    worlds: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.6 3.6 5.4 3.6 8.5s-1 5.9-3.6 8.5c-2.6-2.6-3.6-5.4-3.6-8.5s1-5.9 3.6-8.5z"/>',
    mods: '<path d="M12 3 4 7v10l8 4 8-4V7z"/><path d="M4 7l8 4 8-4M12 11v10"/>',
    pages: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 12h6M12 9v6"/>',
    term: '<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="m7.5 10 3 2.5-3 2.5M13 15.5h4"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  };
  let refs = {}, det = null, installing = false, world = null, counts = { mods: 0, pages: 0, plugins: 0 };

  const hello = () => { const t = new Date().getHours(); return t < 5 ? 'Late night' : t < 12 ? 'Good morning' : t < 18 ? 'Good afternoon' : 'Good evening'; };

  function spark(vals, max) {
    const w = 120, ht = 34, n = Math.max(2, vals.length), m = max || Math.max(1, ...vals);
    const pts = vals.map((v, i) => `${(i / (n - 1)) * w},${ht - 3 - Math.min(1, v / m) * (ht - 6)}`);
    if (pts.length < 2) return `<svg viewBox="0 0 ${w} ${ht}" preserveAspectRatio="none"></svg>`;
    return `<svg viewBox="0 0 ${w} ${ht}" preserveAspectRatio="none"><polygon points="0,${ht} ${pts.join(' ')} ${w},${ht}" class="fill"/><polyline points="${pts.join(' ')}" class="line"/></svg>`;
  }

  const stat = (label, key) => {
    const v = h('div', { class: 'v' }, '-'), sp = h('div', { class: 'sp' });
    refs[key] = { v, sp };
    return h('div', { class: 'card stat hover' }, h('div', { class: 'l' }, label), v, sp);
  };

  async function refreshDetect() { try { det = await B.invoke('detect'); } catch (e) { det = null; } render(); }

  async function refreshWorld() {
    try {
      const d = await B.invoke('list_worlds');
      const w = d.worlds.find((x) => x.folder === d.selected || x.name === d.selected) || d.worlds[0];
      world = w ? { name: w.name, icon: w.icon || B.worldArt(w.name) } : { name: d.selected || 'No world yet', icon: B.worldArt(d.selected || 'new') };
    } catch (e) { world = null; }
    try {
      const m = await B.invoke('list_studio_mods');
      counts.mods = m.items.filter((x) => x.enabled).length; counts.pages = m.items.filter((x) => x.enabled && x.page).length;
    } catch (e) {}
    try { counts.plugins = (await B.invoke('list_plugins')).items.length; } catch (e) {}
    render();
  }

  function render() {
    const s = B.stats, run = s.phase === 'running', busy = s.phase === 'starting' || s.phase === 'stopping';
    refs.power.className = 'power' + (run ? ' on' : busy ? ' busy' : '');
    refs.hero.className = 'card hero2 ' + s.phase;
    refs.pill.textContent = { stopped: 'OFFLINE', starting: 'STARTING', running: 'ONLINE', stopping: 'STOPPING' }[s.phase];
    refs.title.textContent = hello();
    refs.sub.textContent = run ? 'Your world is live. Friends can join now.' : busy ? 'One moment...' : det && !det.installed ? 'Install the server to get started.' : 'Press the power button to launch your world.';
    refs.wname.textContent = world ? world.name.replace(/§./g, '') : '...';
    if (world && refs.art.dataset.k !== world.name) { refs.art.style.backgroundImage = `url(${world.icon})`; refs.art.dataset.k = world.name; }
    refs.addr.textContent = `127.0.0.1 : ${B.cfg ? B.cfg.port : 19132}`;
    refs.install.style.display = det && !det.installed ? 'block' : 'none';
    refs.instBtn.disabled = installing || !(det && det.source);
    refs.tipSrc.style.display = det && !det.source ? 'block' : 'none';
    refs.players.innerHTML = '';
    if (s.players.length) s.players.forEach((p) => refs.players.append(h('div', { class: 'pl' }, h('div', { class: 'av' }, p.slice(0, 1).toUpperCase()), h('span', {}, p))));
    else refs.players.append(h('div', { class: 'muted small', style: 'padding:6px 2px' }, run ? 'Nobody is on right now.' : 'Start the server to see who joins.'));
    refs.pcount.textContent = String(s.players.length);
    refs.up.textContent = run ? B.fmt.up(s.uptime) : '-';
    refs.mcount.textContent = String(counts.mods); refs.gcount.textContent = String(counts.pages); refs.plcount.textContent = String(counts.plugins);
  }

  function drawStats(s) {
    const off = s.phase === 'stopped';
    refs.cpu.v.textContent = off ? '-' : B.fmt.n1(s.cpu) + '%'; refs.cpu.sp.innerHTML = spark(B.hist.cpu, 100);
    refs.mem.v.textContent = off ? '-' : Math.round(s.mem_mb) + ' MB'; refs.mem.sp.innerHTML = spark(B.hist.mem);
    refs.tps.v.textContent = s.tick && s.tick.rate && !off ? B.fmt.n1(s.tick.rate) : '-'; refs.tps.sp.innerHTML = spark(B.hist.tps, 25);
    refs.ms.v.textContent = s.tick && s.tick.mspt != null && s.phase === 'running' ? B.fmt.n1(s.tick.mspt) : '-'; refs.ms.sp.innerHTML = spark(B.hist.mspt, 50);
  }

  function drawLog() {
    refs.log.innerHTML = '';
    const last = B.logs.slice(-7);
    if (!last.length) refs.log.append(h('div', { class: 'muted small' }, 'Server output shows up here.'));
    last.forEach((l) => refs.log.append(h('div', { class: 'k-' + (l.k || 'info') }, String(l.t).slice(0, 140))));
  }

  const quick = (icon, label, fn) => h('button', { class: 'qa', onclick: fn, html: B.svg(icon) + '<span>' + label + '</span>' });

  B.register({
    id: 'dashboard', title: 'Home', order: 0,
    icon: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/>',
    mount(root) {
      refs.power = h('button', { class: 'power', title: 'Start / stop', html: power, onclick: () => {
        const ph = B.stats.phase;
        if (ph === 'stopped') B.call('server_start').catch(() => {}); else if (ph === 'running') B.call('server_stop');
      } });
      refs.title = h('div', { class: 'hi' }); refs.sub = h('div', { class: 'muted' });
      refs.pill = h('span', { class: 'spill' }); refs.wname = h('b', {}); refs.addr = h('span', {});
      refs.art = h('div', { class: 'heroart' });
      refs.copy = h('button', { class: 'ghost', title: 'Copy address', html: B.svg(I.copy), onclick: () => { try { navigator.clipboard.writeText(refs.addr.textContent.replace(/ /g, '')); B.toast('Address copied.'); } catch (e) {} } });
      refs.hero = h('div', { class: 'card hero2' }, refs.art,
        h('div', { class: 'orb' }, h('i'), h('i'), h('i'), refs.power),
        h('div', { class: 'htxt' }, refs.pill, refs.title, refs.sub,
          h('div', { class: 'hmeta' }, h('span', { class: 'mchip' }, 'World ', refs.wname), h('span', { class: 'mchip addr' }, refs.addr, refs.copy))));

      refs.instBtn = h('button', { class: 'btn primary', onclick: async () => { installing = true; refs.prog.parentElement.style.display = 'block'; render(); try { await B.call('install_server'); } catch (e) { installing = false; render(); } } }, 'Install server');
      refs.prog = h('i'); refs.progText = h('div', { class: 'muted small', style: 'margin-top:6px' }, '');
      refs.tipSrc = h('div', { class: 'small muted', style: 'margin-top:8px' }, 'No Bedrock server source found. Set it under Settings > Paths.');
      refs.install = h('div', { class: 'card', style: 'margin-bottom:14px;display:none' }, h('b', {}, 'Set up the server'), h('div', { class: 'muted', style: 'margin:4px 0 12px' }, 'Copies the Bedrock server into your instance and installs the bundled plugins.'),
        h('div', { class: 'row' }, refs.instBtn), h('div', { class: 'bar', style: 'margin-top:12px;display:none' }, refs.prog), refs.progText, refs.tipSrc);

      refs.players = h('div', { class: 'plist' }); refs.pcount = h('b', {}); refs.up = h('b', {});
      refs.mcount = h('b', {}); refs.gcount = h('b', {}); refs.plcount = h('b', {});
      refs.log = h('div', { class: 'minilog' });

      root.append(
        B.pageHeader(B.icons['Home'], 'Home', 'Launch and watch your world.'),
        refs.install, refs.hero,
        h('div', { class: 'grid g4', style: 'margin:14px 0' }, stat('CPU', 'cpu'), stat('Memory', 'mem'), stat('Tick rate', 'tps'), stat('ms per tick', 'ms')),
        h('div', { class: 'grid g2b' },
          h('div', { class: 'grid', style: 'align-content:start' },
            h('div', { class: 'card' }, h('div', { class: 'row', style: 'justify-content:space-between;margin-bottom:8px' }, h('div', { class: 'l muted small' }, 'PLAYERS ONLINE'), h('span', { class: 'muted small' }, 'Uptime ', refs.up)), refs.players),
            h('div', { class: 'card' }, h('div', { class: 'l muted small', style: 'margin-bottom:8px' }, 'LIVE OUTPUT'), refs.log)),
          h('div', { class: 'grid', style: 'align-content:start' },
            h('div', { class: 'card' }, h('div', { class: 'l muted small', style: 'margin-bottom:10px' }, 'QUICK ACCESS'),
              h('div', { class: 'qgrid' },
                quick(I.worlds, 'Worlds', () => B.go('worlds')), quick(I.mods, 'Mods', () => B.go('mods')),
                quick(I.pages, 'Pages', () => B.go('pages')), quick(I.term, 'Terminal', () => B.go('terminal')),
                quick(I.folder, 'Mods folder', async () => { try { await B.invoke('open_path', { path: await B.invoke('mods_dir_path') }); } catch (e) { B.toast('Could not open the mods folder.'); } }))),
            h('div', { class: 'card' }, h('div', { class: 'l muted small', style: 'margin-bottom:10px' }, 'YOUR SETUP'),
              h('div', { class: 'srow' }, h('span', {}, 'Mods enabled'), refs.mcount),
              h('div', { class: 'srow' }, h('span', {}, 'Mod pages'), refs.gcount),
              h('div', { class: 'srow' }, h('span', {}, 'Server plugins'), refs.plcount))))
      );
      B.on('stats', (s) => { drawStats(s); render(); });
      B.on('log', drawLog);
      B.on('modschanged', refreshWorld);
      window.__TAURI__.event.listen('install-progress', (e) => {
        const p = e.payload, pct = Math.round((p.done / p.total) * 100);
        refs.prog.style.width = pct + '%'; refs.progText.textContent = p.finished ? (p.error ? 'Failed: ' + p.error : 'Done.') : `Copying ${p.file || ''}  (${pct}%)`;
        if (p.finished) { installing = false; if (!p.error) { B.toast('Server installed. Allowing network access...'); B.invoke('allow_firewall').catch(() => {}); } refreshDetect(); }
      });
      drawStats(B.stats); drawLog(); render(); refreshDetect(); refreshWorld();
    },
    show() { refreshDetect(); refreshWorld(); },
  });
})();
