(function () {
  const B = Boreal, h = B.h;
  let log, input, hist = [], hi = 0, stick = true;

  const add = (l) => {
    stick = log.scrollTop + log.clientHeight > log.scrollHeight - 40;
    log.append(h('div', { class: 'k-' + l.k }, l.t));
    while (log.childElementCount > 1500) log.firstChild.remove();
    if (stick) log.scrollTop = log.scrollHeight;
  };

  const send = async () => {
    const v = input.value.trim(); if (!v) return;
    hist.push(v); hi = hist.length; input.value = '';
    try { await B.invoke('server_send', { cmd: v }); } catch (e) { B.toast(String(e), true); }
  };

  B.register({
    id: 'terminal', title: 'Terminal', order: 3,
    icon: '<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="m7.5 10 3 2.5-3 2.5M13 15.5h4"/>',
    mount(root) {
      log = h('div', { id: 'log' });
      input = h('input', { placeholder: 'Type a command, e.g. btick query, list, gamemode creative @s', autocomplete: 'off', spellcheck: 'false',
        onkeydown: (e) => {
          if (e.key === 'Enter') send();
          else if (e.key === 'ArrowUp') { hi = Math.max(0, hi - 1); input.value = hist[hi] || ''; e.preventDefault(); }
          else if (e.key === 'ArrowDown') { hi = Math.min(hist.length, hi + 1); input.value = hist[hi] || ''; e.preventDefault(); }
        } });
      const chip = (t, c) => h('button', { class: 'btn', style: 'padding:5px 11px;font-size:12px', onclick: () => B.invoke('server_send', { cmd: c }).catch((e) => B.toast(String(e), true)) }, t);
      root.style.display = 'flex'; root.style.flexDirection = 'column';
      root.append(B.pageHeader(B.icons['Terminal'] || B.icons['Home'], 'Terminal', 'Live server console. Runs inside the app, no extra window.'),
        h('div', { class: 'card', style: 'flex:1;display:flex;flex-direction:column;min-height:0;padding:14px' }, log,
          h('div', { class: 'row', style: 'margin-top:10px;flex-wrap:wrap' }, chip('btick query', 'btick query'), chip('list', 'list'), chip('save', 'save hold'), chip('time day', 'time set day'), chip('weather clear', 'weather clear'),
            h('span', { style: 'flex:1' })),
          h('div', { class: 'row', style: 'margin-top:10px' }, input, h('button', { class: 'btn fit primary', onclick: send }, 'Send'))));
      B.logs.forEach(add);
      B.on('log', add);
    },
    show() { log.scrollTop = log.scrollHeight; setTimeout(() => input.focus(), 120); },
  });
})();
