// Pages hub: every enabled mod that ships a page (mod.json "page") is listed here and opens inside the app.
(function () {
  const B = Boreal, h = B.h;
  let list;

  async function load() {
    let items = [];
    try { items = (await B.invoke('list_studio_mods')).items; } catch (e) {}
    list.innerHTML = '';
    const withPage = items.filter((x) => x.page);
    if (!withPage.length) {
      list.append(h('div', { class: 'card empty-hub' },
        h('div', { class: 'big' }, 'No mod pages yet'),
        h('div', { class: 'muted', style: 'margin:6px 0 14px' }, 'Any Endstone mod can add its own page here: put an HTML file in the mod folder and set "page" in mod.json. Live data, images, buttons: it all runs inside Rimewright.'),
        h('div', { class: 'row' }, h('button', { class: 'btn primary fit', onclick: () => B.go('mods') }, 'Open Mods'))));
      return;
    }
    withPage.forEach((x) => list.append(h('div', { class: 'card pcard hover' + (x.enabled ? '' : ' off'), onclick: () => x.enabled ? B.go('mod:' + x.id) : B.toast('Enable "' + (x.name || x.id) + '" in Mods first.') },
      h('div', { class: 'pbadge' }, (x.name || x.id).slice(0, 1).toUpperCase()),
      h('div', { class: 'grow' }, h('div', { class: 'nm' }, x.name || x.id), h('div', { class: 'muted small' }, x.description || 'No description'), h('div', { class: 'muted small', style: 'margin-top:6px' }, 'v' + (x.version || '?') + (x.enabled ? '' : '  -  disabled'))),
      h('button', { class: 'btn fit', onclick: (e) => { e.stopPropagation(); B.openDetails({ modId: x.id, from: 'pages' }); } }, 'Details'),
      h('div', { class: 'go', html: B.svg('<path d="M5 12h14M13 6l6 6-6 6"/>') }))));
  }

  B.register({
    id: 'pages', title: 'Pages', order: 3,
    icon: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 12h6M12 9v6"/>',
    mount(root) {
      list = h('div', { class: 'grid gauto' });
      root.append(B.pageHeader('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 12h6M12 9v6"/>', 'Pages', 'Every mod that brings its own page. Click one to open it.'), list);
      B.on('modschanged', load);
      load();
    },
    show() { load(); },
  });
})();
