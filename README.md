<div align="center">

<img src="assets/branding/rimewright-1024.png" width="120" alt="Rimewright logo">

# Rimewright

**A modern desktop launcher for Minecraft Bedrock servers, with Java-style tick control, mods, packs and live mod pages.**

Rust + Tauri &nbsp;|&nbsp; Bedrock 1.26.65.1 &nbsp;|&nbsp; Endstone 0.11.16 &nbsp;|&nbsp; Windows 10/11

</div>

![Home](docs/screenshots/home.png)

## Why

Running a Bedrock server usually means terminals, config files and copied folders. Rimewright is one app: install the server, pick or create a world, hit the power button, freeze time like Java Edition's `/tick`, and extend everything with mods. It never opens a console window.

## Features

| | |
|---|---|
| **One-click server** | Install the Bedrock server and the [Boreal](https://github.com/B1progame/boreal) tick plugin, start and stop it gracefully, live console inside the app. |
| **Java-style tick control** | Freeze the world (not yourself), step N ticks, sprint, change the tick rate. Buttons and a slider on the dashboard, `/btick` in game. |
| **Worlds with previews** | World cards with preview images, a new-world creator (name, seed, mode, difficulty) and importing from Minecraft (always a copy, your original is never touched). |
| **Mods and packs** | Enable, disable and import Endstone plugins, Studio mods and `.mcpack` / `.mcaddon` / `.zip` behavior and resource packs. Nothing is ever deleted, only moved aside. |
| **Live mod pages** | A mod can ship its own page that appears in the sidebar, receives live events and images from the running server, and can send commands. A world-map mod is just an image your plugin posts every second. |
| **Build mods with AI** | `rimewright-mcp.exe` is a Model Context Protocol server: an AI assistant can scaffold, build, install, restart and verify Endstone mods. |
| **Stats** | CPU, memory, tick rate and time per tick with live charts, player list, uptime. |
| **Command palette** | `Ctrl+K` jumps anywhere and runs actions (freeze, step, start...). |
| **Acrylic / Mica** | See-through window materials with adjustable tint and panel opacity, accent colors, animations you can switch off. |
| **Updates** | In-app update check against GitHub releases. Nothing is sent until you click. |
| **Network setup** | One click (or the installer) adds Windows Firewall rules for private and public networks so Windows stops asking every time. |

![About](docs/screenshots/about.png)

## Install

Download `Rimewright-Setup-x.y.z.exe` from the [Releases](https://github.com/B1progame/rimewright/releases) page and run it, or build it yourself (below).

You need a Bedrock Dedicated Server 1.26.65.1 folder and an Endstone 0.11.16 launcher (`endstone.exe`). Point the app at them under **Settings > Paths**; **Install server** copies the server into the app's own instance folder.

## Mods

A Studio mod is a folder with a `mod.json`:

```json
{
  "id": "world-map",
  "name": "World Map",
  "version": "0.1.0",
  "description": "Live top-down map",
  "plugin": "world_map.dll",
  "page": "ui/index.html",
  "permissions": ["events", "console"]
}
```

- `plugin` is an Endstone native plugin loaded by the server.
- `page` is an HTML page shown inside the app. It talks to the app with the tiny SDK served at `/sdk.js`.
- Plugins reach the app through `studio.h` (events and frames) using the `BOREAL_STUDIO_API` / `BOREAL_STUDIO_TOKEN` environment variables the app hands to the server.

Full reference: [docs/MOD_API.md](docs/MOD_API.md).

![A live mod page](docs/screenshots/mod-page.png)

## Build with AI (MCP)

Register `rimewright-mcp.exe` in your AI client as a stdio MCP server. Tools: `studio_status`, `studio_logs`, `studio_command`, `server_start`, `server_stop`, `server_restart`, `mods_list`, `mod_scaffold`, `mod_build`, `mod_install`, `mod_disable`, `packs_list`, `pack_import`, `endstone_notes`. The assistant scaffolds a mod from the template, builds it, installs it, restarts the server and reads the logs to check that it works. See [docs/MCP.md](docs/MCP.md).

## Build from source

Requirements: Rust (stable, MSVC), WebView2 (included in Windows 11), Visual Studio Build Tools; for the installer, [Inno Setup 6](https://jrsoftware.org/isinfo.php).

```powershell
cd src-tauri
cargo build --release        # rimewright.exe and rimewright-mcp.exe
..\installer\build.ps1       # also produces dist\Rimewright-Setup-x.y.z.exe
```

Layout: `src-tauri/src` Rust backend (`main.rs` server and worlds, `packs.rs` mods and packs, `net.rs` local API and updater), `ui/` frontend (plain JavaScript modules in `ui/js/modules`, add a page by adding a file that calls `Boreal.register`), `installer/` Inno Setup script.

## Security notes

- The local API listens on `127.0.0.1` only and needs a per-session token. Mods get a token, not admin rights; the `console` permission in `mod.json` is required to send commands.
- Imported archives are extracted with path-traversal protection. Worlds are copied, never moved. Removed plugins and packs are moved aside, never deleted.
- Tick commands from the UI are validated against a strict allow-list.

## License

MIT. Minecraft is a trademark of Mojang AB. This project is not affiliated with Mojang or Microsoft.
