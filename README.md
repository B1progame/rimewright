<div align="center">

<img src="assets/branding/rimewright-1024.png" width="132" alt="Rimewright logo">

# Rimewright

### The modern control room for your Minecraft Bedrock server.

Install it, launch it, **freeze time like Java Edition**, and extend it with mods, packs and live pages. All in one window, never a console.

[![Rust](https://img.shields.io/badge/Rust-stable-f74c00?logo=rust&logoColor=white)](https://www.rust-lang.org)
[![Tauri](https://img.shields.io/badge/Tauri-2-24c8db?logo=tauri&logoColor=white)](https://tauri.app)
[![Bedrock](https://img.shields.io/badge/Bedrock-1.26.65.1-5eead4)](#compatibility)
[![Endstone](https://img.shields.io/badge/Endstone-0.11.16-7c9cff)](https://github.com/EndstoneMC/endstone)
[![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078d4?logo=windows&logoColor=white)](#install)
[![License: MIT](https://img.shields.io/badge/License-MIT-green)](LICENSE)

[Install](#install) · [Features](#features) · [Create a mod](#create-your-first-mod) · [Mod API](docs/MOD_API.md) · [AI / MCP](docs/MCP.md) · [Build](#build-from-source)

<br>

![Rimewright home](docs/screenshots/home.png)

</div>

---

## Why Rimewright

Running a Bedrock server normally means terminals, hand-edited config files and copied folders. Rimewright replaces all of that with one app that looks like it belongs on your desktop: a power button, a live console, worlds with preview images, and a plugin system that even lets a mod draw its own page inside the app.

It ships with **[Boreal](https://github.com/B1progame/boreal)**, the plugin that brings Java's `/tick` to Bedrock: the world freezes, *you* keep moving, and arrows, tridents and ender pearls hang in the air until you step or unfreeze.

## Features

<table>
<tr>
<td width="50%" valign="top">

**One-click server**<br>
Install the Bedrock server and the Boreal plugin, start and stop gracefully, live console and stats inside the app. No terminal window, ever.

**Java-style tick control**<br>
Freeze, step, sprint and change the tick rate from buttons, a slider or `/btick` in game. Walk, build and shoot while the world is frozen.

**Worlds with previews**<br>
World cards with preview images, a new-world creator (name, seed, mode, difficulty) and import from Minecraft. Imports are always a copy, your original is never touched.

</td>
<td width="50%" valign="top">

**Mods and packs**<br>
Enable, disable and import Endstone plugins, Studio mods and `.mcpack` / `.mcaddon` / `.zip` packs. Nothing is ever deleted, only moved aside.

**Live mod pages**<br>
A mod ships its own page that appears in the sidebar and receives live events and images from the running server: a world map is just an image your plugin posts every second.

**Build mods with AI**<br>
`rimewright-mcp.exe` is a Model Context Protocol server. An AI agent (Codex, Claude Code ...) can scaffold, build, install, restart and verify mods and packs for you.

</td>
</tr>
<tr>
<td valign="top">

**Command palette**<br>
`Ctrl+K` jumps to any page or runs an action: start, freeze, step 20, sprint 100.

**Stats**<br>
CPU, memory, tick rate and time per tick with live charts, player list and uptime.

</td>
<td valign="top">

**Acrylic and Mica**<br>
See-through window materials with adjustable tint and panel opacity, accent colors, animations you can switch off.

**Network setup and updates**<br>
One click adds Windows Firewall rules for private and public networks. Manual update check against GitHub releases.

</td>
</tr>
</table>

![About](docs/screenshots/about.png)

## Install

1. Download `Rimewright-Setup-x.y.z.exe` (the all-in-one installer) from the [Releases](https://github.com/B1progame/rimewright/releases) page, or build it yourself ([below](#build-from-source)).
2. Run it. It installs the app and the MCP server, and (optional tasks) creates the mod workspace in *Documents\Rimewright Workspace* and adds the firewall rules.
3. Start Rimewright, open **Settings > Paths**, point it at your Bedrock server folder and your Endstone launcher, press **Install server** on the Home page, then the power button.

> The installer does not bundle the Bedrock server or Endstone. Rimewright copies them from the folders you choose.

## Create your first mod

Two kinds, pick by what you want to change:

| | **Endstone mod** | **Minecraft pack (mcpack)** |
|---|---|---|
| What it is | Native plugin that runs inside the server (C++) | Behavior / resource pack and script add-on (JSON, TypeScript) |
| Can change | Server logic, commands, ticking, internals | Entities, items, blocks, textures, scripted gameplay |
| Needs | Endstone server + Visual Studio C++ | Nothing special; works in the normal game, realms and servers |
| Start with | **Mods > New mod** (or the `mod_scaffold` MCP tool) | A folder in `MCPacks\projects\<name>` |
| Test with | `build.ps1` > enable in **Mods** > restart | `.mcpack` > **Mods > Packs** or `pack_import` |

The full walkthrough, including ready-to-paste prompts for an AI agent, is in **[docs/GETTING_STARTED.md](docs/GETTING_STARTED.md)**.

## How it fits together

```mermaid
flowchart LR
    subgraph App["Rimewright (Rust + Tauri)"]
        UI["UI modules<br/>Home · Worlds · Mods · Terminal · Stats"]
        API["Local API<br/>127.0.0.1 + token"]
        UI <--> API
    end
    subgraph Server["Bedrock server (Endstone)"]
        Boreal["Boreal<br/>/btick"]
        Mods["Your Endstone mods"]
    end
    MCP["rimewright-mcp.exe<br/>AI agent tools"]
    Pages["Mod pages<br/>live events and images"]
    App -- "start / stop / console" --> Server
    Mods -- "events, frames" --> API
    API --> Pages
    MCP -- "admin API" --> API
    Agent(["Codex · Claude Code"]) --> MCP
```

## Mods in one minute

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

The page talks to the app through a tiny SDK, the plugin pushes data with one C++ call:

```js
Rimewright.on(e => console.log(e));          // events from your plugin
img.src = Rimewright.frameUrl();             // live image from your plugin
Rimewright.command('say hello');             // needs the "console" permission
```

```cpp
studio::postEvent("{\"type\":\"players\",\"count\":3}");
studio::postFrame(pngBytes);
```

Reference: [docs/MOD_API.md](docs/MOD_API.md).

## Build with AI

Register `rimewright-mcp.exe` in your agent ([setup](docs/MCP.md)) and it gets 14 tools: `studio_status`, `studio_logs`, `studio_command`, `server_start`, `server_stop`, `server_restart`, `mods_list`, `mod_scaffold`, `mod_build`, `mod_install`, `mod_disable`, `packs_list`, `pack_import`, `endstone_notes`.

> *"Scaffold an Endstone mod called world-map, build it, install it, restart the server and check the logs. Do not say it works until the live page shows an image."*

## Build from source

Requirements: Rust (stable, MSVC), Visual Studio Build Tools, WebView2 (included in Windows 11). For the installer: [Inno Setup 6](https://jrsoftware.org/isinfo.php).

```powershell
cd src-tauri
cargo build --release          # rimewright.exe and rimewright-mcp.exe
..\installer\build.ps1         # also builds dist\Rimewright-Setup-x.y.z.exe
```

<details>
<summary><b>Project layout</b></summary>

| path | what |
|---|---|
| `src-tauri/src/main.rs` | server lifecycle, worlds, config, plugins |
| `src-tauri/src/packs.rs` | Studio mods, `.mcpack` import, mod creator |
| `src-tauri/src/net.rs` | local mod API, admin API, updater, firewall |
| `src-tauri/src/bin/rimewright-mcp.rs` | the MCP server |
| `src-tauri/templates/` | mod template (plugin, SDK header, page, build script) |
| `ui/` | frontend: plain JavaScript modules in `ui/js/modules`, add a page by adding a file that calls `Boreal.register` |
| `installer/` | Inno Setup script and the workspace template |

</details>

## Compatibility

| | |
|---|---|
| Bedrock Dedicated Server | 1.26.65.1 (exact build) |
| Endstone | 0.11.16 |
| OS | Windows 10 / 11 x64 |

Native plugins are tied to one exact server build. See [Upgrading](https://github.com/B1progame/boreal/blob/main/docs/UPGRADING.md) for what to do when Minecraft updates.

## Security

- The local API listens on `127.0.0.1` only and needs a per-session token. Mods get a token, not admin rights; sending commands needs the `console` permission in `mod.json`.
- Archives are extracted with path-traversal protection. Worlds are copied, never moved. Removed plugins and packs are moved aside, never deleted.
- UI tick commands are checked against a strict allow-list.

## Roadmap

- [x] Install, start, stop, console, stats
- [x] Java-style tick control (Boreal)
- [x] Mods, packs, live pages, MCP server, installer
- [ ] Redstone parity mod (Java redstone and pistons on Bedrock)
- [ ] Mod marketplace page and one-click mod updates
- [ ] Multi-server profiles

## License

MIT. Minecraft is a trademark of Mojang AB. Rimewright is not affiliated with Mojang or Microsoft.

---

Made by **B1progame** (aka Benji).
