# Connect your AI agent to Rimewright (MCP)

The MCP server is one file: `rimewright-mcp.exe`.

- Built from source: `src-tauri\target\release\rimewright-mcp.exe` (or wherever your cargo target dir is)
- After installing Rimewright: `C:\Program Files\Rimewright\rimewright-mcp.exe`

## Codex

Add to `%USERPROFILE%\.codex\config.toml` (or run `codex mcp add rimewright -- <path to rimewright-mcp.exe>`):

```toml
[mcp_servers.rimewright]
command = "C:\\Program Files\\Rimewright\\rimewright-mcp.exe"
```

## Claude Code

```powershell
claude mcp add rimewright -- "C:\Program Files\Rimewright\rimewright-mcp.exe"
```

## Tools

`studio_status`, `studio_logs`, `studio_command`, `server_start`, `server_stop`, `server_restart`, `mods_list`, `mod_scaffold`, `mod_build`, `mod_install`, `mod_disable`, `packs_list`, `pack_import`, `endstone_notes`.

Rimewright must be running for the server tools. Scaffolding and building work without it.
