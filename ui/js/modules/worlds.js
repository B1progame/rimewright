(function () {
  const B = Boreal, h = B.h;
  let root, grid, data = { worlds: [], pending: [], selected: '' };

  const gm = { survival: 'Survival', creative: 'Creative', adventure: 'Adventure' };

  function card(w) {
    const sel = data.selected === w.folder || data.selected === w.name;
    const art = w.icon || B.worldArt(w.name + (w.seed || ''));
    return h('div', { class: 'card hover wcard' + (sel ? ' sel' : ''), onclick: () => choose(w) },
      h('div', { class: 'art-w' }, h('div', { class: 'art', style: `background-image:url(${art})` })),
      sel ? h('span', { class: 'badge sel' }, 'SELECTED') : w.kind === 'new' ? h('span', { class: 'badge' }, 'NEW') : null,
      h('div', { class: 'info' }, h('div', { class: 'nm' }, w.name),
        h('div', { class: 'muted small' }, w.kind === 'new' ? `${gm[w.gamemode] || ''}${w.seed ? '  -  seed ' + w.seed : '  -  random seed'}` : 'Last played ' + (w.modified ? new Date(w.modified * 1000).toLocaleDateString() : 'unknown'))));
  }

  async function choose(w) {
    await B.call('select_world', { name: w.folder }); B.cfg = await B.invoke('get_config');
    B.toast(`"${w.name}" will load on the next start.`); load();
  }

  async function load() {
    data = await B.invoke('list_worlds');
    grid.innerHTML = '';
    [...data.worlds, ...data.pending].forEach((w) => grid.append(card(w)));
    grid.append(h('div', { class: 'card hover wcard wnew', onclick: createModal }, h('div', { style: 'text-align:center' }, h('div', { style: 'font-size:34px;line-height:1' }, '+'), 'New world')));
    grid.append(h('div', { class: 'card hover wcard wnew', onclick: importModal }, h('div', { style: 'text-align:center' }, h('div', { style: 'font-size:28px;line-height:1.1' }, '⇩'), 'Import from Minecraft')));
  }

  function createModal() {
    const name = h('input', { placeholder: 'My new world', maxlength: 40 }), seed = h('input', { placeholder: 'Leave empty for random' });
    const mode = h('select', {}, ...Object.entries(gm).map(([k, v]) => h('option', { value: k }, v)));
    const diff = h('select', {}, ...['peaceful', 'easy', 'normal', 'hard'].map((d) => h('option', { value: d }, d[0].toUpperCase() + d.slice(1))));
    mode.value = 'creative'; diff.value = 'easy';
    const prev = h('div', { class: 'art-prev' });
    const upd = () => (prev.style.backgroundImage = `url(${B.worldArt((name.value || 'New world') + seed.value)})`);
    name.oninput = seed.oninput = upd; upd();
    B.modal('New world', h('div', {}, prev, h('label', { class: 'f' }, 'Name'), name, h('label', { class: 'f' }, 'Seed'), seed,
      h('div', { class: 'row' }, h('div', {}, h('label', { class: 'f' }, 'Game mode'), mode), h('div', {}, h('label', { class: 'f' }, 'Difficulty'), diff)),
      h('div', { class: 'muted small', style: 'margin-top:12px' }, 'The world is generated the first time you start the server with it selected.')),
      [{ label: 'Cancel', fn: (c) => c() }, { label: 'Create world', cls: 'primary', fn: async (c) => {
        try { const w = await B.invoke('create_world', { name: name.value, seed: seed.value, gamemode: mode.value, difficulty: diff.value }); await B.invoke('select_world', { name: w.name }); B.cfg = await B.invoke('get_config'); c(); B.toast('World created and selected.'); load(); }
        catch (e) { B.toast(String(e), true); } } }]);
  }

  async function importModal() {
    const list = h('div', { style: 'margin-top:10px;max-height:52vh;overflow:auto' }, h('div', { class: 'empty' }, 'Scanning every Minecraft account on this PC...'));
    const search = h('input', { placeholder: 'Search worlds...' });
    B.modal('Import from Minecraft', h('div', {}, h('div', { class: 'muted small' }, 'Worlds from all accounts and editions found on this PC. Importing makes a copy; your original is never touched.'), search, list), [{ label: 'Close', fn: (c) => c() }]);
    const found = await B.invoke('scan_bedrock_worlds');
    const draw = () => {
      const q = search.value.toLowerCase();
      list.innerHTML = '';
      const groups = {};
      found.filter((w) => !q || w.name.toLowerCase().includes(q)).forEach((w) => { (groups[w.product + '  /  ' + w.account] = groups[w.product + '  /  ' + w.account] || []).push(w); });
      const keys = Object.keys(groups);
      if (!keys.length) list.append(h('div', { class: 'empty' }, found.length ? 'No world matches your search.' : 'No Minecraft Bedrock worlds were found.'));
      keys.forEach((k) => {
        list.append(h('div', { class: 'muted small', style: 'font-weight:700;letter-spacing:.8px;margin:12px 0 6px' }, k.toUpperCase() + '  (' + groups[k].length + ')'));
        groups[k].forEach((w) => list.append(h('div', { class: 'card plug', style: 'padding:10px 14px;margin-bottom:8px' },
          h('div', { class: 'ic', style: `background-image:url(${w.icon || B.worldArt(w.name)});background-size:cover;color:transparent` }, '.'),
          h('div', { class: 'grow' }, h('div', { class: 'nm' }, w.name), h('div', { class: 'muted small' }, new Date(w.modified * 1000).toLocaleDateString())),
          h('button', { class: 'btn fit primary', onclick: async (e) => { e.target.disabled = true; try { const n = await B.invoke('import_world', { path: w.path }); B.toast(`Imported as "${n}".`); load(); } catch (er) { B.toast(String(er), true); e.target.disabled = false; } } }, 'Import'))));
      });
    };
    search.oninput = draw; draw();
  }

  B.register({
    id: 'worlds', title: 'Worlds', order: 1,
    icon: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.6 3.6 5.4 3.6 8.5s-1 5.9-3.6 8.5c-2.6-2.6-3.6-5.4-3.6-8.5s1-5.9 3.6-8.5z"/>',
    mount(r) {
      root = r; grid = h('div', { class: 'grid gauto' });
      r.append(B.pageHeader(B.icons['Worlds'] || B.icons['Home'], 'Worlds', 'Pick the world to play, create a new one or bring in a world from Minecraft.'), grid,
        h('div', { style: 'margin-top:14px' }, h('button', { class: 'btn', onclick: async () => { const d = await B.invoke('detect'); B.invoke('open_path', { path: d.instance + '\\worlds' }); } }, 'Open worlds folder')));
      load();
    },
    show() { load(); },
  });
})();
