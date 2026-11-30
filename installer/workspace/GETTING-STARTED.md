# Getting started: your first mod

Two kinds of mods. They live in different folders and use different tools.

| | **A. Endstone mod** | **B. Minecraft pack (mcpack)** |
|---|---|---|
| What | Native plugin that runs **inside the server** (C++) | Behavior / resource pack and script add-on (JSON + TypeScript) |
| Change | Server logic, commands, ticking, engine internals, live app pages | Entities, items, blocks, recipes, textures, scripted gameplay |
| Where players run it | Only on your Endstone server (vanilla clients can join) | Anywhere: singleplayer, realms, servers |
| Folder | `Endstone\1.26.65\<mod-id>\` | `MCPacks\projects\<name>\` |
| Needs | Visual Studio with the C++ workload, git | A text editor, Node.js for TypeScript |
| Limits | Tied to one exact server build | Only what the scripting API and data formats expose |

**Not sure?** If it only needs new items, mobs, blocks or scripted rules: make a pack (B). If it needs to change how the server itself behaves (ticking, redstone, networking) or needs a live page in Rimewright: make an Endstone mod (A).

Both have a rules file for AI agents (`AGENTS.md`) and share the same MCP server, so Codex or Claude Code can do most of the work. Connect it first: [MCP-SETUP.md](MCP-SETUP.md).

---

## A. Create an Endstone mod

1. **Create it.** In Rimewright: **Mods > New mod** (type "Plugin + live page"). Or double-click `New-Endstone-Mod.bat` in your Endstone folder, or ask your AI agent to call the `mod_scaffold` tool. You get `Endstone\1.26.65\<id>\` with:
   - `mod.json` (name, version, permissions)
   - `src\plugin.cpp` (your plugin: `onEnable`, `onCommand`, events, scheduler)
   - `src\studio.h` (one-line calls to push events and images to your page)
   - `ui\index.html` (optional live page shown inside Rimewright)
   - `CMakeLists.txt`, `build.ps1`
2. **Edit** `src\plugin.cpp` (and `ui\index.html`). The scaffold already has a working command and a once-per-second event to your page.
3. **Build.** Run `build.ps1` in the mod folder (or the `mod_build` tool). First build downloads Endstone and takes a few minutes; the DLL appears next to `mod.json`. Builds go to `%LOCALAPPDATA%\Rimewright\build`, never into your synced folder.
4. **Enable.** Rimewright > **Mods**, switch the mod on (this copies the DLL into the server's `plugins` folder). Restart the server.
5. **Test.** Run its command in game (the scaffold registers `/<id without dashes>`), open its page under **YOUR MODS** in the sidebar, read the **Terminal** for errors.

**With an AI agent** (paste into Codex or Claude Code, folder `Endstone\`):

> Use the rimewright MCP server. Call `endstone_notes` first. Scaffold a mod `my-mod` (kind both) that does X. Build it with `mod_build`, install it with `mod_install`, restart with `server_restart`, then read `studio_logs`. Do not say it works until the log or the live page proves it.

---

## B. Create an mcpack (add-on)

1. **Create a project folder**: `MCPacks\projects\<name>\`. Typical layout:

   ```
   <name>\
     behavior_pack\   manifest.json  entities\  items\  blocks\  scripts\main.js
     resource_pack\   manifest.json  textures\  texts\
     src\             TypeScript source (compiled to behavior_pack\scripts)
   ```

   Every pack needs a `manifest.json` with a unique `uuid`, a `version` and a module (`data` for behavior packs, `script` for script add-ons, `resources` for resource packs). Keep the uuids stable across builds.
2. **Write it** (JSON data files and/or TypeScript against `@minecraft/server`; pin the API version your game supports and check its type definitions rather than guessing names).
3. **Build** to `MCPacks\dist\<name>.mcpack` (a zip of the pack folder with a `.mcpack` extension; for a combined add-on, zip the behavior and resource pack together as `.mcaddon`).
4. **Test on the lab server.** Rimewright > **Mods > Packs**: drop the file in, switch it on for the selected world, restart the server. Or let your agent do it: `pack_import` (with `enable: true`), `server_restart`, `studio_logs`.
5. **Play it for real.** Double-click the `.mcpack` and Minecraft imports it into your game.

**With an AI agent** (folder `MCPacks\`):

> Use the rimewright MCP server. Create an add-on in `projects\my-addon` that does X. Use TypeScript with a reproducible build script, pin the `@minecraft/server` version, build to `..\dist\my-addon.mcpack`. Test it on the lab server with `pack_import` (enable: true), `server_restart` and `studio_logs`. State clearly what was actually run in the game and what was only unit-tested.

---

## Where things are

| what | where |
|---|---|
| Your Endstone mods | `Endstone\1.26.65\` |
| Your packs and add-ons | `MCPacks\projects\` (source) and `MCPacks\dist\` (built files) |
| Rules for AI agents | `Endstone\AGENTS.md`, `MCPacks\AGENTS.md` |
| New Minecraft version? | `Endstone\STRUCTURE.md` (upgrade playbook) |
| MCP setup | [MCP-SETUP.md](MCP-SETUP.md) |
| Mod API reference | the Rimewright repo, docs/MOD_API.md |
