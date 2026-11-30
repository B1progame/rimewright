# Endstone mods

One folder per Minecraft version, one folder per mod.

```
Endstone\
  1.26.65\          finished / working mods for Minecraft 1.26.65 (each mod = its own folder with a mod.json)
  NEW\              start a new mod here (or let Rimewright / your AI create it for you)
  _template\        the project template new mods are made from
  New-Endstone-Mod.bat   double-click to create a new mod from the template
```

## Create a new mod

Pick one:

1. **In Rimewright:** Mods > *New mod*. It creates the folder in `1.26.65\`, ready to build.
2. **With your AI assistant:** connect `rimewright-mcp.exe` and ask it to scaffold, build and install a mod (tool `mod_scaffold`).
3. **By hand:** double-click `New-Endstone-Mod.bat`.

Each mod folder contains `mod.json`, `src\plugin.cpp` (the Endstone plugin), `ui\index.html` (an optional live page shown inside Rimewright), `CMakeLists.txt` and `build.ps1`. Run `build.ps1` (or the `mod_build` tool); the plugin DLL appears next to `mod.json`. Builds go to `%LOCALAPPDATA%\Rimewright\build`, not into this folder, so OneDrive and the iCloud sync scripts only see your source.

## Enable a mod

Rimewright > Mods > switch it on, then restart the server. Rimewright uses `1.26.65\` as its mods folder (Settings > Paths > Mods folder).

## When Minecraft updates

Make a new version folder (for example `1.27.0\`), copy the mods you want to carry over and rebuild them: native Endstone plugins are tied to an exact server build. Point Rimewright's mods folder at the new version folder.

## Existing mods

The Boreal tick plugin (`/btick`) is built into Rimewright and its source lives in `APPS\Boreal\Boreal`.
