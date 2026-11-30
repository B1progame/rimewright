// Mods page: Studio mods (folders with mod.json, may ship a plugin and a live page) and Minecraft packs (.mcpack / .mcaddon / .zip).
(function () {
  const B = Boreal, h = B.h;
  let tab = 'studio', body, tabs, drop;

  const toggle = (checked, fn) => {
    const cb = h('input', { type: 'checkbox' }); cb.checked = checked; cb.onchange = () => fn(cb.checked, cb);
    return h('label', { class: 'switch', style: 'padding:0' }, cb, h('span', { class: 'tg' }));
  };

  async function studio() {
    const d = await B.invoke('list_studio_mods');
    body.innerHTML = '';
    body.append(h('div', { class: 'muted small', style: 'margin-bottom:12px' }, 'Mods folder: ' + d.dir));
    if (!d.items.length) body.append(h('div', { class: 'card empty' }, 'No mods yet. Import a mod below, or ask your AI assistant to build one with the Rimewright MCP server (see About).'));
    d.items.forEach((m) => body.append(h('div', { class: 'card plug hover', style: 'margin-bottom:10px' },
      h('div', { class: 'ic' }, (m.name || m.id)[0].toUpperCase()),
      h('div', { class: 'grow' }, h('div', { class: 'nm' }, (m.name || m.id) + '  ', h('span', { class: 'muted small' }, 'v' + (m.version || '?') + (m.author ? ' by ' + m.author : ''))),
        h('div', { class: 'muted small' }, m.description || 'No description'),
        h('div', { style: 'margin-top:4px' }, m.plugin ? h('span', { class: 'chip' }, m.installed ? 'plugin installed' : 'plugin: ' + m.plugin) : null, m.page ? h('span', { class: 'chip' }, 'live page') : null, ...(m.permissions || []).map((p) => h('span', { class: 'chip', style: 'background:rgba(255,255,255,.07);color:var(--mut)' }, p)))),
      h('button', { class: 'btn fit', onclick: () => B.openDetails({ modId: m.id, from: 'mods' }) }, 'Details'),
      toggle(m.enabled, async (on, cb) => {
        try { await B.invoke('set_studio_mod_enabled', { id: m.id, enabled: on }); B.toast(on ? `${m.name || m.id} enabled. Restart the server to load its plugin.` : `${m.name || m.id} disabled.`); B.emit('modschanged'); }
        catch (e) { cb.checked = !on; B.toast(String(e), true); }
      }))));
  }

  async function packs() {
    const d = await B.invoke('list_packs');
    body.innerHTML = '';
    body.append(h('div', { class: 'muted small', style: 'margin-bottom:12px' }, `Packs are switched on or off for the selected world: ${d.world}`));
    if (!d.items.length) body.append(h('div', { class: 'card empty' }, 'No packs imported yet. Drop a .mcpack, .mcaddon or .zip below.'));
    d.items.forEach((p) => body.append(h('div', { class: 'card plug hover', style: 'margin-bottom:10px' },
      h('div', { class: 'ic' }, p.kind === 'behavior' ? 'BP' : 'RP'),
      h('div', { class: 'grow' }, h('div', { class: 'nm' }, p.name), h('div', { class: 'muted small' }, `${p.kind === 'behavior' ? 'Behavior pack' : 'Resource pack'}  -  v${p.version.join('.')}`)),
      toggle(p.enabled, async (on, cb) => { try { await B.invoke('set_pack_enabled', { uuid: p.uuid, enabled: on }); B.toast(on ? 'Pack enabled for this world. Restart the server to apply.' : 'Pack disabled.'); } catch (e) { cb.checked = !on; B.toast(String(e), true); } }),
      h('button', { class: 'btn fit danger', onclick: async () => { await B.call('remove_pack', { uuid: p.uuid }, 'Moved aside (not deleted).'); packs(); } }, 'Remove'))));
  }

  function newMod() {
    const name = h('input', { placeholder: 'World Map' }), id = h('input', { placeholder: 'world-map' }), desc = h('input', { placeholder: 'What does it do?' });
    const kind = h('select', {}, h('option', { value: 'both' }, 'Plugin + live page'), h('option', { value: 'plugin' }, 'Plugin only'), h('option', { value: 'page' }, 'Live page only'));
    name.oninput = () => { if (!id.dataset.touched) id.value = name.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/^[^a-z]+/, ''); };
    id.oninput = () => { id.dataset.touched = '1'; };
    B.modal('New mod', h('div', {}, h('label', { class: 'f' }, 'Name'), name, h('label', { class: 'f' }, 'Id (folder name)'), id, h('label', { class: 'f' }, 'Description'), desc, h('label', { class: 'f' }, 'Type'), kind,
      h('div', { class: 'muted small', style: 'margin-top:12px' }, 'Creates a ready-to-build Endstone mod in your mods folder. Build it with build.ps1 or ask your AI assistant.')),
      [{ label: 'Cancel', fn: (c) => c() }, { label: 'Create', cls: 'primary', fn: async (c) => {
        try { const dir = await B.invoke('create_studio_mod', { id: id.value, name: name.value, description: desc.value, kind: kind.value }); c(); B.toast('Mod created.'); B.invoke('open_path', { path: dir }); refresh(); }
        catch (e) { B.toast(String(e), true); } } }]);
  }

  async function importFromMinecraft() {
    const list = h('div', { style: 'margin-top:10px;max-height:52vh;overflow:auto' }, h('div', { class: 'empty' }, 'Scanning every Minecraft account on this PC...'));
    const search = h('input', { placeholder: 'Search packs...' });
    B.modal('Import packs from Minecraft', h('div', {}, h('div', { class: 'muted small' }, 'Behavior and resource packs installed in Minecraft (all accounts and editions). Importing copies the pack into your server instance; the original stays where it is.'), search, list), [{ label: 'Close', fn: (c) => c() }]);
    const found = await B.invoke('scan_bedrock_packs');
    const draw = () => {
      const q = search.value.toLowerCase();
      list.innerHTML = '';
      const groups = {};
      found.filter((p) => !q || p.name.toLowerCase().includes(q)).forEach((p) => { (groups[p.product + '  /  ' + p.account] = groups[p.product + '  /  ' + p.account] || []).push(p); });
      const keys = Object.keys(groups);
      if (!keys.length) list.append(h('div', { class: 'empty' }, found.length ? 'No pack matches your search.' : 'No installed packs were found.'));
      keys.forEach((k) => {
        list.append(h('div', { class: 'muted small', style: 'font-weight:700;letter-spacing:.8px;margin:12px 0 6px' }, k.toUpperCase() + '  (' + groups[k].length + ')'));
        groups[k].forEach((p) => list.append(h('div', { class: 'card plug', style: 'padding:10px 14px;margin-bottom:8px' },
          h('div', { class: 'ic' }, p.kind === 'behavior' ? 'BP' : 'RP'),
          h('div', { class: 'grow' }, h('div', { class: 'nm' }, p.name), h('div', { class: 'muted small' }, (p.kind === 'behavior' ? 'Behavior pack' : 'Resource pack') + (p.dev ? ' (development)' : '') + '  -  v' + p.version.join('.'))),
          h('button', { class: 'btn fit primary', onclick: async (e) => { e.target.disabled = true; try { const n = await B.invoke('import_pack', { path: p.path }); B.toast('Imported: ' + n.join(', ')); refresh(); } catch (er) { B.toast(String(er), true); e.target.disabled = false; } } }, 'Import'))));
      });
    };
    search.oninput = draw; draw();
  }

  const refresh = () => (tab === 'studio' ? studio() : packs());

  async function importFiles(paths) {
    for (const p of paths) {
      try {
        if (tab === 'studio') { const n = await B.invoke('import_studio_mod', { path: p }); B.toast(`Imported ${n}.`); B.emit('modschanged'); }
        else { const n = await B.invoke('import_pack', { path: p }); B.toast(`Imported: ${n.join(', ')}`); }
      } catch (e) { B.toast(String(e), true); }
    }
    refresh();
  }

  B.register({
    id: 'mods', title: 'Mods', order: 2,
    icon: '<path d="M12 3 3.5 7.5v9L12 21l8.5-4.5v-9L12 3z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/>',
    mount(root) {
      body = h('div', {});
      tabs = h('div', { class: 'tabs' }, ...[['studio', 'Studio mods'], ['packs', 'Packs (.mcpack)']].map(([k, t]) => h('button', { class: k === tab ? 'on' : '', onclick: (e) => { tab = k; [...tabs.children].forEach((x) => x.classList.remove('on')); e.target.classList.add('on'); dropText(); refresh(); } }, t)));
      const dropT = h('div', {});
      const dropText = () => { dropT.textContent = tab === 'studio' ? 'Drop a mod folder or .zip with a mod.json' : 'Drop .mcpack, .mcaddon or .zip packs'; };
      dropText();
      drop = h('div', { class: 'drop', style: 'margin-top:16px' }, h('div', { style: 'font-size:26px' }, '⇩'), dropT, h('div', { class: 'small', style: 'margin:6px 0 12px' }, 'or'),
        h('div', { class: 'row', style: 'justify-content:center' }, h('button', { class: 'btn primary fit', onclick: async () => {
          const sel = await window.__TAURI__.dialog.open({ multiple: true, filters: tab === 'studio' ? [{ name: 'Mod archive', extensions: ['zip'] }] : [{ name: 'Minecraft packs', extensions: ['mcpack', 'mcaddon', 'zip'] }] });
          if (sel) importFiles(Array.isArray(sel) ? sel : [sel]);
        } }, 'Choose files...'), h('button', { class: 'btn fit', onclick: async () => { const sel = await window.__TAURI__.dialog.open({ directory: true }); if (sel) importFiles([sel]); } }, 'Choose folder...'), h('button', { class: 'btn fit', onclick: importFromMinecraft }, 'Import from Minecraft...')));
      root.append(B.pageHeader('<path d="M12 3 3.5 7.5v9L12 21l8.5-4.5v-9L12 3z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/>', 'Mods', 'Studio mods with live pages, plus Minecraft behavior and resource packs.',
        [h('button', { class: 'btn primary', onclick: newMod }, 'New mod'), h('button', { class: 'btn', onclick: async () => B.invoke('open_path', { path: await B.invoke('mods_dir_path') }) }, 'Open mods folder')]), tabs, body, drop);
      const T = window.__TAURI__.event;
      T.listen('tauri://drag-over', () => drop.classList.add('over'));
      T.listen('tauri://drag-leave', () => drop.classList.remove('over'));
      T.listen('tauri://drag-drop', (e) => { drop.classList.remove('over'); if (document.querySelector('#page-mods.on')) importFiles(e.payload.paths || []); });
      refresh();
    },
    show() { refresh(); },
  });
})();
