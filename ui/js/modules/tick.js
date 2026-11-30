// Boreal's own page (opened from Pages): every /btick feature, live numbers and Boreal's settings.
(function () {
  const B = Boreal, h = B.h;
  let refs = {}, tiles = {};
  const tk = (c) => B.call('tick_cmd', { cmd: c }).catch(() => {});

  const spark = (vals, max) => {
    const w = 240, ht = 46, n = Math.max(2, vals.length), m = max || Math.max(1, ...vals);
    const pts = vals.map((v, i) => `${(i / (n - 1)) * w},${ht - 3 - Math.min(1, v / m) * (ht - 6)}`);
    if (pts.length < 2) return '';
    return `<svg viewBox="0 0 ${w} ${ht}" preserveAspectRatio="none"><polygon points="0,${ht} ${pts.join(' ')} ${w},${ht}" class="fill"/><polyline points="${pts.join(' ')}" class="line"/></svg>`;
  };
  const tile = (key, label) => { const v = h('div', { class: 'v' }, '-'); tiles[key] = v; return h('div', { class: 'card tile' }, h('div', { class: 'l' }, label), v); };
  const chips = (list, fn) => h('div', { class: 'modes' }, ...list.map(([label, cmd]) => h('button', { class: 'btn cmd', onclick: () => fn(cmd) }, label)));
  const sw = (label, sub, checked, onchange) => { const cb = h('input', { type: 'checkbox' }); cb.checked = checked; cb.onchange = () => onchange(cb.checked); return h('label', { class: 'switch' }, h('div', {}, h('div', {}, label), h('div', { class: 'muted small' }, sub)), cb, h('span', { class: 'tg' })); };

  function render() {
    const s = B.stats, run = s.phase === 'running', t = s.tick || {}, mode = t.mode || (run ? '...' : 'offline');
    refs.mode.textContent = { running: 'Running normally', frozen: 'Frozen', sprinting: 'Sprinting', lagging: 'Running, behind target', offline: 'Server offline' }[mode] || mode;
    refs.mode.className = 'big ' + mode;
    refs.freeze.textContent = mode === 'frozen' ? 'Unfreeze world' : 'Freeze world';
    refs.page.classList.toggle('offline', !run);
    refs.page.querySelectorAll('button.cmd, input.cmd').forEach((x) => (x.disabled = !run));
    if (t.rate && document.activeElement !== refs.rate && mode !== 'sprinting') { refs.rate.value = Math.min(200, t.rate); refs.rateVal.textContent = Math.round(t.rate); }
    tiles.rate.textContent = t.rate && run ? B.fmt.n1(t.rate) + ' TPS' : '-';
    tiles.mspt.textContent = run && t.mspt != null ? B.fmt.n1(t.mspt) + ' ms' : '-';
    tiles.p95.textContent = run && t.p95 ? B.fmt.n1(t.p95) + ' ms' : '-';
    tiles.p99.textContent = run && t.p99 ? B.fmt.n1(t.p99) + ' ms' : '-';
    refs.graph.innerHTML = spark(B.hist.mspt, 50);
  }

  function drawLog() {
    refs.out.innerHTML = '';
    const lines = B.logs.filter((l) => l.k === 'cmd' || /btick|tick|frozen|sprint|step/i.test(String(l.t))).slice(-8);
    if (!lines.length) refs.out.append(h('div', { class: 'muted small' }, 'Answers from Boreal show up here.'));
    lines.forEach((l) => refs.out.append(h('div', { class: 'k-' + (l.k || 'info') }, String(l.t).slice(0, 160))));
  }

  B.register({
    id: 'tick', title: 'Boreal', order: 91, hidden: true,
    icon: '<path d="M13 3 5 13h6l-1 8 8-10h-6z"/>',
    mount(root) {
      refs.page = root;
      refs.mode = h('div', { class: 'big' });
      refs.freeze = h('button', { class: 'btn ice cmd', onclick: () => tk(B.stats.tick && B.stats.tick.mode === 'frozen' ? 'btick unfreeze' : 'btick freeze') }, 'Freeze world');
      refs.rateVal = h('b', { style: 'color:var(--accent)' }, '20');
      refs.rate = h('input', { class: 'cmd', type: 'range', min: 1, max: 200, value: 20, oninput: () => (refs.rateVal.textContent = refs.rate.value), onchange: () => tk('btick rate ' + refs.rate.value) });
      refs.amount = h('input', { class: 'cmd', value: '20', placeholder: '20, 5s, 1d' });
      refs.custom = h('input', { class: 'cmd', placeholder: 'btick ... (any Boreal command)', onkeydown: (e) => { if (e.key === 'Enter' && refs.custom.value.trim()) { tk(refs.custom.value.trim().replace(/^\//, '')); refs.custom.value = ''; } } });
      refs.graph = h('div', { class: 'sp bigsp' }); refs.out = h('div', { class: 'minilog' });
      const cbtn = (label, cmd, cls) => h('button', { class: 'btn cmd ' + (cls || ''), onclick: () => tk(cmd) }, label);
      root.append(
        h('div', { class: 'row', style: 'gap:14px;margin-bottom:14px;align-items:center' }, h('button', { class: 'btn fit', onclick: () => B.go('pages') }, '← Pages'),
          h('div', { class: 'grow' }, h('h2', { style: 'margin:0' }, 'Boreal'), h('div', { class: 'muted' }, 'Java-style tick control: the world stops, you do not.')),
          h('button', { class: 'btn fit', onclick: () => B.openDetails({ title: 'Boreal', subtitle: 'Java-style tick control', repo: 'B1progame/boreal', from: 'tick', text: '## Commands\n- `/btick freeze` and `/btick unfreeze`\n- `/btick step <time>`\n- `/btick sprint <time>` and `/btick sprint stop`\n- `/btick rate <tps>`\n- `/btick query`\n- `/btick bossbar on|off`\n- `/btick playerscale on|off`\n\n`time` accepts ticks, `s` (20 ticks) and `d` (24000 ticks).' }) }, 'Details')),
        h('div', { class: 'grid g4', style: 'margin-bottom:14px' }, tile('rate', 'Tick rate'), tile('mspt', 'Time per tick'), tile('p95', 'Slowest 5% (P95)'), tile('p99', 'Slowest 1% (P99)')),
        h('div', { class: 'grid g2', style: 'margin-bottom:14px' },
          h('div', { class: 'card' }, h('div', { class: 'muted small' }, 'WORLD STATE'), refs.mode,
            h('div', { class: 'row', style: 'margin-top:12px' }, refs.freeze, cbtn('Stop sprint', 'btick sprint stop'), cbtn('Ask Boreal (query)', 'btick query')),
            h('label', { class: 'f' }, 'Tick rate ', refs.rateVal, ' TPS'), refs.rate,
            chips([['1', 1], ['5', 5], ['10', 10], ['20 (normal)', 20], ['40', 40], ['100', 100]], (r) => tk('btick rate ' + r)),
            h('div', { class: 'muted small', style: 'margin-top:12px' }, 'Time per tick (last 2 minutes)'), refs.graph),
          h('div', { class: 'card' }, h('div', { class: 'muted small' }, 'STEP AND SPRINT'),
            h('label', { class: 'f' }, 'Amount (ticks, 5s, 1d)'), h('div', { class: 'row' }, refs.amount, cbtn('Step', '', 'x1'), cbtn('Sprint', '', 'x2')),
            h('label', { class: 'f' }, 'Step quickly'), chips([['1 tick', 'btick step 1'], ['5', 'btick step 5'], ['20 (1 s)', 'btick step 20'], ['100', 'btick step 100']], tk),
            h('label', { class: 'f' }, 'Sprint quickly'), chips([['100', 'btick sprint 100'], ['1000', 'btick sprint 1000'], ['1 minute', 'btick sprint 60s'], ['1 hour', 'btick sprint 3600s']], tk),
            h('div', { class: 'muted small', style: 'margin-top:12px' }, 'Step runs exactly that many ticks while frozen. Sprint runs them as fast as possible, then goes back.'))),
        h('div', { class: 'grid g2' },
          h('div', { class: 'card' }, h('b', {}, 'Boreal settings'), h('div', { class: 'muted small', style: 'margin:4px 0 14px' }, 'These belong to the Boreal plugin and apply right away.'),
            sw('Tick rate also changes my own speed', 'Off = your walking and flying stay normal at any tick rate', !B.cfg || B.cfg.tick_affects_player !== false, async (v) => {
              B.cfg.tick_affects_player = v;
              try { await B.invoke('save_config', { cfg: { ...B.cfg } }); } catch (e) { B.toast(String(e), true); }
              B.invoke('server_send', { cmd: 'btick playerscale ' + (v ? 'on' : 'off') }).catch(() => {});
            }),
            h('div', { style: 'height:12px' }),
            sw('Progress bar for step and sprint', 'Shows a boss bar while a step or sprint runs', true, (v) => tk('btick bossbar ' + (v ? 'on' : 'off'))),
            h('div', { class: 'muted small', style: 'margin-top:10px' }, 'The progress bar switch sends the command now; Boreal keeps its own saved value.')),
          h('div', { class: 'card' }, h('b', {}, 'Command line'), h('div', { class: 'muted small', style: 'margin:4px 0 10px' }, 'Run any /btick command. Press Enter.'), refs.custom,
            h('div', { class: 'muted small', style: 'margin:14px 0 6px' }, 'RECENT ANSWERS'), refs.out)));
      // Step / Sprint use the amount box
      const [stepB, sprintB] = [...root.querySelectorAll('button.x1, button.x2')];
      stepB.onclick = () => tk('btick step ' + (refs.amount.value.trim() || '1'));
      sprintB.onclick = () => tk('btick sprint ' + (refs.amount.value.trim() || '1'));
      B.on('stats', render); B.on('log', drawLog); render(); drawLog();
    },
    show() { render(); drawLog(); },
  });
})();
