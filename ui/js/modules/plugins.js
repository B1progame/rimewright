(function () {
  const B = Boreal, h = B.h;
  let list, drop, dirLabel;

  async function load() {
    const d = await B.invoke('list_plugins');
    dirLabel.textContent = d.dir;
    list.innerHTML = '';
    if (!d.items.length) list.append(h('div', { class: 'empty' }, 'No plugins installed yet. Install the server first, or import a plugin below.'));
    const setOn = async (p, on, cb) => {
      try { await B.invoke('set_plugin_enabled', { name: p.name, enabled: on }); B.toast(`${p.builtin ? 'Boreal' : p.name} ${on ? 'enabled' : 'disabled'}. ${B.stats.phase === 'running' ? 'Restart the server to apply.' : 'It applies when the server starts.'}`); load(); }
      catch (e) { cb.checked = !on; B.toast(String(e), true); }
    };
    const sorted = [...d.items].sort((a, b) => (b.builtin - a.builtin) || a.name.localeCompare(b.name));
    sorted.forEach((p) => {
      const cb = h('input', { type: 'checkbox' }); cb.checked = p.enabled; cb.onchange = () => setOn(p, cb.checked, cb);
      const tog = h('label', { class: 'switch', title: p.enabled ? 'Enabled: click to disable' : 'Disabled: click to enable', style: 'flex:none' }, cb, h('span', { class: 'tg' }));
      list.append(h('div', { class: 'card plug hover' + (p.enabled ? '' : ' plugoff') },
        p.builtin ? h('div', { class: 'ic', style: 'padding:0;background:none', html: '<img src="img/boreal.png" style="width:100%;height:100%;border-radius:12px" alt="">' }) : h('div', { class: 'ic' }, p.kind === 'python' ? 'Py' : 'C'),
        h('div', { class: 'grow' }, h('div', { class: 'nm' }, p.builtin ? 'Boreal - Java-style tick control' : p.name),
          h('div', { class: 'muted small' }, `${p.kind === 'python' ? 'Python plugin' : 'Native plugin'}  -  ${(p.size / 1048576).toFixed(2)} MB${p.builtin ? '  -  bundled' : ''}${p.enabled ? '' : '  -  disabled'}`)),
        p.builtin ? h('button', { class: 'btn fit', onclick: () => B.go('tick') }, 'Open page') : null,
        p.builtin ? h('button', { class: 'btn fit', onclick: () => B.openDetails({ title: 'Boreal', subtitle: 'Java-style tick control', repo: 'B1progame/boreal', from: 'plugins', text: '## What it does\nBoreal gives the server a Java-style `/btick` command: **freeze** the world while you keep moving, **step** tick by tick, **sprint**, and change the **rate**.' }) }, 'Details') : null,
        p.builtin ? h('button', { class: 'btn fit', onclick: async () => { const c = await B.call('install_boreal'); B.toast(c ? 'Boreal updated to the bundled version.' : 'Boreal is already up to date.'); load(); } }, 'Reinstall') : (p.enabled ? h('button', { class: 'btn fit danger', onclick: async () => { await B.call('remove_plugin', { name: p.name }, 'Moved to plugins/.disabled (not deleted).'); load(); } }, 'Remove') : null),
        tog));
    });
  }

  async function importPaths(paths) {
    for (const p of paths) { try { const n = await B.invoke('import_plugin', { path: p }); B.toast(`Imported ${n}. Restart the server to load it.`); } catch (e) { B.toast(String(e), true); } }
    load();
  }

  B.register({
    id: 'plugins', title: 'Plugins', order: 2,
    icon: '<path d="M9 3v4M15 3v4"/><path d="M6 7h12v4a6 6 0 0 1-12 0V7z"/><path d="M12 17v4"/>',
    mount(root) {
      list = h('div', { class: 'grid', style: 'gap:10px' });
      dirLabel = h('span', { class: 'muted small' });
      drop = h('div', { class: 'drop' }, h('div', { style: 'font-size:26px' }, '⇩'), h('div', {}, 'Drop plugin files here (.dll or .whl)'), h('div', { class: 'small', style: 'margin:6px 0 12px' }, 'or'),
        h('button', { class: 'btn primary', onclick: async () => {
          const sel = await window.__TAURI__.dialog.open({ multiple: true, filters: [{ name: 'Endstone plugins', extensions: ['dll', 'whl'] }] });
          if (sel) importPaths(Array.isArray(sel) ? sel : [sel]);
        } }, 'Choose files...'));
      root.append(B.pageHeader(B.icons['Plugins'] || B.icons['Home'], 'Plugins', 'Boreal ships with the app. Add any Endstone plugin by importing it.'), list,
        h('div', { style: 'margin:16px 0 8px' }, h('b', {}, 'Import a plugin')), drop,
        h('div', { style: 'margin-top:14px' }, dirLabel, ' ', h('button', { class: 'btn', style: 'padding:4px 10px;margin-left:8px', onclick: async () => { const d = await B.invoke('list_plugins'); B.invoke('open_path', { path: d.dir }); } }, 'Open folder')));
      window.__TAURI__.event.listen('tauri://drag-over', () => drop.classList.add('over'));
      window.__TAURI__.event.listen('tauri://drag-leave', () => drop.classList.remove('over'));
      window.__TAURI__.event.listen('tauri://drag-drop', (e) => { drop.classList.remove('over'); const f = (e.payload.paths || []).filter((p) => /\.(dll|whl)$/i.test(p)); if (f.length) importPaths(f); });
      load();
    },
    show() { load(); },
  });
})();
