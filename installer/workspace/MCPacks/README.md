# MCPacks: your own Minecraft packs and add-ons

```
MCPacks\
  projects\     one folder per add-on (behavior pack, resource pack and TypeScript source together)
  dist\         built .mcpack / .mcaddon files, ready to import
```

Same idea as `Endstone\` next to this folder, but for packs that run on the normal Bedrock engine (scripting API, entities, items, blocks, textures). Endstone mods are native server plugins and live in `..\Endstone\1.26.65\`.

## Workflow (works great with Codex or any AI coding agent)

1. Create `projects\<name>\` and let your AI agent build the add-on in it (open this folder or the project folder in Codex; it reads `AGENTS.md`).
2. Build to `dist\<name>.mcpack`.
3. Import and test through Rimewright's MCP server: `pack_import` (path of the `.mcpack`, `enable: true`), `server_restart`, then `studio_logs` to read script errors. Or in the app: Mods > Packs > drop the file.
4. To play it in your normal Minecraft: double-click the `.mcpack` file.

## Rimewright MCP

See `..\MCP-SETUP.md` for the one-line setup for Codex and Claude Code. Tools useful here: `studio_status`, `studio_logs`, `studio_command`, `server_restart`, `pack_import`, `packs_list`.
