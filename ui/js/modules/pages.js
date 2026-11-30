// Pages hub: every enabled mod that ships a page (mod.json "page") is listed here and opens inside the app.
(function () {
  const B = Boreal, h = B.h;
  let list;

  async function load() {
    let items = [];
    try { items = (await B.invoke('list_studio_mods')).items; } catch (e) {}
    list.innerHTML = '';
    const cards = [{ builtin: true }];
    items.filter((x) => (x.pages || []).length).forEach((x) => x.pages.forEach((pg, i) => cards.push({ x, pg, i })));
    cards.forEach((c) => {
      if (c.builtin) {
        list.append(h('div', { class: 'card pcard hover', onclick: () => B.go('tick') },
          h('div', { class: 'pbadge', html: '<img src="img/boreal.png" alt="" style="width:100%;height:100%;border-radius:14px">' }),
          h('div', { class: 'grow' }, h('div', { class: 'nm' }, 'Boreal'), h('div', { class: 'muted small' }, 'Freeze, step, sprint, tick rate and Boreal settings'), h('div', { class: 'muted small', style: 'margin-top:6px' }, 'bundled plugin')),
          h('div', { class: 'go', html: B.svg('<path d="M5 12h14M13 6l6 6-6 6"/>') })));
        return;
      }
      const { x, pg, i } = c, name = x.name || x.id;
      list.append(h('div', { class: 'card pcard hover' + (x.enabled ? '' : ' off'), onclick: async () => { if (!x.enabled) { try { await B.invoke('set_studio_mod_enabled', { id: x.id, enabled: true }); B.emit('modschanged'); B.toast('"' + name + '" enabled.'); setTimeout(() => B.go('mod:' + x.id + ':' + i), 250); } catch (er) { B.toast(String(er), true); } return; } B.go('mod:' + x.id + ':' + i); } },
        h('div', { class: 'pbadge' }, name.slice(0, 1).toUpperCase()),
        h('div', { class: 'grow' }, h('div', { class: 'nm' }, pg.title === name ? name : name + '  /  ' + pg.title), h('div', { class: 'muted small' }, x.description || 'No description'), h('div', { class: 'muted small', style: 'margin-top:6px' }, 'v' + (x.version || '?') + (x.enabled ? '' : '  -  disabled'))),
        h('button', { class: 'btn fit', title: 'Open this page in its own window', onclick: (e) => { e.stopPropagation(); B.invoke('open_mod_window', { id: x.id, path: pg.path, title: pg.title || name, index: i }).catch((er) => B.toast(String(er), true)); } }, 'Window'),
        h('button', { class: 'btn fit', onclick: (e) => { e.stopPropagation(); B.openDetails({ modId: x.id, from: 'pages' }); } }, 'Details'),
        h('div', { class: 'go', html: B.svg('<path d="M5 12h14M13 6l6 6-6 6"/>') })));
    });
  }

  B.register({
    id: 'pages', title: 'Pages', order: 3,
    icon: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 12h6M12 9v6"/>',
    mount(root) {
      list = h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fill,minmax(min(100%,430px),1fr))' });
      root.append(B.pageHeader('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 12h6M12 9v6"/>', 'Pages', 'Boreal and every mod that brings its own pages. Open them here or in their own window.'), list);
      B.on('modschanged', load);
      load();
    },
    show() { load(); },
  });
})();
