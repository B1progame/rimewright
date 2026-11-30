// Details page: opened from a plugin or mod. Shows custom text (mod.json "details"), the mod's own README, and the GitHub README ("repo": "owner/name").
(function () {
  const B = Boreal, h = B.h;
  let root, head, body, tabs, state = null;

  // Small, safe markdown renderer: everything is escaped first, only https links and images are allowed.
  const inline = (t) => B.esc(t)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/!\[([^\]]*)\]\((https:\/\/[^)\s]+)\)/g, '<img alt="$1" src="$2" loading="lazy">')
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" data-ext="$2">$1</a>')
    .replace(/\[([^\]]*)\]\((?!https:)[^)\s]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|\W)_([^_]+)_(?=\W|$)/g, '$1<i>$2</i>');
  B.markdown = (src) => {
    const lines = String(src || '').replace(/\r/g, '').replace(/<!--[\s\S]*?-->/g, '').split('\n'); const out = []; let list = null, code = null, para = [], inTable = false;
    const flush = () => { if (para.length) { out.push('<p>' + inline(para.join(' ')) + '</p>'); para = []; } };
    const endList = () => { if (list) { out.push('</' + list + '>'); list = null; } };
    for (const raw of lines) {
      if (code !== null) { if (/^```/.test(raw)) { out.push('<pre><code>' + B.esc(code.join('\n')) + '</code></pre>'); code = null; } else code.push(raw); continue; }
      if (/^```/.test(raw)) { flush(); endList(); code = []; continue; }
      let m;
      if (!/^\s*\|/.test(raw)) inTable = false;
      if ((m = /^(#{1,4})\s+(.*)$/.exec(raw))) { flush(); endList(); out.push(`<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>`); }
      else if ((m = /^\s*[-*]\s+(.*)$/.exec(raw))) { flush(); if (list !== 'ul') { endList(); out.push('<ul>'); list = 'ul'; } out.push('<li>' + inline(m[1]) + '</li>'); }
      else if ((m = /^\s*\d+\.\s+(.*)$/.exec(raw))) { flush(); if (list !== 'ol') { endList(); out.push('<ol>'); list = 'ol'; } out.push('<li>' + inline(m[1]) + '</li>'); }
      else if ((m = /^>\s?(.*)$/.exec(raw))) { flush(); endList(); out.push('<blockquote>' + inline(m[1]) + '</blockquote>'); }
      else if (/^\s*(-{3,}|\*{3,})\s*$/.test(raw)) { flush(); endList(); out.push('<hr>'); }
      else if (/^\s*\|/.test(raw)) { flush(); endList(); const first = !inTable; inTable = true; if (!/^\s*\|[\s:|-]+\|\s*$/.test(raw)) out.push('<div class="mdrow' + (first ? ' head' : '') + '">' + raw.trim().replace(/^\||\|$/g, '').split('|').map((c) => '<span>' + inline(c.trim()) + '</span>').join('') + '</div>'); }
      else if (!raw.trim()) { flush(); endList(); }
      else { endList(); para.push(raw.trim().replace(/<[^>]+>/g, '')); }
    }
    flush(); endList(); return out.join('\n');
  };

  const view = (md) => {
    const d = h('div', { class: 'md' }); d.innerHTML = B.markdown(md);
    d.querySelectorAll('a[data-ext]').forEach((a) => { const u = a.dataset.ext; a.onclick = (e) => { e.preventDefault(); B.invoke('open_url', { url: u }).catch((er) => B.toast(String(er), true)); }; a.removeAttribute('href'); });
    return d;
  };

  async function draw(tab) {
    tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
    body.innerHTML = '';
    if (tab === 'about') {
      const parts = [state.text, state.details, state.readme].filter(Boolean);
      body.append(view(parts.length ? parts.join('\n\n') : '*This entry has no description yet.* Authors can add a `details` text or a `README.md` to the mod folder, or set `repo` to a GitHub repository.'));
    } else {
      body.append(h('div', { class: 'muted' }, 'Loading README from GitHub...'));
      try { const r = await B.invoke('fetch_readme', { repo: state.repo }); if (tabs.querySelector('.on').dataset.t !== 'github') return; body.innerHTML = ''; body.append(view(r.text)); }
      catch (e) { body.innerHTML = ''; body.append(h('div', { class: 'card empty' }, String(e))); }
    }
  }

  // opts: { title, subtitle, modId, repo, text, from }
  B.openDetails = async (opts) => {
    state = { ...opts };
    if (opts.modId) {
      try { Object.assign(state, await B.invoke('mod_details', { id: opts.modId })); state.title = state.name || opts.modId; state.subtitle = 'v' + (state.version || '?') + (state.author ? ' by ' + state.author : ''); state.text = opts.text; } catch (e) {}
    }
    B.detailsFrom = opts.from || 'plugins';
    head.innerHTML = '';
    head.append(h('button', { class: 'btn fit', onclick: () => B.go(B.detailsFrom) }, '← Back'),
      h('div', { class: 'grow' }, h('h2', { style: 'margin:0' }, state.title || 'Details'), h('div', { class: 'muted' }, [state.subtitle, state.description].filter(Boolean).join('  -  '))),
      state.repo ? h('button', { class: 'btn fit primary', onclick: () => B.invoke('open_url', { url: 'https://github.com/' + state.repo }) }, 'Open on GitHub') : null);
    tabs.innerHTML = '';
    tabs.append(h('button', { 'data-t': 'about', onclick: () => draw('about') }, 'About'));
    if (state.repo) tabs.append(h('button', { 'data-t': 'github', onclick: () => draw('github') }, 'GitHub README'));
    B.go('details', true);
    draw('about');
  };

  B.register({
    id: 'details', title: 'Details', order: 90, hidden: true,
    icon: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
    mount(r) {
      root = r; head = h('div', { class: 'row', style: 'gap:14px;margin-bottom:14px;align-items:center' }); tabs = h('div', { class: 'tabs', style: 'margin-bottom:14px' }); body = h('div', { class: 'card', style: 'padding:22px 26px' });
      root.append(head, tabs, body);
    },
  });
})();
