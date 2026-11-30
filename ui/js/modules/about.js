(function () {
  const B = Boreal, h = B.h;
  const VERSION = '0.3.7';
  const feat = (ic, t, d) => h('div', { class: 'feat' }, h('div', { class: 'fi' }, ic), h('div', {}, h('b', {}, t), h('div', { class: 'muted small' }, d)));

  let doCheck = null;
  B.register({
    id: 'about', title: 'About', order: 99, bottom: true,
    icon: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>',
    mount(root) {
      const upd = h('div', { class: 'updbox' }, h('span', { class: 'muted small' }, 'Click to look for a newer version.'));
      let busy = false;
      const install = (r) => {
        busy = true; upd.innerHTML = '';
        upd.append(h('div', { class: 'updmsg' }, `Downloading ${r.latest}...`), h('div', { class: 'bar' }, h('i', { id: 'updBar' })), h('div', { class: 'muted small', style: 'margin-top:8px' }, 'Windows will ask once for permission. The app restarts by itself when it is done.'));
        B.invoke('download_update', { url: r.asset }).catch((e) => { busy = false; B.toast(String(e), true); });
      };
      B.on('autoupdate', install);
      const show = (r) => {
        upd.innerHTML = '';
        if (r.none) return upd.append(h('div', { class: 'updmsg' }, `You are on v${r.current}.`), h('div', { class: 'muted small' }, 'No releases are published yet.'));
        if (!r.newer) return upd.append(h('div', { class: 'updmsg ok' }, `\u2713 You are up to date (v${r.current})`));
        const notes = h('div', { class: 'md updnotes' }); notes.innerHTML = B.markdown((r.notes || '').slice(0, 3000));
        upd.append(h('div', { class: 'updhead' }, h('b', {}, `${r.latest} is available`), h('span', { class: 'muted small' }, `you have v${r.current}`)), notes,
          r.asset ? h('button', { class: 'btn primary', onclick: () => install(r) }, 'Update now') : h('span', { class: 'muted' }, 'This release has no installer attached yet.'));
      };
      const btn = h('button', { class: 'btn primary', onclick: async () => {
        if (busy) return;
        btn.disabled = true; upd.innerHTML = ''; upd.append(h('span', { class: 'muted small' }, 'Checking GitHub...'));
        try { show(await B.invoke('check_update')); } catch (e) { upd.innerHTML = ''; upd.append(h('span', { class: 'updmsg bad' }, String(e))); }
        btn.disabled = false;
      } }, 'Check for updates');
      doCheck = () => btn.click();
      window.__TAURI__.event.listen('update-progress', (e) => {
        const p = e.payload, bar = document.getElementById('updBar');
        if (p.finished) { if (p.error) { busy = false; B.toast('Update failed: ' + p.error, true); upd.innerHTML = ''; upd.append(h('span', { class: 'updmsg bad' }, 'Update failed: ' + p.error)); } else { const m = upd.querySelector('.updmsg'); if (m) m.textContent = 'Installing... Rimewright restarts in a moment.'; } return; }
        if (bar) bar.style.width = p.total ? Math.round((p.done / p.total) * 100) + '%' : '40%';
      });
      root.append(B.pageHeader('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>', 'About', 'Everything about this app, in one place.'),
        h('div', { class: 'card abouthero', style: 'margin-bottom:14px' }, h('div', { class: 'biglogo', html: '<img src="img/rimewright.png" alt="">' }), h('div', { class: 'big' }, 'Rimewright'),
          h('div', { class: 'muted' }, `Version ${VERSION}  -  Bedrock server 1.26.65.1  -  Endstone 0.11.16`),
          h('div', { style: 'margin-top:12px' }, btn), upd),
        h('div', { class: 'grid g2' },
          h('div', { class: 'card' }, h('h3', {}, 'What you get'),
            h('div', { class: 'grid', style: 'gap:14px' },
              feat('⚡', 'Java-style tick control', 'Freeze, step, sprint and rate with the Boreal plugin. The world stops, you do not.'),
              feat('▣', 'Worlds with previews', 'Pick, create or import worlds. Imports are copies, your originals stay untouched.'),
              feat('⚙', 'Mods and packs', 'Enable, disable and import Endstone plugins, Studio mods and .mcpack / .mcaddon packs.'),
              feat('◉', 'Live mod pages', 'A mod can show its own page in the app, even live images such as a world map.'))),
          h('div', { class: 'card' }, h('h3', {}, 'Build mods with AI'),
            h('p', { class: 'muted', style: 'margin-top:0' }, 'Boreal ships a Model Context Protocol server (rimewright-mcp.exe). Connect it to your AI assistant and it can scaffold, build, install and test Endstone mods for you.'),
            h('div', { class: 'small' }, 'Tools: studio_status, studio_logs, studio_command, mods_list, mod_scaffold, mod_build, mod_install, mod_disable, server_restart, endstone_notes.'),
            h('div', { class: 'small muted', style: 'margin-top:10px' }, 'Mods talk to the app through a local API on 127.0.0.1 (events, live frames, toasts, commands) with a per-session token.'),
            h('div', { class: 'row', style: 'margin-top:14px' }, h('button', { class: 'btn', onclick: async () => B.invoke('open_path', { path: await B.invoke('mods_dir_path') }) }, 'Open mods folder')))),
        h('div', { class: 'card', style: 'margin-top:14px' }, h('h3', {}, 'Credits'), h('div', { style: 'margin-bottom:8px' }, 'Made by ', h('b', {}, 'B1progame'), ' ', h('span', { class: 'muted' }, '(aka Benji)')), h('div', { class: 'muted small' }, 'Built with Rust and Tauri. Server runtime by Endstone. Boreal tick plugin and Rimewright by B1progame (aka Benji). Minecraft is a trademark of Mojang AB; this project is not affiliated with Mojang or Microsoft.')));
    },
    show() { if (B.updateInfo && B.updateInfo.newer && doCheck) doCheck(); },
  });
})();
