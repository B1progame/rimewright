# Agent rules for Endstone mods

- Each mod lives in `1.26.65\<mod-id>\` (Minecraft 1.26.65, Endstone 0.11.16, Windows x64). A mod is a folder with `mod.json`, `src\plugin.cpp`, optional `ui\index.html` (live page inside Rimewright), `CMakeLists.txt` and `build.ps1`.
- Create new mods with the Rimewright MCP tool `mod_scaffold` (or Rimewright > Mods > New mod, or `New-Endstone-Mod.bat`). Build with `mod_build`, install with `mod_install`, then `server_restart` and read `studio_logs`.
- Call the MCP tool `endstone_notes` first: it explains the layout, the live page SDK and the workflow.
- Never invent function names, addresses or signatures for native hooks. Verify them against the exact server binary; hook sites must be verified byte-for-byte before installing (see the Boreal repo, `tools\re` and `docs\ARCHITECTURE.md`).
- Do not claim a mod works without evidence from the server log or the live page. Test on a disposable world only.
- Builds go to `%LOCALAPPDATA%\Rimewright\build`; do not put build output in this folder (OneDrive and iCloud sync read it).
