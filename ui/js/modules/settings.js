(function () {
  const B = Boreal, h = B.h;
  const accents = ['#5eead4', '#7c9cff', '#c084fc', '#f472b6', '#fb923c', '#a3e635', '#38bdf8', '#f87171'];
  let draft = null, saveTimer = null;

  const field = (label, el) => h('div', {}, h('label', { class: 'f' }, label), el);
  const toggle = (label, key, hint) => {
    const cb = h('input', { type: 'checkbox' }); cb.checked = !!draft[key]; cb.onchange = () => { draft[key] = cb.checked; changed(); };
    return h('label', { class: 'switch' }, h('div', {}, h('div', {}, label), hint ? h('div', { class: 'muted small' }, hint) : null), cb, h('span', { class: 'tg' }));
  };
  const text = (key, ph) => { const i = h('input', { value: draft[key] ?? '', placeholder: ph || '' }); i.oninput = () => { draft[key] = i.value; changed(); }; return i; };
  const num = (key, min, max) => { const i = h('input', { type: 'number', value: draft[key], min, max }); i.oninput = () => { draft[key] = +i.value; changed(); }; return i; };
  const sel = (key, opts) => { const s = h('select', {}, ...opts.map(([v, t]) => h('option', { value: v }, t))); s.value = draft[key]; s.onchange = () => { draft[key] = typeof draft[key] === 'boolean' ? s.value === '1' : s.value; changed(); }; return s; };
  const pathRow = (key, label, dir) => {
    const i = text(key);
    return field(label, h('div', { class: 'row' }, i, h('button', { class: 'btn fit', onclick: async () => {
      const r = await window.__TAURI__.dialog.open(dir ? { directory: true } : { filters: [{ name: 'Program', extensions: ['exe'] }] });
      if (r) { i.value = r; draft[key] = r; changed(); } } }, 'Browse')));
  };

  function changed() {
    B.applyAppearance({ ...draft, panel: draft.panel_opacity });
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try { await B.invoke('save_config', { cfg: { ...draft } }); B.cfg = draft; B.emit('cfg', draft); } catch (e) { B.toast(String(e), true); }
    }, 350);
  }

  function build(root) {
    root.innerHTML = '';
    draft = { ...B.cfg, panel_opacity: +(localStorage.getItem('panelOpacity') || 0.74) };
    const sw = h('div', { class: 'swatches' }, ...accents.map((c) => h('div', { class: 'sw' + (c === draft.accent ? ' on' : ''), style: `background:${c}`, onclick: (e) => { draft.accent = c; sw.querySelectorAll('.sw').forEach((x) => x.classList.remove('on')); e.target.classList.add('on'); changed(); } })));
    const mat = h('div', { class: 'seg' }, ...[['acrylic', 'Acrylic'], ['mica', 'Mica'], ['tabbed', 'Mica Alt'], ['none', 'Solid']].map(([v, t]) => h('button', { class: draft.material === v ? 'on' : '', onclick: (e) => { draft.material = v; mat.querySelectorAll('button').forEach((x) => x.classList.remove('on')); e.target.classList.add('on'); changed(); } }, t)));
    const tint = h('input', { type: 'range', min: 0, max: 220, value: draft.tint, oninput: () => { draft.tint = +tint.value; changed(); } });
    const pan = h('input', { type: 'range', min: 30, max: 95, value: Math.round(draft.panel_opacity * 100), oninput: () => { draft.panel_opacity = pan.value / 100; localStorage.setItem('panelOpacity', draft.panel_opacity); changed(); } });
    root.append(B.pageHeader(B.icons['Settings'] || B.icons['Home'], 'Settings', 'Changes save automatically.'),
      h('div', { class: 'grid g2' },
        h('div', { class: 'card' }, h('b', {}, 'Appearance'), h('label', { class: 'f' }, 'Window material (see-through)'), mat,
          h('div', { class: 'muted small', style: 'margin-top:6px' }, 'Acrylic blurs your wallpaper and the apps behind the window. Mica tints with your wallpaper colour.'),
          h('label', { class: 'f' }, 'Acrylic tint strength'), tint, h('label', { class: 'f' }, 'Panel opacity (lower = more see-through)'), pan,
          h('label', { class: 'f' }, 'Accent colour'), sw, toggle('Animations', 'animations', 'Aurora background and motion effects'), toggle('Check for updates on startup', 'auto_update_check', 'Looks at GitHub once at startup. Nothing is installed without your click')),
        h('div', { class: 'card' }, h('b', {}, 'Server'), h('div', { class: 'row' }, field('Port', num('port', 1024, 65000)), field('Max players', num('max_players', 1, 200))),
          h('div', { class: 'row' }, field('Game mode', sel('gamemode', [['survival', 'Survival'], ['creative', 'Creative'], ['adventure', 'Adventure']])), field('Difficulty', sel('difficulty', [['peaceful', 'Peaceful'], ['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']]))),
          field('View distance', num('view_distance', 4, 32)), toggle('Xbox sign-in required', 'online_mode', 'Turn off for offline LAN play'), toggle('Allow list', 'allow_list'), toggle('Stop the server when closing the app', 'stop_on_exit'),
          h('label', { class: 'switch' }, h('div', {}, h('div', {}, 'Tick rate also changes my own speed'), h('div', { class: 'muted small' }, 'Off = your walking and flying stay normal at any tick rate')),
            (() => { const cb = h('input', { type: 'checkbox' }); cb.checked = draft.tick_affects_player !== false; cb.onchange = () => { draft.tick_affects_player = cb.checked; changed(); B.invoke('server_send', { cmd: 'btick playerscale ' + (cb.checked ? 'on' : 'off') }).catch(() => {}); }; return cb; })(), h('span', { class: 'tg' })))),
      h('div', { class: 'card', style: 'margin-top:14px' }, h('b', {}, 'Paths'), pathRow('endstone_exe', 'Endstone launcher (endstone.exe)', false), pathRow('server_source', 'Bedrock server source folder', true), pathRow('instance_dir', 'Boreal instance folder (empty = app data)', true),
        h('div', { class: 'muted small', style: 'margin-top:8px' }, 'Path changes apply to the next install or start.'), pathRow('mods_dir', 'Mods folder', true)),
      h('div', { class: 'card', style: 'margin-top:14px' }, h('b', {}, 'Network'), h('div', { class: 'muted small', style: 'margin:4px 0 12px' }, 'Adds Windows Firewall rules for private and public networks so friends can join and Windows stops asking every time. You see one Windows permission prompt.'),
        h('button', { class: 'btn primary', onclick: () => B.call('allow_firewall', {}, 'Approve the Windows prompt to finish.') }, 'Allow network access')));
  }

  B.register({
    id: 'settings', title: 'Settings', order: 90, bottom: true,
    icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 14.5a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    mount(root) { build(root); },
    show() {},
  });
})();
