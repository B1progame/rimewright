(function () {
  const B = Boreal, h = B.h;
  const power = '<svg viewBox="0 0 24 24"><path d="M12 3v8"/><path d="M6.4 6.8a8 8 0 1 0 11.2 0"/></svg>';
  let el, refs = {}, det = null, installing = false;

  const tile = (label, id) => h('div', { class: 'card tile hover' }, h('div', { class: 'l' }, label), h('div', { class: 'v', id }, '-'));

  async function refreshDetect() { try { det = await B.invoke('detect'); } catch (e) { det = null; } render(); }

  function render() {
    const s = B.stats, run = s.phase === 'running', busy = s.phase === 'starting' || s.phase === 'stopping';
    const t = s.tick || {};
    refs.power.className = 'power' + (run ? ' on' : busy ? ' busy' : '');
    refs.title.textContent = { stopped: 'Server is offline', starting: 'Starting up...', running: 'Server is online', stopping: 'Shutting down...' }[s.phase];
    refs.sub.textContent = run ? `127.0.0.1 : ${B.cfg ? B.cfg.port : 19132}  -  ${s.players.length} player${s.players.length === 1 ? '' : 's'} online  -  up ${B.fmt.up(s.uptime)}` : det && !det.installed ? 'Install the server to get started.' : 'Press the power button to launch your world.';
    refs.install.style.display = det && !det.installed ? 'block' : 'none';
    refs.instBtn.disabled = installing || !(det && det.source);
    refs.tipSrc.style.display = det && !det.source ? 'block' : 'none';
    const mode = t.mode || (run ? '...' : 'offline');
    refs.mode.textContent = { running: 'Running normally', frozen: 'Frozen', sprinting: 'Sprinting', lagging: 'Running, behind target', offline: 'Offline' }[mode] || mode;
    refs.mode.className = 'big ' + mode;
    refs.freeze.textContent = mode === 'frozen' ? 'Unfreeze world' : 'Freeze world';
    [refs.freeze, refs.stepBtn, refs.sprintBtn, refs.sprintStop, refs.rate, refs.amount].forEach((x) => (x.disabled = !run));
    refs.players.innerHTML = '';
    if (s.players.length) s.players.forEach((p) => refs.players.append(h('span', { class: 'chip' }, p)));
    else refs.players.append(h('span', { class: 'muted small' }, 'No one online'));
  }

  const tk = (c) => B.call('tick_cmd', { cmd: c }).catch(() => {});

  B.register({
    id: 'dashboard', title: 'Home', order: 0,
    icon: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/>',
    mount(root) {
      el = root;
      refs.power = h('button', { class: 'power', title: 'Start / stop', html: power, onclick: () => {
        const ph = B.stats.phase;
        if (ph === 'stopped') B.call('server_start').catch(() => {}); else if (ph === 'running') B.call('server_stop');
      } });
      refs.title = h('div', { class: 'big' }); refs.sub = h('div', { class: 'muted' });
      refs.instBtn = h('button', { class: 'btn primary', onclick: async () => { installing = true; refs.prog.parentElement.style.display = 'block'; render(); try { await B.call('install_server'); } catch (e) { installing = false; render(); } } }, 'Install server');
      refs.prog = h('i'); refs.progText = h('div', { class: 'muted small', style: 'margin-top:6px' }, '');
      refs.tipSrc = h('div', { class: 'small muted', style: 'margin-top:8px' }, 'No Bedrock server source found. Set it under Settings > Paths.');
      refs.install = h('div', { class: 'card', style: 'margin-bottom:14px;display:none' }, h('b', {}, 'Set up the Boreal server'), h('div', { class: 'muted', style: 'margin:4px 0 12px' }, 'Copies the Bedrock server into your Boreal instance and installs the Boreal tick plugin.'),
        h('div', { class: 'row' }, refs.instBtn), h('div', { class: 'bar', style: 'margin-top:12px;display:none' }, refs.prog), refs.progText, refs.tipSrc);
      refs.mode = h('div', { class: 'big' });
      refs.freeze = h('button', { class: 'btn ice', onclick: () => tk(B.stats.tick && B.stats.tick.mode === 'frozen' ? 'btick unfreeze' : 'btick freeze') }, 'Freeze world');
      refs.sprintStop = h('button', { class: 'btn', onclick: () => tk('btick sprint stop') }, 'Stop sprint');
      refs.rateVal = h('b', { style: 'color:var(--accent)' }, '20');
      refs.rate = h('input', { type: 'range', min: 1, max: 200, value: 20, oninput: () => (refs.rateVal.textContent = refs.rate.value), onchange: () => tk('btick rate ' + refs.rate.value) });
      refs.amount = h('input', { value: '20', placeholder: '20, 5s, 1d' });
      refs.stepBtn = h('button', { class: 'btn', onclick: () => tk('btick step ' + (refs.amount.value.trim() || '1')) }, 'Step');
      refs.sprintBtn = h('button', { class: 'btn', onclick: () => tk('btick sprint ' + (refs.amount.value.trim() || '1')) }, 'Sprint');
      refs.players = h('div', {});
      root.append(
        B.pageHeader(B.icons['Home'] || B.icons['Home'], 'Home', 'Launch, freeze and control your world.'),
        refs.install,
        h('div', { class: 'card hero', style: 'margin-bottom:14px' }, refs.power, h('div', {}, refs.title, refs.sub)),
        h('div', { class: 'grid g2' },
          h('div', { class: 'card' }, h('div', { class: 'muted small' }, 'WORLD STATE'), refs.mode,
            h('label', { class: 'f' }, 'Tick rate ', refs.rateVal, ' TPS'), refs.rate,
            h('div', { class: 'row', style: 'margin-top:12px' }, refs.freeze, refs.sprintStop),
            h('label', { class: 'f' }, 'Step / sprint amount'), h('div', { class: 'row' }, refs.amount, refs.stepBtn, refs.sprintBtn),
            h('div', { class: 'muted small', style: 'margin-top:10px' }, 'Freeze stops the world, not you. Walk, build, shoot: projectiles hang in the air until you unfreeze or step.')),
          h('div', { class: 'grid', style: 'grid-template-columns:1fr 1fr;align-content:start' },
            tile('Tick rate', 'tTps'), tile('ms per tick', 'tMs'), tile('CPU', 'tCpu'), tile('Memory', 'tMem'),
            h('div', { class: 'card', style: 'grid-column:1/3' }, h('div', { class: 'l muted small' }, 'PLAYERS'), refs.players)))
      );
      B.on('stats', (s) => {
        const set = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
        set('tTps', s.tick.rate ? B.fmt.n1(s.tick.rate) : '-'); set('tMs', s.tick.mspt != null && s.phase === 'running' ? B.fmt.n1(s.tick.mspt) : '-');
        set('tCpu', s.phase === 'stopped' ? '-' : B.fmt.n1(s.cpu) + '%'); set('tMem', s.phase === 'stopped' ? '-' : Math.round(s.mem_mb) + ' MB');
        if (s.tick.rate && document.activeElement !== refs.rate && s.tick.mode !== 'sprinting') { refs.rate.value = Math.min(200, s.tick.rate); refs.rateVal.textContent = Math.round(s.tick.rate); }
        render();
      });
      T_listen();
      render(); refreshDetect();
    },
    show() { refreshDetect(); },
  });

  function T_listen() {
    window.__TAURI__.event.listen('install-progress', (e) => {
      const p = e.payload, pct = Math.round((p.done / p.total) * 100);
      refs.prog.style.width = pct + '%'; refs.progText.textContent = p.finished ? (p.error ? 'Failed: ' + p.error : 'Done.') : `Copying ${p.file || ''}  (${pct}%)`;
      if (p.finished) { installing = false; if (!p.error) { B.toast('Server installed. Allowing network access...'); B.invoke('allow_firewall').catch(() => {}); } refreshDetect(); }
    });
  }
})();
