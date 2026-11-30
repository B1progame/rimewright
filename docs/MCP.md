# Rimewright MCP server

`rimewright-mcp.exe` speaks the Model Context Protocol over stdio. Rimewright must be running for the server-control tools; scaffolding and building work without it.

## Register it

Claude Code:

```powershell
claude mcp add rimewright -- "C:\Program Files\Rimewright\rimewright-mcp.exe"
```

Any other client: add a stdio server whose command is the path to `rimewright-mcp.exe`.

## Tools

| tool | what it does |
|---|---|
| `studio_status` | server phase, tick state, players, selected world |
| `studio_logs` | console output since a log index |
| `studio_command` | run a server console command |
| `server_start` / `server_stop` / `server_restart` | control the server (restart is needed to load plugins) |
| `worlds_list` / `world_create` / `world_select` | see which world the server will load, create a disposable world, switch (server must be stopped; worlds named in `ai_protected_worlds` in `config.json` cannot be selected) |
| `lab_start` | one call: create a fresh `lab-<time>` world, select it and start the server. Use this for tests so the permanent world is never touched |
| `server_start` with `world` | select that world, then start |
| `mods_list` | Studio mods with built / installed state |
| `mod_scaffold` | create a mod from the template (`kind`: plugin, page or both) |
| `mod_build` | run the mod's `build.ps1` (clang-cl, CMake, Ninja; hidden), returns the output tail |
| `mod_install` / `mod_disable` | enable or disable a mod (plugin copied in or moved aside) |
| `packs_list` / `pack_import` | list packs; import a `.mcpack` / `.mcaddon` / folder and optionally enable it for the selected world |
| `endstone_notes` | cheat sheet for mod layout, Endstone and the live page SDK |

## Suggested prompt

> Use the rimewright MCP server. Scaffold a mod called `world-map` (kind both) that renders a top-down map of the loaded chunks every second and shows it on its live page. Build it, install it, restart the server and check the logs. Do not say it works until the live page shows an image.

## Safety

The admin endpoints used by this server need a separate admin secret that only lives in `%APPDATA%\dev.boreal.studio\api.json`; it is never passed to mods. Any program running as your Windows user can read that file, the same trust level as the app itself.

## When the AI app says "Transport closed"
The AI app keeps its connection to the MCP program from the moment it started. Updating Rimewright replaces that program, so the old connection ends. Restart the AI app (or reconnect the server in its MCP settings) after every Rimewright update.

If the tools answer "Rimewright is not running" although the app is open, the AI app started the MCP server without the usual Windows variables. Rimewright 0.3.8 and newer look in USERPROFILE too. You can also set the data folder explicitly (Codex `config.toml`, forward slashes are fine):

```toml
[mcp_servers.rimewright.env]
RIMEWRIGHT_DATA = 'C:/Users/<you>/AppData/Roaming/dev.boreal.studio'
```
