// Console Connect: lets PlayStation / Xbox / Switch players reach any server. Two ways in (DNS redirect, Friends tab) plus the in-game server list.
(function () {
  const B = Boreal, h = B.h;
  const ICON = '<rect x="3" y="7" width="18" height="10" rx="5"/><path d="M8 12h3M9.5 10.5v3"/><circle cx="15.5" cy="11" r=".6"/><circle cx="17" cy="13" r=".6"/>';
  const DEFAULT_HOSTS = ['geo.hivebedrock.network', 'hivebedrock.network', 'play.inpvp.net', 'mco.lbsg.net', 'mco.mineplex.com', 'mco.cubecraft.net', 'play.galaxite.net'];
  let c, status, serversBox, ipText, timer = null, bc = {}, tab = 'dns', tabs = {}, seg, packsBox;

  const defaults = () => ({ enabled: false, hosts: DEFAULT_HOSTS.slice(), upstream: '1.1.1.1', ip: '', lobby: true, title: 'Server list', message: 'Pick a server to join.', show_stay: true, stay: 'Stay on this server', allow_custom: true, servers: [] });
  const load = () => { c = Object.assign(defaults(), B.cfg.consoles || {}); };
  const save = async () => { B.cfg.consoles = c; try { await B.invoke('save_config', { cfg: { ...B.cfg } }); } catch (e) { B.toast(String(e), true); } };
  const sw = (label, sub, get, set) => { const cb = h('input', { type: 'checkbox' }); cb.checked = !!get(); cb.onchange = () => set(cb.checked); return h('label', { class: 'switch' }, h('div', {}, h('div', {}, label), sub ? h('div', { class: 'muted small' }, sub) : null), cb, h('span', { class: 'tg' })); };
  const card = (title, ...kids) => h('div', { class: 'card', style: 'margin-bottom:14px' }, h('div', { class: 'l muted small', style: 'margin-bottom:10px' }, title), ...kids);

  function setTab(t) {
    tab = t;
    Object.entries(tabs).forEach(([k, el]) => (el.style.display = k === t ? '' : 'none'));
    seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    try { localStorage.setItem('consolesTab', t); } catch (e) { /* ignore */ }
  }

  async function refresh() {
    let s; try { s = await B.invoke('dns_status'); } catch (e) { return; }
    ipText.textContent = s.ip || 'unknown';
    status.className = 'aistat' + (s.running ? ' ok' : '');
    status.textContent = s.running ? `Running. ${s.redirected} console lookups redirected to this PC, ${s.forwarded} other lookups passed on.` + (s.last.length ? '  Last: ' + s.last[s.last.length - 1] : '') : 'Redirect service is off.';
  }

  // ---- broadcaster output: keep the readable lines, hide Java stack traces, explain the usual problems
  function cleanLog(lines) {
    const keep = lines.filter((l) => l.trim() && !/^\s+at\s/.test(l) && !/^\s*\.\.\.\s*\d+\s+more/.test(l) && !/^Caused by:/.test(l));
    return keep.slice(-8);
  }
  function hint(lines) {
    const all = lines.join(' ');
    if (/TimeoutException|timed out|Timeout/i.test(all)) return ['Xbox Live did not answer in time. Check your internet connection and the sign-in code, then press Stop and Start again. If it keeps happening, wait a minute: Xbox sometimes limits new sessions.', 'bad'];
    if (/401|403|Unauthorized|Forbidden|authenticat/i.test(all) && /error|fail/i.test(all)) return ['Microsoft did not accept the sign-in. Press Stop, Start and enter the new code with the extra account.', 'bad'];
    if (/Updated session|Created session|Session created/i.test(all)) return ['Broadcasting. Add the extra account as a friend on Xbox Live and it appears in the Friends tab.', 'ok'];
    return null;
  }
  const levelClass = (l) => (/\bERROR\b|Exception/.test(l) ? 'k-error' : /\bWARN/.test(l) ? 'k-warn' : /\bINFO\b/.test(l) ? 'k-info' : 'k-sys');

  async function bcRefresh() {
    let s; try { s = await B.invoke('broadcast_status'); } catch (e) { return; }
    if (!bc.box) return;
    bc.box.innerHTML = '';
    const say = (t, cls) => bc.box.append(h('div', { class: 'aistat ' + (cls || ''), style: 'margin-bottom:8px' }, t));
    const lines = s.lines || [], hh = s.running ? hint(lines) : null;
    if (!s.java) say('Java 17 or newer is needed for this way. Install it (for example from adoptium.net), then reopen this page.', 'bad');
    else if (!s.installed) say('Not installed yet. It is a free open-source program (MCXboxBroadcast, GPL-3.0) that Rimewright downloads from GitHub once when you click Install.');
    else if (s.running && s.code) bc.box.append(h('div', { class: 'codebox' }, h('div', { class: 'muted small' }, 'Step 1: on any device open'), h('b', {}, 'microsoft.com/link'), h('div', { class: 'muted small', style: 'margin-top:8px' }, 'Step 2: enter this code and sign in with the extra account'), h('div', { class: 'bigcode' }, s.code), h('button', { class: 'btn fit', onclick: () => { try { navigator.clipboard.writeText(s.code); B.toast('Code copied.'); } catch (e) { /* ignore */ } } }, 'Copy code')));
    else if (s.running) say('Starting... the sign-in code appears here in a few seconds.');
    else say('Installed. Press Start to broadcast.');
    if (hh) say(hh[0], hh[1]);
    if (s.running && lines.length) {
      const det = h('details', { class: 'logdet' }, h('summary', {}, 'Technical log'), h('div', { class: 'minilog' }, ...cleanLog(lines).map((l) => h('div', { class: levelClass(l) }, l.slice(0, 220)))));
      if (bc.open) det.open = true;
      det.addEventListener('toggle', () => (bc.open = det.open));
      bc.box.append(det);
    }
    bc.install.style.display = s.java && !s.installed ? '' : 'none';
    bc.start.style.display = s.installed && !s.running ? '' : 'none';
    bc.stop.style.display = s.running ? '' : 'none';
  }

  // ---- packs the server sends to console players
  const mb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  async function addPacks(paths) {
    let before = []; try { before = (await B.invoke('list_packs')).items.map((i) => i.uuid); } catch (e) { /* ignore */ }
    let ok = 0;
    for (const path of paths) { try { await B.invoke('import_pack', { path }); ok++; } catch (e) { B.toast(String(e), true); } }
    try {
      const after = (await B.invoke('list_packs')).items.filter((i) => !before.includes(i.uuid));
      for (const p of after) await B.invoke('set_pack_enabled', { uuid: p.uuid, enabled: true });
      if (ok) B.toast(`${after.length} pack${after.length === 1 ? '' : 's'} added and switched on for players. ${B.stats.phase === 'running' ? 'Restart the server to apply.' : 'Applies when the server starts.'}`);
    } catch (e) { B.toast(String(e), true); }
    drawPacks();
  }
  async function pickPacks() {
    const sel = await window.__TAURI__.dialog.open({ multiple: true, filters: [{ name: 'Minecraft packs', extensions: ['mcpack', 'mcaddon', 'zip'] }] });
    if (sel) addPacks(Array.isArray(sel) ? sel : [sel]);
  }
  async function setAllPacks(on) {
    let d; try { d = await B.invoke('list_packs'); } catch (e) { return; }
    for (const p of d.items) { try { await B.invoke('set_pack_enabled', { uuid: p.uuid, enabled: on }); } catch (e) { /* ignore */ } }
    B.toast(on ? 'All packs are sent to players.' : 'No packs are sent to players.'); drawPacks();
  }
  async function drawPacks() {
    if (!packsBox) return;
    let d; try { d = await B.invoke('list_packs'); } catch (e) { return; }
    packsBox.innerHTML = '';
    const total = d.items.filter((i) => i.enabled).reduce((a, i) => a + i.size, 0);
    packsBox.append(h('div', { class: 'muted small', style: 'margin-bottom:8px' }, d.items.length ? `${d.items.filter((i) => i.enabled).length} of ${d.items.length} packs are sent to players  -  ${mb(total)} in total` : ''));
    if (!d.items.length) packsBox.append(h('div', { class: 'empty' }, 'No packs yet. Press "Add packs" and choose one or many .mcpack, .mcaddon or .zip files. They are switched on for players automatically.'));
    d.items.slice().sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'resource' ? -1 : 1)).forEach((p) => {
      const cb = h('input', { type: 'checkbox' }); cb.checked = p.enabled;
      cb.onchange = async () => { try { await B.invoke('set_pack_enabled', { uuid: p.uuid, enabled: cb.checked }); B.toast(cb.checked ? `"${p.name}" is sent to players. ${B.stats.phase === 'running' ? 'Restart the server to apply.' : 'Applies when the server starts.'}` : `"${p.name}" is no longer sent.`); } catch (e) { cb.checked = !cb.checked; B.toast(String(e), true); } };
      const big = p.size > 30 * 1048576;
      packsBox.append(h('div', { class: 'card plug', style: 'padding:10px 14px;margin-bottom:8px' }, h('div', { class: 'ic' }, p.kind === 'behavior' ? 'BP' : 'RP'),
        h('div', { class: 'grow' }, h('div', { class: 'nm' }, p.name), h('div', { class: 'muted small' }, `${p.kind === 'behavior' ? 'Behavior pack' : 'Resource pack'}  -  ${mb(p.size)}${big ? '  -  large: slow first download on a console' : ''}`)),
        h('label', { class: 'switch', style: 'flex:none' }, cb, h('span', { class: 'tg' }))));
    });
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
    if (!c.servers.length) serversBox.append(h('div', { class: 'muted small', style: 'margin-bottom:8px' }, 'No servers yet. Add the servers your friends want to join. Players can also save their own servers in the in-game list.'));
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
      bc.box = h('div', {});
      const bcHost = h('input', { value: c.bc_host || '', placeholder: 'leave empty: this PC', oninput: () => (c.bc_host = bcHost.value.trim()) });
      const bcPort = h('input', { type: 'number', value: c.bc_port || (B.cfg.port || 19132), oninput: () => (c.bc_port = Number(bcPort.value) || 19132) });
      bc.install = h('button', { class: 'btn fit primary', onclick: async (e) => { e.target.disabled = true; e.target.textContent = 'Downloading...'; try { await B.invoke('broadcast_install'); } catch (er) { B.toast(String(er), true); } } }, 'Install broadcaster');
      bc.start = h('button', { class: 'btn fit primary', onclick: async () => { await save(); try { await B.invoke('broadcast_start', { host: c.bc_host || ipText.textContent, port: c.bc_port || (B.cfg.port || 19132), hostName: c.title || 'Rimewright', worldName: 'Join to open the server list' }); B.toast('Broadcaster started. Sign in with the code shown here.'); } catch (er) { B.toast(String(er), true); } bcRefresh(); } }, 'Start');
      bc.stop = h('button', { class: 'btn fit danger', onclick: async () => { await B.invoke('broadcast_stop'); bcRefresh(); } }, 'Stop');
      window.__TAURI__.event.listen('broadcast-progress', (e) => { const p = e.payload; if (p.finished) { if (p.error) B.toast(p.error, true); else B.toast('Broadcaster installed.'); bc.install.textContent = 'Install broadcaster'; bc.install.disabled = false; bcRefresh(); } else if (p.total) bc.install.textContent = 'Downloading ' + Math.round((p.done / p.total) * 100) + '%'; });
      const dnsSw = sw('Redirect console players to this PC', 'Starts a small DNS service for your home network. Off by default.', () => c.enabled, (v) => toggleDns(v, dnsSw.querySelector('input')));

      tabs.dns = h('div', {},
        card('WAY 1  -  CHANGE THE DNS ON THE CONSOLE (EASIEST)', h('div', { class: 'muted small', style: 'margin-bottom:10px' }, 'Works for everyone on your home network. Set up once per console, then it just works.'), dnsSw, h('div', { style: 'margin-top:12px' }, status),
          h('div', { class: 'muted small', style: 'margin-top:10px' }, 'It only answers devices on your own network and passes every other lookup on to a normal DNS server, so the internet keeps working. Windows may ask once to allow it through the firewall.')),
        card('SET UP THE CONSOLE (ONCE)',
          h('ol', { class: 'steps' },
            h('li', {}, 'On the console open the network settings of your Wi-Fi or cable and set the DNS to manual.'),
            h('li', {}, 'Primary DNS: ', ipText, '   Secondary DNS: ', h('b', {}, '1.1.1.1')),
            h('li', {}, 'Start Minecraft, open ', h('b', {}, 'Play > Servers'), ' and join one of the featured servers (for example The Hive).'),
            h('li', {}, 'You arrive on your server and a list opens. Pick a server, or type any address. You are sent there.')),
          h('div', { class: 'muted small' }, 'This PC must be on and on the same network as the console. Your Minecraft account on the console is used as normal, no extra account is needed.')),
        card('ADVANCED',
          h('label', { class: 'f' }, 'Server names that are redirected to this PC (one per line)'), hostsBox,
          h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', { class: 'f' }, 'Normal DNS server for everything else'), upstream), h('div', { class: 'grow' }, h('label', { class: 'f' }, 'Address of this PC'), ip)),
          h('div', { class: 'muted small', style: 'margin-top:8px' }, 'Changes apply the next time you turn the redirect on.'), h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'btn fit', onclick: async () => { await save(); B.toast('Saved.'); } }, 'Save'))));

      tabs.friends = h('div', {},
        card('WAY 2  -  JOIN FROM THE FRIENDS TAB (NO DNS CHANGE)',
          h('div', { class: 'muted small', style: 'margin-bottom:10px' }, 'Works like the "Add Friend" method of BedrockConnect. A separate Microsoft account (create a free one just for this) shows your server in the Friends tab of everyone who adds it. They press Join Game, land on your server and get the server list. Use an extra account, not your main one: Microsoft may dislike tools that act like a game client.'),
          h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', { class: 'f' }, 'Address friends connect to'), bcHost), h('div', { style: 'max-width:120px' }, h('label', { class: 'f' }, 'Port'), bcPort)),
          h('div', { class: 'muted small', style: 'margin:6px 0 12px' }, 'At home the address of this PC works. For friends outside your home use your public address or a domain and forward the port in your router.'),
          bc.box, h('div', { class: 'row' }, bc.install, bc.start, bc.stop, h('button', { class: 'btn fit', onclick: () => B.invoke('broadcast_open_folder') }, 'Open folder'))));

      tabs.list = h('div', {},
        card('THE SERVER LIST PLAYERS SEE',
          sw('Show the list when a player joins', 'Everyone can also type /servers. Every player can save their own servers in it.', () => c.lobby, (v) => (c.lobby = v)),
          serversBox, h('div', { class: 'row', style: 'margin:4px 0 12px' }, h('button', { class: 'btn fit', onclick: () => { c.servers.push({ name: '', host: '', port: 19132 }); drawServers(); } }, 'Add a server')),
          sw('Let players type their own address', 'A button in the list opens an address box', () => c.allow_custom, (v) => (c.allow_custom = v)),
          sw('Offer "Stay on this server"', 'For players who want your own world', () => c.show_stay, (v) => (c.show_stay = v)),
          h('label', { class: 'f' }, 'List title'), title, h('label', { class: 'f' }, 'Message'), msg,
          h('div', { class: 'row', style: 'margin-top:14px' }, h('button', { class: 'btn fit primary', onclick: apply }, 'Save and install the server list'))));

      packsBox = h('div', {});
      const reqSw = (() => { const cb = h('input', { type: 'checkbox' }); cb.checked = !!B.cfg.require_packs; cb.onchange = async () => { B.cfg.require_packs = cb.checked; try { await B.invoke('save_config', { cfg: { ...B.cfg } }); B.toast(cb.checked ? 'Players must accept the packs. Applies when the server starts.' : 'Packs are optional for players. Applies when the server starts.'); } catch (e) { B.toast(String(e), true); } }; return h('label', { class: 'switch' }, h('div', {}, h('div', {}, 'Players must accept the packs'), h('div', { class: 'muted small', style: 'max-width:520px' }, 'On: a console player who declines the download cannot join. Off: they can join without the packs.')), cb, h('span', { class: 'tg' })); })();
      tabs.packs = h('div', {},
        card('PACKS FOR CONSOLE PLAYERS',
          h('div', { class: 'muted small', style: 'margin-bottom:12px' }, 'A console cannot install packs itself, but it can receive them from a server. Switch a pack on here and every player who joins this server, including PlayStation, Xbox and Switch, is asked to download it automatically. No file handling on the console.'),
          reqSw, h('div', { style: 'height:14px' }), packsBox,
          h('div', { class: 'row', style: 'margin-top:12px;flex-wrap:wrap' }, h('button', { class: 'btn fit primary', onclick: pickPacks }, 'Add packs...'), h('button', { class: 'btn fit', onclick: () => B.go('mods') }, 'Import from Minecraft...'), h('button', { class: 'btn fit', onclick: () => setAllPacks(true) }, 'All on'), h('button', { class: 'btn fit', onclick: () => setAllPacks(false) }, 'All off'), h('button', { class: 'btn fit', onclick: () => drawPacks() }, 'Refresh')),
          h('div', { class: 'aistat', style: 'margin-top:14px' }, 'PlayStation and other consoles: you cannot copy packs onto the console yourself, the game has no file access. What works is this: the first time a player joins, the console downloads the packs from this server and normally keeps them in its cache, so later joins are faster until you change a pack. Packs received this way apply on that server only, not in the own worlds of the console.'),
          h('details', { class: 'logdet' }, h('summary', {}, 'Community tip: use packs in your own console world (not verified)'), h('div', { class: 'muted small', style: 'line-height:1.6;padding:6px 2px' }, 'Players report that a pack a console received from a Realm or server stays cached and can then be switched on for the own worlds of the console under world settings > Resource packs. It works like a bridge: the pack is put on the Realm from a PC, the console joins once and accepts the download. Your Rimewright server can play the same role as the Realm. We could not confirm this ourselves, so test it: join once from the console, accept the packs, then look in the world settings of a console world. Tell us what you see.')),
          h('div', { class: 'muted small', style: 'margin-top:12px' }, 'Good to know: players who are sent on to another server get the packs of that server instead of these. Packs apply to the selected world and need a server restart. Some pack features may be limited on consoles, and very large packs download slowly.')));
      seg = h('div', { class: 'seg', style: 'margin-bottom:14px;max-width:760px' },
        h('button', { 'data-t': 'dns', onclick: () => setTab('dns') }, 'Way 1: DNS'), h('button', { 'data-t': 'friends', onclick: () => setTab('friends') }, 'Way 2: Friends tab'), h('button', { 'data-t': 'list', onclick: () => setTab('list') }, 'Server list'), h('button', { 'data-t': 'packs', onclick: () => { setTab('packs'); drawPacks(); } }, 'Console packs'));
      root.append(B.pageHeader(ICON, 'Console Connect', 'Let PlayStation, Xbox and Switch players join any server, even though consoles cannot type an address.'), seg, tabs.dns, tabs.friends, tabs.list, tabs.packs);
      drawServers();
      let saved = 'dns'; try { saved = localStorage.getItem('consolesTab') || 'dns'; } catch (e) { /* ignore */ }
      setTab(tabs[saved] ? saved : 'dns'); if (tab === 'packs') drawPacks();
    },
    show() { load(); refresh(); bcRefresh(); clearInterval(timer); timer = setInterval(() => { if (document.getElementById('page-consoles').classList.contains('on')) { refresh(); bcRefresh(); } else clearInterval(timer); }, 2000); },
  });
})();
