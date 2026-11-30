# Third-party notices

Rimewright is MIT licensed (see `LICENSE`). It includes or builds on the following. Please check the upstream licenses for the exact terms.

| component | use | license | source |
|---|---|---|---|
| Boreal plugin (`src-tauri/assets/boreal.dll`) | bundled tick plugin, built from [B1progame/boreal](https://github.com/B1progame/boreal) | MIT | https://github.com/B1progame/boreal |
| funchook (`src-tauri/assets/funchook.dll`) | function hooking library used by Boreal, redistributed unmodified | GPL-2.0 with linking exception | https://github.com/kubo/funchook |
| diStorm3 | disassembler used by funchook | BSD-3-Clause | https://github.com/gdabah/distorm |
| Endstone | Bedrock server plugin framework (not bundled; the user supplies it) | Apache-2.0 | https://github.com/EndstoneMC/endstone |
| Tauri, tao, wry, window-vibrancy | desktop shell | MIT / Apache-2.0 | https://github.com/tauri-apps |
| Rust crates (serde, sysinfo, ureq, tiny_http, zip, sha2, base64 ...) | backend | MIT and/or Apache-2.0 | see `src-tauri/Cargo.lock` |
| Microsoft Edge WebView2 | web view (system component, not bundled) | Microsoft license | https://developer.microsoft.com/microsoft-edge/webview2 |
| Inno Setup | builds the installer (not included in it) | Inno Setup license | https://jrsoftware.org/isinfo.php |
| MCXboxBroadcast (optional, downloaded by the user on request, never bundled) | "Join from the Friends tab" method of Console Connect, run as a separate program | GPL-3.0 | https://github.com/MCXboxBroadcast/Broadcaster |
| BedrockConnect (idea and DNS method) | Console Connect follows the same approach; no code is used | GPL-3.0 | https://github.com/Pugmatt/BedrockConnect |

The Boreal tick plugin is an independent implementation inspired by [ForestOfLight/Boreal](https://github.com/ForestOfLight/Boreal).

Minecraft and Bedrock Dedicated Server are products of Mojang AB / Microsoft and are **not** distributed with Rimewright. Rimewright is not affiliated with or endorsed by Mojang, Microsoft or the Endstone project.
