// rimewright-mcp: a Model Context Protocol server (stdio, newline-delimited JSON-RPC) that lets an AI assistant build and run Endstone mods through
// Rimewright. Register it in your AI client as a command: rimewright-mcp.exe
use serde_json::{json, Value};
use std::fs;
use std::io::{self, BufRead, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const T_PLUGIN: &str = include_str!("../../templates/plugin.cpp");
const T_STUDIO: &str = include_str!("../../templates/studio.h");
const T_CMAKE: &str = include_str!("../../templates/CMakeLists.txt");
const T_BUILD: &str = include_str!("../../templates/build.ps1");
const T_UI: &str = include_str!("../../templates/ui_index.html");

/// Where the app keeps api.json. AI apps often start MCP servers with a trimmed environment, so APPDATA may be missing:
/// RIMEWRIGHT_DATA overrides everything, then APPDATA, then USERPROFILE\AppData\Roaming, then HOMEDRIVE/HOMEPATH.
fn data_dir() -> PathBuf {
    if let Ok(d) = std::env::var("RIMEWRIGHT_DATA") {
        if !d.is_empty() {
            return PathBuf::from(d);
        }
    }
    let mut candidates: Vec<PathBuf> = vec![];
    if let Ok(a) = std::env::var("APPDATA") {
        candidates.push(PathBuf::from(a));
    }
    if let Ok(u) = std::env::var("USERPROFILE") {
        candidates.push(PathBuf::from(u).join("AppData").join("Roaming"));
    }
    if let (Ok(d), Ok(h)) = (std::env::var("HOMEDRIVE"), std::env::var("HOMEPATH")) {
        candidates.push(PathBuf::from(format!("{d}{h}")).join("AppData").join("Roaming"));
    }
    let found = candidates.iter().map(|c| c.join("dev.boreal.studio")).find(|p| p.join("api.json").exists());
    found.or_else(|| candidates.first().map(|c| c.join("dev.boreal.studio"))).unwrap_or_else(|| PathBuf::from("dev.boreal.studio"))
}
fn read_json(p: &Path) -> Value {
    fs::read_to_string(p).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(Value::Null)
}
fn mods_dir() -> PathBuf {
    if let Ok(s) = admin_get("status") {
        if let Some(d) = s["mods_dir"].as_str() {
            return PathBuf::from(d);
        }
    }
    let cfg = read_json(&data_dir().join("config.json"));
    match cfg["mods_dir"].as_str().filter(|s| !s.is_empty()) {
        Some(d) => PathBuf::from(d),
        None => data_dir().join("mods"),
    }
}
fn instance_dir() -> PathBuf {
    if let Ok(s) = admin_get("status") {
        if let Some(d) = s["instance"].as_str() {
            return PathBuf::from(d);
        }
    }
    let cfg = read_json(&data_dir().join("config.json"));
    match cfg["instance_dir"].as_str().filter(|s| !s.is_empty()) {
        Some(d) => PathBuf::from(d),
        None => data_dir().join("server"),
    }
}
fn api() -> Result<(String, String), String> {
    let v = read_json(&data_dir().join("api.json"));
    let port = v["port"].as_u64().ok_or("Rimewright is not running (no api.json). Start the app first.")?;
    Ok((format!("http://127.0.0.1:{port}/api/v1/admin"), v["admin"].as_str().unwrap_or("").to_string()))
}
fn admin_get(path: &str) -> Result<Value, String> {
    let (base, admin) = api()?;
    ureq::get(&format!("{base}/{path}")).set("X-Boreal-Admin", &admin).timeout(std::time::Duration::from_secs(10)).call().map_err(|e| format!("Rimewright did not answer: {e}"))?.into_json().map_err(|e| e.to_string())
}
fn admin_post(path: &str, body: Value) -> Result<Value, String> {
    let (base, admin) = api()?;
    match ureq::post(&format!("{base}/{path}")).set("X-Boreal-Admin", &admin).timeout(std::time::Duration::from_secs(20)).send_json(body) {
        Ok(r) => r.into_json().map_err(|e| e.to_string()),
        Err(ureq::Error::Status(_, r)) => Err(r.into_json::<Value>().ok().and_then(|v| v["error"].as_str().map(String::from)).unwrap_or("request failed".into())),
        Err(e) => Err(format!("Rimewright did not answer: {e}")),
    }
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 40 && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_') && id.chars().next().map(|c| c.is_ascii_lowercase()).unwrap_or(false)
}
fn camel(id: &str) -> String {
    id.split(|c| c == '-' || c == '_').filter(|p| !p.is_empty()).map(|p| p[..1].to_uppercase() + &p[1..]).collect::<String>() + "Plugin"
}
fn fill(t: &str, id: &str, name: &str, desc: &str) -> String {
    let plug = id.replace('-', "_");
    let cmd: String = id.chars().filter(|c| c.is_ascii_alphanumeric()).take(16).collect();
    t.replace("{{ID_PLUGIN}}", &plug).replace("{{ID_CMD}}", &cmd).replace("{{ID}}", id).replace("{{CLASS}}", &camel(id)).replace("{{NAME}}", name).replace("{{DESCRIPTION}}", &desc.replace('"', "'"))
}

fn scaffold(a: &Value) -> Result<String, String> {
    let id = a["id"].as_str().unwrap_or("");
    if !valid_id(id) {
        return Err("id must be lowercase letters, digits, - or _ (start with a letter, max 40)".into());
    }
    let name = a["name"].as_str().unwrap_or(id);
    let desc = a["description"].as_str().unwrap_or("A Rimewright mod");
    let kind = a["kind"].as_str().unwrap_or("both");
    let dir = mods_dir().join(id);
    if dir.exists() {
        return Err(format!("{} already exists", dir.display()));
    }
    fs::create_dir_all(dir.join("src")).map_err(|e| e.to_string())?;
    let plugin = kind == "plugin" || kind == "both";
    let page = kind == "page" || kind == "both";
    let plug = id.replace('-', "_");
    let mut manifest = json!({ "id": id, "name": name, "version": "0.1.0", "author": "", "description": desc, "permissions": ["events"] });
    if plugin {
        manifest["plugin"] = json!(format!("{plug}.dll"));
        fs::write(dir.join("src").join("plugin.cpp"), fill(T_PLUGIN, id, name, desc)).map_err(|e| e.to_string())?;
        fs::write(dir.join("src").join("studio.h"), fill(T_STUDIO, id, name, desc)).map_err(|e| e.to_string())?;
        fs::write(dir.join("CMakeLists.txt"), fill(T_CMAKE, id, name, desc)).map_err(|e| e.to_string())?;
        fs::write(dir.join("build.ps1"), fill(T_BUILD, id, name, desc)).map_err(|e| e.to_string())?;
    }
    if page {
        manifest["page"] = json!("ui/index.html");
        manifest["permissions"] = json!(["events", "console"]);
        fs::create_dir_all(dir.join("ui")).map_err(|e| e.to_string())?;
        fs::write(dir.join("ui").join("index.html"), fill(T_UI, id, name, desc)).map_err(|e| e.to_string())?;
    }
    fs::write(dir.join("mod.json"), serde_json::to_string_pretty(&manifest).unwrap()).map_err(|e| e.to_string())?;
    fs::write(dir.join("README.md"), format!("# {name}\n\n{desc}\n\nScaffolded by Rimewright. Build with `build.ps1`, then enable the mod in Rimewright > Mods.\n")).map_err(|e| e.to_string())?;
    Ok(format!("Created {} (kind: {kind}). Edit src/plugin.cpp and ui/index.html, then call mod_build.", dir.display()))
}

fn build(a: &Value) -> Result<String, String> {
    let id = a["id"].as_str().unwrap_or("");
    if !valid_id(id) {
        return Err("bad id".into());
    }
    let dir = mods_dir().join(id);
    if !dir.join("build.ps1").exists() {
        return Err("This mod has no build.ps1 (page-only mods need no build).".into());
    }
    let out = Command::new("powershell.exe")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"])
        .arg(dir.join("build.ps1"))
        .current_dir(&dir)
        .stdin(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| e.to_string())?;
    let mut text = String::from_utf8_lossy(&out.stdout).to_string() + &String::from_utf8_lossy(&out.stderr);
    if text.len() > 6000 {
        text = format!("...{}", &text[text.len() - 6000..]);
    }
    if out.status.success() { Ok(format!("Build succeeded.\n{text}")) } else { Err(format!("Build failed (exit {:?}).\n{text}", out.status.code())) }
}

fn list_mods() -> Value {
    let mut items = vec![];
    if let Ok(rd) = fs::read_dir(mods_dir()) {
        for e in rd.flatten() {
            let m = read_json(&e.path().join("mod.json"));
            if m.is_object() {
                let plugin = m["plugin"].as_str().unwrap_or("");
                items.push(json!({ "id": m["id"], "name": m["name"], "version": m["version"], "path": e.path().to_string_lossy(), "has_page": m["page"].is_string(), "plugin": plugin, "built": !plugin.is_empty() && e.path().join(plugin).exists(), "installed": !plugin.is_empty() && instance_dir().join("plugins").join(plugin).exists() }));
            }
        }
    }
    json!(items)
}

const NOTES: &str = "Rimewright mod notes\n\n\
Mod = folder in the mods dir with mod.json {id,name,version,description,plugin?,page?,permissions[]}. 'plugin' is an Endstone native plugin DLL built from src/plugin.cpp; 'page' is an HTML page shown live inside the app.\n\
Endstone: C++ plugins derive endstone::Plugin (onEnable/onDisable/onCommand), register commands in ENDSTONE_PLUGIN(...), use getServer().getScheduler() for ticks, registerEvent<T>() for events. Target: Endstone 0.11.16 on Bedrock 1.26.65.1, Windows x64, MSVC ABI (clang-cl).\n\
Native hooks: the Boreal plugin hooks internal Bedrock functions by RVA after verifying exact prologue bytes (see the Boreal repo, tools/re). Never invent addresses; verify against the server binary. If a function is already hooked by Endstone its prologue is a jmp: verify the pristine bytes in the exe on disk, then hook over it.\n\
Live pages: the page includes <script src=/sdk.js></script>. Plugin side: studio.h posts events (studio::postEvent(json)) and frames (studio::postFrame(png)). Page side: Rimewright.on(fn), Rimewright.frameUrl(), Rimewright.state(), Rimewright.command(cmd) (needs 'console' permission).\n\
Packs: .mcpack/.mcaddon behavior and resource packs are managed in the app (Mods > Packs).\n\
Workflow: mod_scaffold -> edit files -> mod_build -> mod_install -> server_restart -> studio_logs to verify. Do not mark a mod working without evidence from logs or the live page.";

fn tools() -> Value {
    let t = |name: &str, desc: &str, props: Value, req: &[&str]| json!({ "name": name, "description": desc, "inputSchema": { "type": "object", "properties": props, "required": req } });
    json!([
        t("studio_status", "Server phase, tick state (mode, rate, mspt), players and selected world.", json!({}), &[]),
        t("studio_logs", "Server console output since a log index (use the last 'n' you saw; 0 = everything buffered).", json!({ "since": { "type": "integer" } }), &[]),
        t("studio_command", "Run a server console command (for example 'btick freeze', 'list', 'say hi').", json!({ "cmd": { "type": "string" } }), &["cmd"]),
        t("server_start", "Start the Bedrock server. Optional world: select that world first (server must be stopped). Without it the world that is currently selected in Rimewright starts, which may be the user's permanent world: prefer lab_start for tests.", json!({ "world": { "type": "string" } }), &[]),
        t("worlds_list", "List the worlds of the Rimewright server, which one is selected, and which are protected from AI tools.", json!({}), &[]),
        t("world_create", "Create a new world (made on the next start). Defaults: creative, easy. Use for disposable test worlds.", json!({ "name": { "type": "string" }, "gamemode": { "type": "string" }, "difficulty": { "type": "string" }, "seed": { "type": "string" } }), &["name"]),
        t("world_select", "Select the world the server loads next. Only works while the server is stopped and not for protected worlds.", json!({ "name": { "type": "string" } }), &["name"]),
        t("lab_start", "Start a fresh disposable lab world: creates lab-<time>, selects it and starts the server. Never touches an existing world. Use this for tests.", json!({ "gamemode": { "type": "string" }, "difficulty": { "type": "string" } }), &[]),
        t("server_stop", "Stop the Bedrock server gracefully.", json!({}), &[]),
        t("server_restart", "Stop, wait and start the server (needed to load or unload plugins).", json!({}), &[]),
        t("mods_list", "List Studio mods with built/installed state.", json!({}), &[]),
        t("mod_scaffold", "Create a new mod from the template. kind: plugin | page | both.", json!({ "id": { "type": "string" }, "name": { "type": "string" }, "description": { "type": "string" }, "kind": { "type": "string" } }), &["id"]),
        t("mod_build", "Build a mod's native plugin (runs build.ps1, hidden). Returns the compiler output tail.", json!({ "id": { "type": "string" } }), &["id"]),
        t("mod_install", "Enable a mod: copies its plugin into the server and marks it enabled. Restart the server afterwards.", json!({ "id": { "type": "string" } }), &["id"]),
        t("mod_disable", "Disable a mod (plugin moved aside, never deleted).", json!({ "id": { "type": "string" } }), &["id"]),
        t("packs_list", "List imported Minecraft packs (behavior and resource) and whether they are enabled for the selected world.", json!({}), &[]),
        t("pack_import", "Import a .mcpack/.mcaddon/.zip or a pack folder (with manifest.json) into the server; enable=true switches it on for the selected world. Restart the server afterwards.", json!({ "path": { "type": "string" }, "enable": { "type": "boolean" } }), &["path"]),
        t("endstone_notes", "Cheat sheet: mod layout, Endstone basics, live page SDK, workflow.", json!({}), &[]),
    ])
}

fn call(name: &str, a: &Value) -> Result<String, String> {
    match name {
        "studio_status" => admin_get("status").map(|v| v.to_string()),
        "studio_logs" => {
            let v = admin_get(&format!("logs?since={}", a["since"].as_u64().unwrap_or(0)))?;
            let lines: Vec<String> = v.as_array().map(|l| l.iter().map(|e| format!("[{}] {}", e["n"], e["t"].as_str().unwrap_or(""))).collect()).unwrap_or_default();
            Ok(lines.join("\n"))
        }
        "studio_command" => admin_post("command", json!({ "cmd": a["cmd"] })).map(|v| v.to_string()),
        "server_start" => admin_post("server", match a["world"].as_str() { Some(w) => json!({ "action": "start", "world": w }), None => json!({ "action": "start" }) }).map(|v| v.to_string()),
        "worlds_list" => admin_get("worlds").map(|v| v.to_string()),
        "world_create" => admin_post("world", json!({ "action": "create", "name": a["name"], "gamemode": a["gamemode"].as_str().unwrap_or("creative"), "difficulty": a["difficulty"].as_str().unwrap_or("easy"), "seed": a["seed"].as_str().unwrap_or("") })).map(|v| v.to_string()),
        "world_select" => admin_post("world", json!({ "action": "select", "name": a["name"] })).map(|v| v.to_string()),
        "lab_start" => {
            let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
            let name = format!("lab-{stamp}");
            admin_post("world", json!({ "action": "create", "name": name, "gamemode": a["gamemode"].as_str().unwrap_or("creative"), "difficulty": a["difficulty"].as_str().unwrap_or("easy"), "seed": "" }))
                .and_then(|_| admin_post("server", json!({ "action": "start", "world": name })))
                .map(|_| format!("Started disposable world {name}. Stop the server when done; the world stays in the worlds list."))
        }
        "server_stop" => admin_post("server", json!({ "action": "stop" })).map(|v| v.to_string()),
        "server_restart" => {
            admin_post("server", json!({ "action": "stop" }))?;
            for _ in 0..60 {
                std::thread::sleep(std::time::Duration::from_secs(1));
                if admin_get("status")?["phase"] == "stopped" {
                    return admin_post("server", json!({ "action": "start" })).map(|v| format!("restarting: {v}"));
                }
            }
            Err("The server did not stop within 60 s.".into())
        }
        "mods_list" => Ok(list_mods().to_string()),
        "mod_scaffold" => scaffold(a),
        "mod_build" => build(a),
        "mod_install" => admin_post("mod", json!({ "id": a["id"], "enabled": true })).map(|_| "Enabled. Restart the server to load the plugin.".to_string()),
        "mod_disable" => admin_post("mod", json!({ "id": a["id"], "enabled": false })).map(|_| "Disabled.".to_string()),
        "packs_list" => admin_get("packs").map(|v| v.to_string()),
        "pack_import" => admin_post("pack", json!({ "path": a["path"], "enable": a["enable"] })).map(|v| v.to_string()),
        "endstone_notes" => Ok(NOTES.to_string()),
        _ => Err(format!("unknown tool {name}")),
    }
}

fn main() {
    let stdin = io::stdin();
    let mut out = io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let Ok(msg) = serde_json::from_str::<Value>(&line) else { continue };
        let id = msg.get("id").cloned();
        let method = msg["method"].as_str().unwrap_or("");
        let result: Option<Value> = match method {
            "initialize" => Some(json!({ "protocolVersion": msg["params"]["protocolVersion"].as_str().unwrap_or("2024-11-05"), "capabilities": { "tools": {} }, "serverInfo": { "name": "rimewright-mcp", "version": env!("CARGO_PKG_VERSION") } })),
            "tools/list" => Some(json!({ "tools": tools() })),
            "tools/call" => {
                let name = msg["params"]["name"].as_str().unwrap_or("");
                let args = msg["params"]["arguments"].clone();
                Some(match call(name, &args) {
                    Ok(t) => json!({ "content": [{ "type": "text", "text": t }] }),
                    Err(e) => json!({ "content": [{ "type": "text", "text": e }], "isError": true }),
                })
            }
            "ping" => Some(json!({})),
            "resources/list" => Some(json!({ "resources": [] })),
            "prompts/list" => Some(json!({ "prompts": [] })),
            _ => None,
        };
        if let (Some(id), Some(r)) = (id, result) {
            let _ = writeln!(out, "{}", json!({ "jsonrpc": "2.0", "id": id, "result": r }));
            let _ = out.flush();
        } else if msg.get("id").is_some() && !method.starts_with("notifications/") {
            let _ = writeln!(out, "{}", json!({ "jsonrpc": "2.0", "id": msg["id"], "error": { "code": -32601, "message": "method not found" } }));
            let _ = out.flush();
        }
    }
}
