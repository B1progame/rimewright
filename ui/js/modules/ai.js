// AI page: connect an AI assistant (MCP) to Rimewright, test the connection, and build ready-to-paste prompts.
(function () {
  const B = Boreal, h = B.h;
  const ICON = '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>';
  let info = { path: '', exists: false }, out, promptBox, ideaBox, kindSel, statusBox, toolsBox, clientTab = 'claude-code', snipBox;

  const copy = async (text, msg) => { try { await navigator.clipboard.writeText(text); B.toast(msg || 'Copied.'); } catch (e) { B.toast('Could not copy. Select the text and press Ctrl+C.', true); } };
  const jsonPath = () => info.path.replace(/\\/g, '\\\\');

  const clients = {
    'claude-code': { name: 'Claude Code', hint: 'Run this once in any terminal:', text: () => `claude mcp add rimewright -- "${info.path}"` },
    'claude-desktop': { name: 'Claude Desktop', hint: 'Add this to claude_desktop_config.json (Settings > Developer > Edit Config), then restart Claude:', text: () => `{\n  "mcpServers": {\n    "rimewright": {\n      "command": "${jsonPath()}"\n    }\n  }\n}` },
    codex: { name: 'Codex', hint: 'Add this to ~/.codex/config.toml, then restart Codex:', text: () => `[mcp_servers.rimewright]\ncommand = '${info.path}'` },
    other: { name: 'Cursor / other', hint: 'Any client that supports stdio MCP servers: add a server with this command (Cursor: ~/.cursor/mcp.json):', text: () => `{\n  "mcpServers": {\n    "rimewright": {\n      "command": "${jsonPath()}",\n      "args": []\n    }\n  }\n}` },
  };

  function drawSnippet() {
    const c = clients[clientTab];
    snipBox.innerHTML = '';
    snipBox.append(h('div', { class: 'muted small', style: 'margin-bottom:8px' }, c.hint),
      h('pre', { class: 'snip' }, c.text()),
      h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'btn fit primary', onclick: () => copy(c.text(), 'Setup copied for ' + c.name + '.') }, 'Copy setup')));
    out.querySelectorAll('.aitab button').forEach((b) => b.classList.toggle('on', b.dataset.k === clientTab));
  }

  async function test() {
    statusBox.className = 'aistat'; statusBox.textContent = 'Testing the MCP server...';
    try {
      const r = await B.invoke('mcp_test');
      statusBox.className = 'aistat ok'; statusBox.textContent = `Working: ${r.server} answered with ${r.tools.length} tools.`;
      toolsBox.innerHTML = ''; r.tools.forEach((t) => toolsBox.append(h('span', { class: 'chip' }, t)));
    } catch (e) { statusBox.className = 'aistat bad'; statusBox.textContent = String(e); }
  }

  const kinds = {
    endstone: { label: 'Build an Endstone mod (native plugin, optional live page)', make: (idea) => `Use the rimewright MCP server (call endstone_notes first).\n\nBuild an Endstone mod: ${idea || '<describe the mod>'}\n\nSteps:\n1. mod_scaffold with a short lowercase id (kind: plugin, or both if it needs a live page).\n2. Implement it in the mod's src\\plugin.cpp (and ui\\index.html for the page).\n3. mod_build and fix every compiler error until it builds.\n4. mod_install, then server_restart, then studio_logs to confirm it loaded without errors.\n5. Test it with studio_command and show me the log output.\n\nRules: never touch the permanent world, never invent Endstone APIs (read the notes), and only say it works after you saw it work in the logs${'\n'}or on the live page.` },
    pack: { label: 'Build a Minecraft pack (behavior / resource, .mcpack)', make: (idea) => `Use the rimewright MCP server.\n\nCreate a Minecraft Bedrock pack: ${idea || '<describe the pack>'}\n\nSteps:\n1. Write the pack (manifest.json with fresh UUIDs, scripts or JSON) in the MCPacks\\projects folder of my mods workspace.\n2. Zip it as a .mcpack in MCPacks\\dist.\n3. pack_import it and enable it for the selected world.\n4. server_restart and check studio_logs for pack errors.\n\nOnly report success after the logs are clean.` },
    run: { label: 'Start the server and check that it is healthy', make: () => `Use the rimewright MCP server.\n\n1. studio_status. If the server is stopped, server_start.\n2. Wait for it to be running, then read studio_logs and summarize warnings and errors.\n3. Tell me the tick state, who is online and which mods are loaded.\n\nDo not change any files.` },
    fix: { label: 'Fix a mod that fails to build or load', make: (idea) => `Use the rimewright MCP server.\n\nMy mod has a problem: ${idea || '<mod id and what goes wrong>'}\n\n1. mods_list to find it, then mod_build and read the compiler output.\n2. Fix the code, rebuild, mod_install, server_restart.\n3. studio_logs must show it loaded cleanly. Show me the final log lines.` },
  };

  function drawPrompt() { promptBox.value = kinds[kindSel.value].make(ideaBox.value.trim()); }

  B.register({
    id: 'ai', title: 'AI', order: 4, icon: ICON,
    async mount(root) {
      out = root;
      statusBox = h('div', { class: 'aistat' }, 'Not tested yet.'); toolsBox = h('div', { style: 'margin-top:10px' });
      snipBox = h('div', {});
      const tabs = h('div', { class: 'tabs aitab', style: 'margin-bottom:12px' }, ...Object.entries(clients).map(([k, c]) => h('button', { 'data-k': k, onclick: () => { clientTab = k; drawSnippet(); } }, c.name)));
      kindSel = h('select', { onchange: drawPrompt }, ...Object.entries(kinds).map(([k, v]) => h('option', { value: k }, v.label)));
      ideaBox = h('input', { placeholder: 'What should it do? e.g. show a live map of loaded chunks', oninput: drawPrompt });
      promptBox = h('textarea', { rows: 14, readonly: true, class: 'promptbox' });
      root.append(
        B.pageHeader(ICON, 'AI assistant', 'Let an AI write mods, build them, start your server and read the logs, all through Rimewright.'),
        h('div', { class: 'card', style: 'margin-bottom:14px' },
          h('div', { class: 'l muted small', style: 'margin-bottom:10px' }, '1  -  CONNECT YOUR AI'),
          h('div', { class: 'muted small', style: 'margin-bottom:10px' }, 'Rimewright includes an MCP server. Pick your AI app, copy the setup, and paste it where shown. Keep Rimewright open while the AI works so it can control the server.'),
          tabs, snipBox),
        h('div', { class: 'card', style: 'margin-bottom:14px' },
          h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;margin-bottom:10px' }, h('div', { class: 'l muted small' }, '2  -  TEST THE CONNECTION'), h('button', { class: 'btn fit', onclick: test }, 'Run test')),
          statusBox, toolsBox),
        h('div', { class: 'card' },
          h('div', { class: 'l muted small', style: 'margin-bottom:10px' }, '3  -  PROMPT BUILDER'),
          h('label', { class: 'f' }, 'Task'), kindSel, h('label', { class: 'f' }, 'Your idea'), ideaBox,
          h('label', { class: 'f' }, 'Paste this into your AI'), promptBox,
          h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn fit primary', onclick: () => copy(promptBox.value, 'Prompt copied. Paste it into your AI.') }, 'Copy prompt'), h('button', { class: 'btn fit', onclick: () => B.go('mods') }, 'Open Mods'))));
      try { info = await B.invoke('mcp_info'); } catch (e) {}
      drawSnippet(); drawPrompt();
    },
    async show() { try { info = await B.invoke('mcp_info'); drawSnippet(); } catch (e) {} },
  });
})();
