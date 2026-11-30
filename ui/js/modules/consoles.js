// Console Connect: lets PlayStation / Xbox / Switch players reach any server through a DNS redirect plus an in-game server list.
(function () {
  const B = Boreal, h = B.h;
  const ICON = '<rect x="3" y="7" width="18" height="10" rx="5"/><path d="M8 12h3M9.5 10.5v3"/><circle cx="15.5" cy="11" r=".6"/><circle cx="17" cy="13" r=".6"/>';
  const DEFAULT_HOSTS = ['geo.hivebedrock.network', 'hivebedrock.network', 'play.inpvp.net', 'mco.lbsg.net', 'mco.mineplex.com', 'mco.cubecraft.net', 'play.galaxite.net'];
  let c, status, serversBox, ipText, timer = null, refs = {};

  const defaults = () => ({ enabled: false, hosts: DEFAULT_HOSTS.slice(), upstream: '1.1.1.1', ip: '', lobby: true, title: 'Server list', message: 'Pick a server to join.', show_stay: true, stay: 'Stay on this server', allow_custom: true, servers: [] });
  const load = () => { c = Object.assign(defaults(), B.cfg.consoles || {}); };
  const save = async () => { B.cfg.consoles = c; try { await B.invoke('save_config', { cfg: { ...B.cfg } }); } catch (e) { B.toast(String(e), true); } };
  const sw = (label, sub, get, set) => { const cb = h('input', { type: 'checkbox' }); cb.checked = !!get(); cb.onchange = () => set(cb.checked); return h('label', { class: 'switch' }, h('div', {}, h('div', {}, label), sub ? h('div', { class: 'muted small' }, sub) : null), cb, h('span', { class: 'tg' })); };

  async function refresh() {
    let s; try { s = await B.invoke('dns_status'); } catch (e) { return; }
    ipText.textContent = s.ip || 'unknown';
    status.className = 'aistat' + (s.running ? ' ok' : '');
    status.textContent = s.running ? `Running. ${s.redirected} console lookups redirected to this PC, ${s.forwarded} other lookups passed on.` + (s.last.length ? '  Last: ' + s.last[s.last.length - 1] : '') : 'Redirect service is off.';
  }

  async function toggleDns(on, cb) {
    try {
      if (on) { await B.invoke('dns_start', { hosts: c.hosts, upstream: c.upstream, overrideIp: c.ip }); } else { await B.invoke('dns_stop'); }
      c.enabled = on; await save(); B.toast(on ? 'Console redirect is on.' : 'Console redirect is off.');
    } catch (e) { cb.checked = !on; B.toast(String(e), true); }
    refresh();
  }

  function drawServers() {
    serversBox.innerHTML = '';
    c.servers.forEach((s, i) => {
      const name = h('input', { value: s.name || '', placeholder: 'Name shown in the list', oninput: () => (s.name = name.value) });
      const host = h('input', { value: s.host || '', placeholder: 'play.example.com', oninput: () => (s.host = host.value.trim()) });
      const port = h('input', { value: s.port || 19132, type: 'number', style: 'max-width:110px', oninput: () => (s.port = Number(port.value) || 19132) });
      serversBox.append(h('div', { class: 'row', style: 'gap:8px;margin-bottom:8px' }, name, host, port, h('button', { class: 'btn fit danger', onclick: () => { c.servers.splice(i, 1); drawServers(); } }, 'Remove')));
    });
    if (!c.servers.length) serversBox.append(h('div', { class: 'muted small', style: 'margin-bottom:8px' }, 'No servers yet. Add the servers your friends want to join. Players can always type their own address if you allow it below.'));
  }

  async function apply() {
    const servers = c.servers.filter((s) => s.host && !/[\s/\\"']/.test(s.host)).map((s) => ({ name: s.name || s.host, host: s.host, port: Number(s.port) || 19132 }));
    try {
      const fresh = await B.invoke('lobby_apply', { config: { lobby: c.lobby, title: c.title, message: c.message, show_stay: c.show_stay, stay: c.stay, allow_custom: c.allow_custom, servers } });
      await save();
      B.toast(fresh ? (B.stats.phase === 'running' ? 'Server list installed. Restart the server once to load it.' : 'Server list installed. It loads when the server starts.') : 'Server list saved. New players see it right away.');
    } catch (e) { B.toast(String(e), true); }
  }

  B.register({
    id: 'consoles', title: 'Console Connect', order: 5, icon: ICON,
    mount(root) {
      load();
      status = h('div', { class: 'aistat' }, 'Checking...'); ipText = h('b', {}, '...'); serversBox = h('div', {});
      const hostsBox = h('textarea', { rows: 6, class: 'promptbox', oninput: () => (c.hosts = hostsBox.value.split(/\s+/).filter(Boolean)) }); hostsBox.value = c.hosts.join('\n');
      const upstream = h('input', { value: c.upstream, oninput: () => (c.upstream = upstream.value.trim()) });
      const ip = h('input', { value: c.ip, placeholder: 'leave empty: detected automatically', oninput: () => (c.ip = ip.value.trim()) });
      const title = h('input', { value: c.title, oninput: () => (c.title = title.value) });
      const msg = h('input', { value: c.message, oninput: () => (c.message = msg.value) });
      const dnsSw = sw('Redirect console players to this PC', 'Starts a small DNS service for your home network. Off by default.', () => c.enabled, (v) => toggleDns(v, dnsSw.querySelector('input')));
      root.append(
        B.pageHeader(ICON, 'Console Connect', 'Let PlayStation, Xbox and Switch players join any server, even though consoles cannot type an address.'),
        h('div', { class: 'card', style: 'margin-bottom:14px' }, h('div', { class: 'l muted small', style: 'margin-bottom:10px' }, '1  -  TURN ON THE REDIRECT'), dnsSw, h('div', { style: 'margin-top:12px' }, status),
          h('div', { class: 'muted small', style: 'margin-top:10px' }, 'It only answers devices on your own network and passes every other lookup on to a normal DNS server, so the internet keeps working. Windows may ask once to allow it through the firewall.')),
        h('div', { class: 'card', style: 'margin-bottom:14px' }, h('div', { class: 'l muted small', style: 'margin-bottom:10px' }, '2  -  SET UP THE CONSOLE (ONCE)'),
          h('ol', { class: 'steps' },
            h('li', {}, 'On the console open the network settings of your Wi-Fi or cable and set the DNS to manual.'),
            h('li', {}, 'Primary DNS: ', ipText, '   Secondary DNS: ', h('b', {}, '1.1.1.1')),
            h('li', {}, 'Start Minecraft, open ', h('b', {}, 'Play > Servers'), ' and join one of the featured servers (for example The Hive).'),
            h('li', {}, 'You arrive on your server and a list opens. Pick a server, or type any address. You are sent there.')),
          h('div', { class: 'muted small' }, 'This PC must be on and on the same network as the console. Your Minecraft account on the console is used as normal, no extra account is needed.')),
        h('div', { class: 'card', style: 'margin-bottom:14px' }, h('div', { class: 'l muted small', style: 'margin-bottom:10px' }, '3  -  THE SERVER LIST PLAYERS SEE'),
          sw('Show the list when a player joins', 'Everyone can also type /servers', () => c.lobby, (v) => (c.lobby = v)),
          serversBox, h('div', { class: 'row', style: 'margin:4px 0 12px' }, h('button', { class: 'btn fit', onclick: () => { c.servers.push({ name: '', host: '', port: 19132 }); drawServers(); } }, 'Add a server')),
          sw('Let players type their own address', 'A button in the list opens an address box', () => c.allow_custom, (v) => (c.allow_custom = v)),
          sw('Offer "Stay on this server"', 'For players who want your own world', () => c.show_stay, (v) => (c.show_stay = v)),
          h('label', { class: 'f' }, 'List title'), title, h('label', { class: 'f' }, 'Message'), msg,
          h('div', { class: 'row', style: 'margin-top:14px' }, h('button', { class: 'btn fit primary', onclick: apply }, 'Save and install the server list'))),
        h('div', { class: 'card' }, h('div', { class: 'l muted small', style: 'margin-bottom:10px' }, 'ADVANCED'),
          h('label', { class: 'f' }, 'Server names that are redirected to this PC (one per line)'), hostsBox,
          h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', { class: 'f' }, 'Normal DNS server for everything else'), upstream), h('div', { class: 'grow' }, h('label', { class: 'f' }, 'This PC\'s address'), ip)),
          h('div', { class: 'muted small', style: 'margin-top:8px' }, 'Changes apply the next time you turn the redirect on.'), h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'btn fit', onclick: async () => { await save(); B.toast('Saved.'); } }, 'Save'))));
      drawServers();
    },
    show() { load(); refresh(); clearInterval(timer); timer = setInterval(() => { if (document.getElementById('page-consoles').classList.contains('on')) refresh(); else clearInterval(timer); }, 2000); },
  });
})();
