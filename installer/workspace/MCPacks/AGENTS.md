# Agent rules for MCPacks (Minecraft Bedrock packs and add-ons)

- Each add-on lives in `projects\<name>\`. Build output goes to `dist\`. Never write build output into a project's source folders.
- Use a modular TypeScript project with a reproducible Windows build script for script-API add-ons. Keep `manifest.json` uuids stable across builds.
- Never invent Bedrock API names, versions or behavior. Check the type definitions that ship with the pinned `@minecraft/server` version and the official documentation. Bedrock is not Java: do not assume Java mechanics.
- Do not claim an in-game test passed unless Minecraft actually ran it. Use the Rimewright MCP server to test on a real server: `pack_import` (enable: true) -> `server_restart` -> `studio_logs` / `studio_command`. State clearly when something could only be unit-tested.
- Keep a short `PROJECT_STATE.md` and `KNOWN_LIMITATIONS.md` in the project and update them as you work.
- Test on the disposable lab server only. Never touch a permanent world.
- Preserve working behavior of existing packs and stay compatible with other add-ons (never remove ticking areas or entities you did not create).
