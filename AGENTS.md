# Rimewright: guide for AI agents

Read `docs/ARCHITECTURE.md` first. Related: `docs/MOD_API.md`, `docs/MCP.md`.

- Build: `cd src-tauri; cargo build --release` (target dir is set in `.cargo/config.toml`).
- Installer: `installer\build.ps1` (needs Inno Setup 6).
- Scanning must cover all Minecraft accounts and editions; imports are copies, originals untouched.
- Do not create git branches; work on the current one.
- Never touch the permanent world; use the lab instance.
- Workspace for mods: `Documents\1MInecraft-mods` (`STRUCTURE.md` in `Endstone\` explains version upgrades).
