# Roadmap

Where Rimewright is going. Items move up as they are built. Contributions and ideas are welcome.

## Now (shipped)
- Worlds, mods, packs, plugins, live mod pages, AI (MCP) page, Details pages with GitHub READMEs
- Boreal tick control page, per-mod settings, pages in their own windows
- Console Connect (DNS redirect and in-game server list for PlayStation, Xbox and Switch)
- Automatic updates

## Next: Profiles (several servers, side by side)

A **profile** is one complete server setup. Today the app has exactly one (the "instance"). The goal: create as many as you like, give each its own contents, and run several at the same time.

### What a profile contains
| part | today (single instance) | per profile |
|---|---|---|
| server folder (`bedrock_server.exe`, `server.properties`) | `%APPDATA%\dev.boreal.studio\server` | `%APPDATA%\dev.boreal.studio\profiles\<id>\server` |
| worlds | `server\worlds` | inside the profile's server folder |
| plugins and enabled state | `server\plugins`, `plugins\.disabled` | inside the profile |
| packs (`packs.json`, world pack files) | app data | inside the profile |
| mod settings | `mod_settings\<mod>.json` | `profiles\<id>\mod_settings` |
| Console Connect list | `config.json > consoles` | per profile (optional: shared) |
| port, game mode, difficulty, max players | `config.json` | per profile |
| enabled Studio mods | `config.json > enabled_mods` | per profile |

Shared across profiles: the mods folder (the mod source), the bundled Boreal plugin, appearance settings, update settings.

### Steps
1. **Data model.** `Config` gets `profiles: [{ id, name, icon, port, gamemode, difficulty, max_players, view_distance, level_name, enabled_mods, ... }]` and `active_profile`. Everything that reads `cfg.port`, `cfg.level_name`, `instance_dir()` goes through a `Profile` handle instead. A migration wraps today's settings into a profile called "Default" and keeps its folder, so nothing moves.
2. **Process model.** `Core` (one server child process, stdin, logs, tick state, players) becomes a map `profile id -> Core`. The stats loop, log buffers and `tick_cmd` / `server_send` take a profile id. Each server gets its own log ring and Boreal tick state.
3. **Ports.** Each profile owns a port pair (IPv4 and IPv6). New profiles pick the next free pair starting at 19132 / 19133; starting a profile checks the port is free and says which program holds it. Firewall rules are per executable, so they keep working; the installer rule for `bedrock_server.exe` is replaced by an app-side rule per profile folder (the existing "Allow network access" action).
4. **Disk.** Creating a profile copies the server files once from the "server source" (hard links where possible to save space; worlds are never shared). Cloning a profile copies its worlds, plugins and settings.
5. **UI.**
   - A profile switcher at the top of the sidebar (name, port, status dot).
   - A **Profiles** page: cards with start / stop / clone / delete, and an "all running" overview with CPU and memory per server.
   - Every page (Home, Worlds, Plugins, Terminal, Stats, Boreal) shows the data of the selected profile; the Terminal can pin a profile.
   - A profile can be started with the app (autostart list).
6. **Mods and MCP.** `mod.json` gets an optional `profiles` filter; mod settings are per profile. The local API and the MCP tools take an optional `profile` argument (default: the selected one). `studio_status` lists all profiles.
7. **Console Connect.** One DNS service for the whole PC; the server list can point to local profiles ("Survival (this PC, port 19134)").
8. **Tests.** Start two profiles at once on different ports, freeze one with Boreal, confirm the other keeps ticking; stop one, confirm the other is untouched; kill the app, confirm no orphan servers.

### Risks to settle early
- Two Boreal instances must not share `playerscale.txt` or other state files (they live in each server folder, so they do not).
- Memory use: each Bedrock server needs roughly 0.5-1.5 GB; the UI should show it before starting many.
- Windows asks for a firewall rule per server executable path; one prompt per profile unless the rule is added up front.

## Later
- Backups and restore points per world (scheduled, with a size limit)
- Remote access page (secure tunnel to the dashboard, view-only link)
- Mod and plugin store (browse GitHub releases tagged for Rimewright)
- Cross-play helper: show the join address and a QR code for friends
- Linux and macOS builds of the server tooling (the app shell already runs on them; Boreal hooks are Windows-only for now)
