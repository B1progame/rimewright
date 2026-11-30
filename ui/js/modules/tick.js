// Boreal's own page (opened from Pages): freeze, step, sprint, rate and Boreal's settings.
(function () {
  const B = Boreal, h = B.h;
  let refs = {};
  const tk = (c) => B.call('tick_cmd', { cmd: c }).catch(() => {});

  function render() {
    const s = B.stats, run = s.phase === 'running', t = s.tick || {}, mode = t.mode || (run ? '...' : 'offline');
    refs.mode.textContent = { running: 'Running normally', frozen: 'Frozen', sprinting: 'Sprinting', lagging: 'Running, behind target', offline: 'Server offline' }[mode] || mode;
    refs.mode.className = 'big ' + mode;
    refs.freeze.textContent = mode === 'frozen' ? 'Unfreeze world' : 'Freeze world';
    [refs.freeze, refs.stepBtn, refs.sprintBtn, refs.sprintStop, refs.rate, refs.amount].forEach((x) => (x.disabled = !run));
    if (t.rate && document.activeElement !== refs.rate && mode !== 'sprinting') { refs.rate.value = Math.min(200, t.rate); refs.rateVal.textContent = Math.round(t.rate); }
  }

  B.register({
    id: 'tick', title: 'Boreal', order: 91, hidden: true,
    icon: '<path d="M13 3 5 13h6l-1 8 8-10h-6z"/>',
    mount(root) {
      refs.mode = h('div', { class: 'big' });
      refs.freeze = h('button', { class: 'btn ice', onclick: () => tk(B.stats.tick && B.stats.tick.mode === 'frozen' ? 'btick unfreeze' : 'btick freeze') }, 'Freeze world');
      refs.sprintStop = h('button', { class: 'btn', onclick: () => tk('btick sprint stop') }, 'Stop sprint');
      refs.rateVal = h('b', { style: 'color:var(--accent)' }, '20');
      refs.rate = h('input', { type: 'range', min: 1, max: 200, value: 20, oninput: () => (refs.rateVal.textContent = refs.rate.value), onchange: () => tk('btick rate ' + refs.rate.value) });
      refs.amount = h('input', { value: '20', placeholder: '20, 5s, 1d' });
      refs.stepBtn = h('button', { class: 'btn', onclick: () => tk('btick step ' + (refs.amount.value.trim() || '1')) }, 'Step');
      refs.sprintBtn = h('button', { class: 'btn', onclick: () => tk('btick sprint ' + (refs.amount.value.trim() || '1')) }, 'Sprint');
      const cb = h('input', { type: 'checkbox' }); cb.checked = !B.cfg || B.cfg.tick_affects_player !== false;
      cb.onchange = async () => {
        B.cfg.tick_affects_player = cb.checked;
        try { await B.invoke('save_config', { cfg: { ...B.cfg } }); } catch (e) { B.toast(String(e), true); }
        B.invoke('server_send', { cmd: 'btick playerscale ' + (cb.checked ? 'on' : 'off') }).catch(() => {});
      };
      root.append(
        h('div', { class: 'row', style: 'gap:14px;margin-bottom:14px;align-items:center' }, h('button', { class: 'btn fit', onclick: () => B.go('pages') }, '← Pages'),
          h('div', { class: 'grow' }, h('h2', { style: 'margin:0' }, 'Boreal'), h('div', { class: 'muted' }, 'Java-style tick control: the world stops, you do not.')),
          h('button', { class: 'btn fit', onclick: () => B.openDetails({ title: 'Boreal', subtitle: 'Java-style tick control', repo: 'B1progame/boreal', from: 'tick', text: '## Commands\n- `/btick freeze` and `/btick unfreeze`\n- `/btick step <ticks>`\n- `/btick sprint <ticks>`\n- `/btick rate <tps>`\n- `/btick playerscale on|off`' }) }, 'Details')),
        h('div', { class: 'grid g2' },
          h('div', { class: 'card' }, h('div', { class: 'muted small' }, 'WORLD STATE'), refs.mode,
            h('label', { class: 'f' }, 'Tick rate ', refs.rateVal, ' TPS'), refs.rate,
            h('div', { class: 'row', style: 'margin-top:12px' }, refs.freeze, refs.sprintStop),
            h('label', { class: 'f' }, 'Step / sprint amount'), h('div', { class: 'row' }, refs.amount, refs.stepBtn, refs.sprintBtn),
            h('div', { class: 'muted small', style: 'margin-top:10px' }, 'Freeze stops the world, not you. Walk, build, shoot: projectiles hang in the air until you unfreeze or step.')),
          h('div', { class: 'card' }, h('b', {}, 'Boreal settings'), h('div', { class: 'muted small', style: 'margin:4px 0 14px' }, 'These belong to the Boreal plugin and apply right away.'),
            h('label', { class: 'switch' }, h('div', {}, h('div', {}, 'Tick rate also changes my own speed'), h('div', { class: 'muted small' }, 'Off = your walking and flying stay normal at any tick rate')), cb, h('span', { class: 'tg' })))));
      B.on('stats', render); render();
    },
    show() { render(); },
  });
})();
