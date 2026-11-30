(function () {
  const B = Boreal, h = B.h;
  const VERSION = '0.2.0';
  const feat = (ic, t, d) => h('div', { class: 'feat' }, h('div', { class: 'fi' }, ic), h('div', {}, h('b', {}, t), h('div', { class: 'muted small' }, d)));

  let doCheck = null;
  B.register({
    id: 'about', title: 'About', order: 99, bottom: true,
    icon: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>',
    mount(root) {
      const upd = h('div', { class: 'muted small', style: 'margin-top:14px' }, 'Checking for updates is manual: nothing is sent until you click.');
      const prog = h('div', { class: 'bar', style: 'margin-top:10px;display:none' }, h('i'));
      const btn = h('button', { class: 'btn primary', onclick: async () => {
        btn.disabled = true; upd.textContent = 'Checking GitHub...';
        try {
          const r = await B.invoke('check_update');
          if (r.none) upd.textContent = `You are on v${r.current}. No releases are published yet.`;
          else if (!r.newer) upd.textContent = `You are up to date (v${r.current}).`;
          else {
            upd.innerHTML = '';
            upd.append(h('div', {}, h('b', {}, `Version ${r.latest} is available`), ` (you have v${r.current}).`), h('div', { class: 'small', style: 'margin:6px 0;white-space:pre-wrap;max-height:120px;overflow:auto' }, (r.notes || '').slice(0, 800)),
              r.asset ? h('button', { class: 'btn primary', onclick: async () => { prog.style.display = 'block'; await B.call('download_update', { url: r.asset }).catch(() => {}); } }, 'Download and install') : h('span', { class: 'muted' }, 'This release has no installer attached yet.'));
          }
        } catch (e) { upd.textContent = String(e); }
        btn.disabled = false;
      } }, 'Check for updates');
      doCheck = () => btn.click();
      window.__TAURI__.event.listen('update-progress', (e) => {
        const p = e.payload; if (p.finished) { prog.style.display = 'none'; B.toast(p.error ? 'Update failed: ' + p.error : 'Installer started. Follow the installer to finish the update.', !!p.error); return; }
        prog.firstChild.style.width = p.total ? Math.round((p.done / p.total) * 100) + '%' : '40%';
      });
      root.append(B.pageHeader('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>', 'About', 'Everything about this app, in one place.'),
        h('div', { class: 'card abouthero', style: 'margin-bottom:14px' }, h('div', { class: 'biglogo', html: '<img src="img/rimewright.png" alt="">' }), h('div', { class: 'big' }, 'Rimewright'),
          h('div', { class: 'muted' }, `Version ${VERSION}  -  Bedrock server 1.26.65.1  -  Endstone 0.11.16`),
          h('div', { style: 'margin-top:12px' }, btn), upd, prog),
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
        h('div', { class: 'card', style: 'margin-top:14px' }, h('h3', {}, 'Credits'), h('div', { class: 'muted small' }, 'Built with Rust and Tauri. Server runtime by Endstone. Boreal tick plugin and Studio by B1progame. Minecraft is a trademark of Mojang AB; this project is not affiliated with Mojang or Microsoft.')));
    },
    show() { if (B.updateInfo && B.updateInfo.newer && doCheck) doCheck(); },
  });
})();
