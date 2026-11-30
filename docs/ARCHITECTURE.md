# Rimewright architecture

Desktop app (Tauri 2, Rust backend, plain-JS frontend) that runs a Bedrock Dedicated Server with Endstone and the Boreal tick plugin. No terminal windows are ever opened.

## Layout
| path | role |
|---|---|
| `src-tauri/src/main.rs` | config, server lifecycle, worlds, Minecraft scanning, Tauri command registration |
| `src-tauri/src/packs.rs` | mods folder, mcpack import/enable, installed-pack scanning |
| `src-tauri/src/net.rs` | local HTTP API (token + admin secret), updater, firewall rules |
| `src-tauri/src/bin/rimewright-mcp.rs` | MCP server (stdio JSON-RPC) so AI agents can build and test mods |
| `src-tauri/templates/` | Endstone mod scaffold (plugin.cpp, CMake, build.ps1, ui) |
| `ui/` | frontend: `js/core.js`, `ext.js`, `boot.js`, `js/modules/*` (one file per page) |
| `installer/` | Inno Setup script and `build.ps1` (one-file installer) |
| `docs/` | MOD_API.md, MCP.md, GETTING_STARTED.md, this file |

Data lives in `%APPDATA%\dev.boreal.studio` (identifier kept for compatibility): `config.json`, `api.json`, `packs.json`, and the server instance.

## Minecraft scanning (all accounts, all editions)
`bedrock_com_mojang()` in `main.rs` returns every `com.mojang` folder:
- `%APPDATA%\Minecraft Bedrock*` and `Minecraft Education*`, searched recursively (depth 6), so every `Users\<id>` account folder and `Users\Shared` is found;
- `%LOCALAPPDATA%\Packages\Microsoft.MinecraftUWP_8wekyb3d8bbwe` and `...MinecraftWindowsBeta_8wekyb3d8bbwe` (`LocalState\games\com.mojang`).

Commands:
- `scan_bedrock_worlds` reads `minecraftWorlds` of each folder; each entry carries `account` and `product`.
- `scan_bedrock_packs` reads `behavior_packs`, `resource_packs` and the `development_*` variants; reads `manifest.json` (comments stripped), resolves `pack.name` keys from `texts/en_US.lang`.

The UI groups results by product / account and has a search box. The scan is read-only.

## Import = real copy
`import_world` and `import_pack` copy into the app instance (`behavior_packs`, `resource_packs`, `worlds`). Originals are never moved or modified. Imported packs are recorded in `packs.json` and enabled per world through `world_behavior_packs.json` / `world_resource_packs.json`.

## Rules for changes
- Never touch `D:\Game\Boreal-Server\Boreal-World` (permanent world).
- Zip import uses `enclosed_name`; keep it. Local API needs the token; admin routes need the admin secret.
- Keep strings free of personal data (user names, gamertags).
- Release: bump version (tauri.conf.json, Cargo.toml, `installer\Rimewright.iss`), run `installer\build.ps1`, tag and publish a GitHub release; the in-app updater compares against the latest release of `B1progame/rimewright`.

## Console Connect
`src-tauri/src/dns.rs`: a small DNS server (UDP 53) for the home network. Names in the redirect list (Bedrock featured servers) get this PC's address; AAAA gets an empty answer; everything else is forwarded to an upstream resolver. Only private-network clients are answered. If Windows holds `0.0.0.0:53` (Internet Connection Sharing, Hyper-V), it binds each private IPv4 of the PC instead.
`plugins/lobby`: the Python Endstone plugin `rimewright_lobby` (built into a wheel by `build_wheel.py`, embedded in the app). On join it shows the server list from `plugins/rimewright_lobby/config.json`, written by the app (`lobby_apply`), and transfers the player with `Player.transfer`.

## Plugins on/off
A plugin is disabled by moving its file to `plugins/.disabled/`. Boreal is re-installed on every start unless its file is in `.disabled`.

See `ROADMAP.md` for the planned profile system (several servers at once).
