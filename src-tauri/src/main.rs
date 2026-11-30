// Rimewright backend. Never opens a console window: the app is a GUI-subsystem binary and every child process is spawned
// with CREATE_NO_WINDOW.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::VecDeque;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use sysinfo::{Pid, ProcessesToUpdate, System};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};

mod broadcast;
mod dns;
mod net;
mod packs;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const BDS_HASH: &str = "1DD638CA380B1F30156A814E7BF568932F04F977B504601817961F782609DC4E";
const PLUGIN_FILE: &str = "endstone_boreal_tick_preview.dll";
static BOREAL_DLL: &[u8] = include_bytes!("../assets/boreal.dll");
static FUNCHOOK_DLL: &[u8] = include_bytes!("../assets/funchook.dll");

// ---------------------------------------------------------------- config
#[derive(Serialize, Deserialize, Clone, Debug)]
struct NewWorld {
    id: String,
    name: String,
    seed: String,
    gamemode: String,
    difficulty: String,
    created: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
struct Config {
    endstone_exe: String,
    server_source: String,
    instance_dir: String,
    port: u16,
    gamemode: String,
    difficulty: String,
    max_players: u32,
    online_mode: bool,
    view_distance: u32,
    allow_list: bool,
    level_name: String,
    material: String,
    tint: u8,
    accent: String,
    animations: bool,
    stop_on_exit: bool,
    new_worlds: Vec<NewWorld>,
    mods_dir: String,
    enabled_mods: Vec<String>,
    update_repo: String,
    tick_affects_player: bool,
    auto_update_check: bool,
    auto_update_install: bool,
    consoles: Value,
    require_packs: bool,
    /// World names the AI tools (MCP) may not select. Starting the selected world is still allowed.
    ai_protected_worlds: Vec<String>,
}

fn first_existing(cands: &[&str]) -> String {
    cands.iter().find(|p| Path::new(p).exists()).map(|s| s.to_string()).unwrap_or_default()
}

// The installer writes the workspace location to %APPDATA%/dev.boreal.studio/workspace.txt
fn default_mods_dir() -> String {
    let ws = std::env::var("APPDATA").ok().and_then(|a| fs::read_to_string(PathBuf::from(a).join("dev.boreal.studio").join("workspace.txt")).ok());
    if let Some(w) = ws {
        let p = PathBuf::from(w.trim()).join("Endstone").join("1.26.65");
        if p.exists() {
            return p.to_string_lossy().to_string();
        }
    }
    String::new()
}

impl Default for Config {
    fn default() -> Self {
        Config {
            endstone_exe: first_existing(&[r"D:\Game\Boreal-Server\Upgrade-26.65\.venv\Scripts\endstone.exe"]),
            server_source: first_existing(&[r"D:\Game\Boreal-Server\Upgrade-26.65\Server"]),
            instance_dir: String::new(),
            port: 19132,
            gamemode: "creative".into(),
            difficulty: "easy".into(),
            max_players: 10,
            online_mode: true,
            view_distance: 16,
            allow_list: false,
            level_name: "Boreal World".into(),
            material: "acrylic".into(),
            tint: 150,
            accent: "#5eead4".into(),
            animations: true,
            stop_on_exit: true,
            new_worlds: vec![],
            mods_dir: default_mods_dir(),
            enabled_mods: vec![],
            update_repo: "B1progame/rimewright".into(),
            tick_affects_player: true,
            auto_update_check: true,
            auto_update_install: true,
            consoles: json!({}),
            require_packs: false,
            ai_protected_worlds: vec![],
        }
    }
}

#[derive(Default, Clone, Serialize)]
struct Tick {
    mode: String,
    stepping: bool,
    rate: f64,
    mspt: f64,
    p50: f64,
    p95: f64,
    p99: f64,
}

struct Core {
    stdin: Option<ChildStdin>,
    child: Option<Child>,
    pid: Option<u32>,
    phase: String,
    tick: Tick,
    players: Vec<String>,
    logs: VecDeque<(u64, String, String)>,
    serial: u64,
    started: Option<Instant>,
    query_at: Option<Instant>,
}

#[derive(Clone)]
struct AppState {
    core: Arc<Mutex<Core>>,
    cfg: Arc<Mutex<Config>>,
    cfg_path: PathBuf,
    data_dir: PathBuf,
    bus: Arc<net::Bus>,
}

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn strip_ansi(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut it = s.chars().peekable();
    while let Some(c) = it.next() {
        if c == '\x1b' {
            if it.peek() == Some(&'[') {
                it.next();
                while let Some(&n) = it.peek() {
                    it.next();
                    if ('@'..='~').contains(&n) {
                        break;
                    }
                }
            }
        } else {
            out.push(c);
        }
    }
    out
}

fn push_log(app: &AppHandle, core: &Arc<Mutex<Core>>, kind: &str, text: &str) {
    let mut c = core.lock().unwrap();
    c.serial += 1;
    let n = c.serial;
    c.logs.push_back((n, kind.to_string(), text.to_string()));
    while c.logs.len() > 4000 {
        c.logs.pop_front();
    }
    drop(c);
    let _ = app.emit("server-log", json!({ "n": n, "k": kind, "t": text }));
}

fn instance_dir(cfg: &Config, data: &Path) -> PathBuf {
    if cfg.instance_dir.is_empty() {
        data.join("server")
    } else {
        PathBuf::from(&cfg.instance_dir)
    }
}

fn save_cfg(st: &AppState) {
    let cfg = st.cfg.lock().unwrap().clone();
    let _ = fs::create_dir_all(&st.data_dir);
    let _ = fs::write(&st.cfg_path, serde_json::to_string_pretty(&cfg).unwrap_or_default());
}

// ---------------------------------------------------------------- output parsing
fn parse_query_line(tick: &mut Tick, line: &str) -> bool {
    if let Some(i) = line.find("INFO]: The game is ") {
        let txt = &line[i + 7..];
        tick.mode = if txt.contains("sprinting") { "sprinting" } else if txt.contains("frozen") { "frozen" } else if txt.contains("can't keep up") { "lagging" } else { "running" }.into();
        tick.stepping = txt.contains("stepping");
        return true;
    }
    let num = |s: &str| s.trim().trim_end_matches(|c: char| !c.is_ascii_digit()).parse::<f64>().unwrap_or(0.0);
    if let Some(i) = line.find("tick rate: ") {
        let rest = &line[i + 11..];
        if let Some(j) = rest.find(" per second") {
            tick.rate = num(&rest[..j]);
            return true;
        }
    }
    if let Some(i) = line.find("Average time per tick: ") {
        let rest = &line[i + 23..];
        if let Some(j) = rest.find(" ms") {
            tick.mspt = num(&rest[..j]);
            return true;
        }
    }
    if let Some(i) = line.find("Percentiles: P50: ") {
        let rest = &line[i + 18..];
        let parts: Vec<&str> = rest.split_whitespace().collect();
        // "<p50> ms P95: <p95> ms P99: <p99> ms, sample: N"
        if parts.len() >= 8 {
            tick.p50 = num(parts[0]);
            tick.p95 = num(parts[3]);
            tick.p99 = num(parts[6]);
            return true;
        }
    }
    false
}

fn handle_line(app: &AppHandle, core: &Arc<Mutex<Core>>, raw: &str) {
    let line = strip_ansi(raw.trim_end_matches(['\r', '\n']));
    if line.is_empty() {
        return;
    }
    {
        let mut c = core.lock().unwrap();
        let recent = c.query_at.map(|t| t.elapsed() < Duration::from_millis(2500)).unwrap_or(false);
        if recent && parse_query_line(&mut c.tick, &line) {
            return;
        }
        if line.contains("Server started.") {
            c.phase = "running".into();
        }
        if let Some(i) = line.find("Player connected: ") {
            let name = line[i + 18..].split(',').next().unwrap_or("").trim().to_string();
            if !name.is_empty() && !c.players.contains(&name) {
                c.players.push(name);
            }
        }
        if let Some(i) = line.find("Player disconnected: ") {
            let name = line[i + 21..].split(',').next().unwrap_or("").trim().to_string();
            c.players.retain(|p| p != &name);
        }
    }
    // Endstone logs one harmless warning per registered command usage; hide that noise.
    if line.contains("Enum 'bool' already exists") {
        return;
    }
    let kind = if line.contains("ERROR") || line.contains("FATAL") {
        "error"
    } else if line.contains("WARN") {
        "warn"
    } else {
        "info"
    };
    push_log(app, core, kind, &line);
}

fn spawn_reader<R: Read + Send + 'static>(app: AppHandle, core: Arc<Mutex<Core>>, r: R) {
    thread::spawn(move || {
        let mut rd = BufReader::new(r);
        let mut buf = Vec::new();
        loop {
            buf.clear();
            match rd.read_until(b'\n', &mut buf) {
                Ok(0) | Err(_) => break,
                Ok(_) => handle_line(&app, &core, &String::from_utf8_lossy(&buf)),
            }
        }
    });
}

// ---------------------------------------------------------------- filesystem helpers
fn copy_dir(src: &Path, dst: &Path, skip: &[&str], mut on_file: impl FnMut(&Path)) -> std::io::Result<()> {
    fn walk(src: &Path, dst: &Path, skip: &[&str], depth: usize, f: &mut dyn FnMut(&Path)) -> std::io::Result<()> {
        fs::create_dir_all(dst)?;
        for e in fs::read_dir(src)? {
            let e = e?;
            let name = e.file_name().to_string_lossy().to_string();
            let p = e.path();
            if e.file_type()?.is_dir() {
                if depth == 0 && skip.iter().any(|s| s.eq_ignore_ascii_case(&name)) {
                    continue;
                }
                walk(&p, &dst.join(&name), skip, depth + 1, f)?;
            } else {
                fs::copy(&p, dst.join(&name))?;
                f(&p);
            }
        }
        Ok(())
    }
    walk(src, dst, skip, 0, &mut on_file)
}

fn count_files(src: &Path, skip: &[&str], depth: usize) -> usize {
    let mut n = 0;
    if let Ok(rd) = fs::read_dir(src) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            match e.file_type() {
                Ok(t) if t.is_dir() => {
                    if depth == 0 && skip.iter().any(|s| s.eq_ignore_ascii_case(&name)) {
                        continue;
                    }
                    n += count_files(&e.path(), skip, depth + 1);
                }
                Ok(_) => n += 1,
                Err(_) => {}
            }
        }
    }
    n
}

fn sha256_file(p: &Path) -> Option<String> {
    let mut f = fs::File::open(p).ok()?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    loop {
        let n = f.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Some(h.finalize().iter().map(|b| format!("{:02X}", b)).collect())
}

fn world_icon_b64(dir: &Path) -> Option<String> {
    for name in ["world_icon.jpeg", "world_icon.jpg", "world_icon.png"] {
        let p = dir.join(name);
        if let Ok(meta) = fs::metadata(&p) {
            if meta.len() < 2_000_000 {
                if let Ok(bytes) = fs::read(&p) {
                    let mime = if name.ends_with("png") { "image/png" } else { "image/jpeg" };
                    return Some(format!("data:{};base64,{}", mime, base64::engine::general_purpose::STANDARD.encode(bytes)));
                }
            }
        }
    }
    None
}

fn world_entry(dir: &Path, kind: &str) -> Option<Value> {
    if !dir.join("level.dat").exists() {
        return None;
    }
    let folder = dir.file_name()?.to_string_lossy().to_string();
    let name = fs::read_to_string(dir.join("levelname.txt")).ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).unwrap_or_else(|| folder.clone());
    let modified = fs::metadata(dir.join("level.dat")).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
    Some(json!({ "folder": folder, "name": name, "path": dir.to_string_lossy(), "kind": kind, "icon": world_icon_b64(dir), "modified": modified }))
}

fn find_world_roots(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
    if depth > 5 {
        return;
    }
    if dir.file_name().map(|n| n.eq_ignore_ascii_case("minecraftWorlds")).unwrap_or(false) {
        out.push(dir.to_path_buf());
        return;
    }
    if let Ok(rd) = fs::read_dir(dir) {
        for e in rd.flatten() {
            if e.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                find_world_roots(&e.path(), depth + 1, out);
            }
        }
    }
}

// ---------------------------------------------------------------- server properties / install
fn write_properties(cfg: &Config, inst: &Path, level_seed: Option<&str>) -> Result<(), String> {
    let props = inst.join("server.properties");
    let text = fs::read_to_string(&props).unwrap_or_default();
    let text = text.trim_start_matches('\u{feff}');
    let mut want: Vec<(String, String)> = vec![
        ("server-name".into(), "Rimewright".into()),
        ("level-name".into(), cfg.level_name.clone()),
        ("gamemode".into(), cfg.gamemode.clone()),
        ("difficulty".into(), cfg.difficulty.clone()),
        ("allow-cheats".into(), "true".into()),
        ("online-mode".into(), cfg.online_mode.to_string()),
        ("allow-list".into(), cfg.allow_list.to_string()),
        ("max-players".into(), cfg.max_players.to_string()),
        ("server-port".into(), cfg.port.to_string()),
        ("server-portv6".into(), (cfg.port as u32 + 1).to_string()),
        ("view-distance".into(), cfg.view_distance.to_string()),
        ("tick-distance".into(), "4".into()),
        ("texturepack-required".into(), cfg.require_packs.to_string()),
    ];
    if let Some(seed) = level_seed {
        want.push(("level-seed".into(), seed.to_string()));
    }
    let keys: Vec<&str> = want.iter().map(|(k, _)| k.as_str()).collect();
    let mut lines: Vec<String> = text.lines().filter(|l| l.split('=').next().map(|k| !keys.contains(&k.trim())).unwrap_or(true) && !(level_seed.is_none() && l.starts_with("level-seed="))).map(|s| s.to_string()).collect();
    for (k, v) in want {
        lines.push(format!("{}={}", k, v));
    }
    fs::write(&props, lines.join("\n") + "\n").map_err(|e| e.to_string())
}

fn install_plugin_files(inst: &Path) -> Result<bool, String> {
    let plugins = inst.join("plugins");
    fs::create_dir_all(&plugins).map_err(|e| e.to_string())?;
    let target = plugins.join(PLUGIN_FILE);
    let mut changed = false;
    let user_disabled = plugins.join(".disabled").join(PLUGIN_FILE).exists();
    if !user_disabled && fs::read(&target).map(|b| b != BOREAL_DLL).unwrap_or(true) {
        fs::write(&target, BOREAL_DLL).map_err(|e| format!("plugin: {e}"))?;
        changed = true;
    }
    let fh = inst.join("funchook.dll");
    if fs::read(&fh).map(|b| b != FUNCHOOK_DLL).unwrap_or(true) {
        fs::write(&fh, FUNCHOOK_DLL).map_err(|e| format!("funchook: {e}"))?;
    }
    Ok(changed)
}

fn tick_ok(cmd: &str) -> bool {
    let c = cmd.trim();
    let mut it = c.split_whitespace();
    if it.next() != Some("btick") {
        return false;
    }
    let sub = it.next().unwrap_or("");
    let rest: Vec<&str> = it.collect();
    let numlike = |s: &str| !s.is_empty() && s.chars().all(|ch| ch.is_ascii_digit() || ch == '.' || "tsd".contains(ch));
    match sub {
        "query" | "freeze" | "unfreeze" => rest.is_empty(),
        "rate" => rest.len() == 1 && numlike(rest[0]) && !rest[0].chars().any(|c| "tsd".contains(c)),
        "step" | "sprint" => rest.is_empty() || (rest.len() == 1 && (rest[0] == "stop" || numlike(rest[0]))),
        _ => false,
    }
}

// ---------------------------------------------------------------- commands
#[tauri::command]
fn get_config(st: State<AppState>) -> Config {
    st.cfg.lock().unwrap().clone()
}

#[tauri::command]
fn save_config(app: AppHandle, st: State<AppState>, cfg: Config) -> Result<(), String> {
    *st.cfg.lock().unwrap() = cfg;
    save_cfg(&st);
    let (m, t) = {
        let c = st.cfg.lock().unwrap();
        (c.material.clone(), c.tint)
    };
    apply_material(&app, &m, t);
    Ok(())
}

fn apply_material(app: &AppHandle, kind: &str, tint: u8) {
    use window_vibrancy::*;
    if let Some(w) = app.get_webview_window("main") {
        let _ = clear_acrylic(&w);
        let _ = clear_mica(&w);
        let _ = clear_tabbed(&w);
        match kind {
            "acrylic" => {
                let _ = apply_acrylic(&w, Some((14, 18, 30, tint)));
            }
            "mica" => {
                let _ = apply_mica(&w, Some(true));
            }
            "tabbed" => {
                let _ = apply_tabbed(&w, Some(true));
            }
            _ => {}
        }
    }
}

#[tauri::command]
fn detect(st: State<AppState>) -> Value {
    let cfg = st.cfg.lock().unwrap().clone();
    let inst = instance_dir(&cfg, &st.data_dir);
    let installed = inst.join("bedrock_server.exe").exists();
    let hash_ok = installed && sha256_file(&inst.join("bedrock_server.exe")).map(|h| h == BDS_HASH).unwrap_or(false);
    json!({
        "instance": inst.to_string_lossy(),
        "installed": installed,
        "supported": hash_ok,
        "endstone": !cfg.endstone_exe.is_empty() && Path::new(&cfg.endstone_exe).exists(),
        "source": !cfg.server_source.is_empty() && Path::new(&cfg.server_source).join("bedrock_server.exe").exists(),
        "plugin": inst.join("plugins").join(PLUGIN_FILE).exists(),
    })
}

#[tauri::command]
fn install_server(app: AppHandle, st: State<AppState>) -> Result<(), String> {
    let cfg = st.cfg.lock().unwrap().clone();
    let src = PathBuf::from(&cfg.server_source);
    if !src.join("bedrock_server.exe").exists() {
        return Err("Set a Bedrock server source folder (containing bedrock_server.exe) in Settings first.".into());
    }
    let inst = instance_dir(&cfg, &st.data_dir);
    thread::spawn(move || {
        let skip = ["worlds", "plugins", "logs", "crash_dumps"];
        let total = count_files(&src, &skip, 0).max(1);
        let mut done = 0usize;
        let res = copy_dir(&src, &inst, &skip, |p| {
            done += 1;
            if done % 25 == 0 || done == total {
                let _ = app.emit("install-progress", json!({ "done": done, "total": total, "file": p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default() }));
            }
        });
        let res = res.map_err(|e| e.to_string()).and_then(|_| install_plugin_files(&inst).map(|_| ()));
        let _ = app.emit("install-progress", json!({ "done": total, "total": total, "finished": true, "error": res.err() }));
    });
    Ok(())
}

#[tauri::command]
fn install_boreal(st: State<AppState>) -> Result<bool, String> {
    let cfg = st.cfg.lock().unwrap().clone();
    let inst = instance_dir(&cfg, &st.data_dir);
    let _ = fs::remove_file(inst.join("plugins").join(".disabled").join(PLUGIN_FILE));
    install_plugin_files(&inst)
}

#[tauri::command]
fn server_start(app: AppHandle, st: State<AppState>) -> Result<(), String> {
    start_inner(app, &st)
}

fn start_inner(app: AppHandle, st: &AppState) -> Result<(), String> {
    {
        let c = st.core.lock().unwrap();
        if c.child.is_some() {
            return Err("The server is already running.".into());
        }
    }
    let cfg = st.cfg.lock().unwrap().clone();
    let inst = instance_dir(&cfg, &st.data_dir);
    if !inst.join("bedrock_server.exe").exists() {
        return Err("The server is not installed yet. Use Install on the dashboard.".into());
    }
    if cfg.endstone_exe.is_empty() || !Path::new(&cfg.endstone_exe).exists() {
        return Err("Endstone launcher not found. Set its path in Settings > Paths.".into());
    }
    let seed = cfg.new_worlds.iter().find(|w| w.name == cfg.level_name).filter(|_| !inst.join("worlds").join(&cfg.level_name).exists()).map(|w| w.seed.clone()).filter(|s| !s.is_empty());
    write_properties(&cfg, &inst, seed.as_deref())?;
    install_plugin_files(&inst)?;
    // "tick rate does not change my own speed" is a persisted plugin setting
    let pdir = inst.join("plugins").join("boreal_tick_preview");
    let _ = fs::create_dir_all(&pdir);
    let _ = fs::write(pdir.join("playerscale.txt"), if cfg.tick_affects_player { "on" } else { "off" });
    let (api_port, api_token) = st.bus.info.lock().unwrap().clone();
    let mut cmd = Command::new(&cfg.endstone_exe);
    cmd.args(["--no-interactive", "--server-folder"])
        .arg(&inst)
        .current_dir(&inst)
        .env("PYTHONUNBUFFERED", "1")
        .env("ENDSTONE_USE_INTERACTIVE_CONSOLE", "0")
        .env("BOREAL_DIAG_PATH", "NUL")
        .env("BOREAL_STUDIO_API", format!("http://127.0.0.1:{api_port}"))
        .env("BOREAL_STUDIO_TOKEN", api_token)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW);
    let mut child = cmd.spawn().map_err(|e| format!("Could not start the server: {e}"))?;
    let stdin = child.stdin.take();
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    {
        let mut c = st.core.lock().unwrap();
        c.pid = Some(child.id());
        c.stdin = stdin;
        c.child = Some(child);
        c.phase = "starting".into();
        c.tick = Tick::default();
        c.players.clear();
        c.started = Some(Instant::now());
    }
    push_log(&app, &st.core, "sys", "Starting Boreal server...");
    if let Some(o) = stdout {
        spawn_reader(app.clone(), st.core.clone(), o);
    }
    if let Some(e) = stderr {
        spawn_reader(app.clone(), st.core.clone(), e);
    }
    // exit watcher
    let core = st.core.clone();
    let app2 = app.clone();
    thread::spawn(move || loop {
        thread::sleep(Duration::from_millis(500));
        let mut c = core.lock().unwrap();
        let exited = match c.child.as_mut() {
            Some(ch) => matches!(ch.try_wait(), Ok(Some(_))),
            None => true,
        };
        if exited {
            c.child = None;
            c.stdin = None;
            c.pid = None;
            c.phase = "stopped".into();
            c.players.clear();
            c.tick = Tick::default();
            drop(c);
            push_log(&app2, &core, "sys", "Server stopped.");
            break;
        }
    });
    Ok(())
}

fn send_line(core: &Arc<Mutex<Core>>, line: &str) -> bool {
    let mut c = core.lock().unwrap();
    match c.stdin.as_mut() {
        Some(s) => s.write_all(format!("{line}\n").as_bytes()).and_then(|_| s.flush()).is_ok(),
        None => false,
    }
}

#[tauri::command]
fn server_stop(st: State<AppState>) {
    let running = st.core.lock().unwrap().child.is_some();
    if running {
        st.core.lock().unwrap().phase = "stopping".into();
        send_line(&st.core, "stop");
    }
}

#[tauri::command]
fn server_send(app: AppHandle, st: State<AppState>, cmd: String) -> Result<(), String> {
    let cmd = cmd.trim().trim_start_matches('/').to_string();
    if cmd.is_empty() || cmd.contains('\n') || cmd.contains('\r') {
        return Err("Empty or invalid command".into());
    }
    push_log(&app, &st.core, "cmd", &format!("> {cmd}"));
    if send_line(&st.core, &cmd) { Ok(()) } else { Err("The server is not running.".into()) }
}

#[tauri::command]
fn tick_cmd(app: AppHandle, st: State<AppState>, cmd: String) -> Result<(), String> {
    if !tick_ok(&cmd) {
        return Err("Invalid tick command".into());
    }
    push_log(&app, &st.core, "cmd", &format!("> {}", cmd.trim()));
    if send_line(&st.core, cmd.trim()) { Ok(()) } else { Err("The server is not running.".into()) }
}

#[tauri::command]
fn get_logs(st: State<AppState>, since: u64) -> Vec<Value> {
    let c = st.core.lock().unwrap();
    c.logs.iter().filter(|(n, _, _)| *n > since).map(|(n, k, t)| json!({ "n": n, "k": k, "t": t })).collect()
}

#[tauri::command]
fn list_worlds(st: State<AppState>) -> Value {
    let cfg = st.cfg.lock().unwrap().clone();
    let inst = instance_dir(&cfg, &st.data_dir);
    let mut worlds: Vec<Value> = vec![];
    if let Ok(rd) = fs::read_dir(inst.join("worlds")) {
        for e in rd.flatten() {
            if let Some(w) = world_entry(&e.path(), "server") {
                worlds.push(w);
            }
        }
    }
    let pending: Vec<Value> = cfg
        .new_worlds
        .iter()
        .filter(|n| !inst.join("worlds").join(&n.name).exists())
        .map(|n| json!({ "folder": n.name, "name": n.name, "kind": "new", "seed": n.seed, "gamemode": n.gamemode, "difficulty": n.difficulty, "modified": n.created }))
        .collect();
    json!({ "worlds": worlds, "pending": pending, "selected": cfg.level_name })
}

fn find_dirs_named(dir: &Path, name: &str, depth: usize, out: &mut Vec<PathBuf>) {
    if depth > 6 {
        return;
    }
    if let Ok(rd) = fs::read_dir(dir) {
        for e in rd.flatten() {
            if e.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                let p = e.path();
                if e.file_name().to_string_lossy().eq_ignore_ascii_case(name) {
                    out.push(p);
                } else {
                    find_dirs_named(&p, name, depth + 1, out);
                }
            }
        }
    }
}

fn account_of(p: &Path) -> String {
    let comps: Vec<String> = p.components().map(|c| c.as_os_str().to_string_lossy().to_string()).collect();
    if let Some(i) = comps.iter().position(|c| c == "Users") {
        if let Some(id) = comps.get(i + 1) {
            if id.eq_ignore_ascii_case("shared") {
                return "Shared".into();
            }
            let tail: String = id.chars().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect();
            return format!("Account ...{tail}");
        }
    }
    "This PC".into()
}

fn product_of(p: &Path) -> String {
    for c in p.components() {
        let s = c.as_os_str().to_string_lossy().to_string();
        if s.starts_with("Minecraft Bedrock") || s.starts_with("Microsoft.Minecraft") || s.starts_with("Minecraft Education") {
            return s.replace("Microsoft.MinecraftUWP_8wekyb3d8bbwe", "Minecraft (Store)").replace("Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe", "Minecraft Preview (Store)");
        }
    }
    "Minecraft".into()
}

/// Every `com.mojang` folder on this PC: all Minecraft editions, all signed-in accounts and the shared folder.
pub fn bedrock_com_mojang() -> Vec<PathBuf> {
    let mut found: Vec<PathBuf> = vec![];
    if let Ok(appdata) = std::env::var("APPDATA") {
        if let Ok(rd) = fs::read_dir(&appdata) {
            for e in rd.flatten() {
                let n = e.file_name().to_string_lossy().to_string();
                if n.starts_with("Minecraft Bedrock") || n.starts_with("Minecraft Education") {
                    find_dirs_named(&e.path(), "com.mojang", 0, &mut found);
                }
            }
        }
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        for pkg in ["Microsoft.MinecraftUWP_8wekyb3d8bbwe", "Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe"] {
            let p = PathBuf::from(&local).join("Packages").join(pkg).join("LocalState").join("games").join("com.mojang");
            if p.is_dir() {
                found.push(p);
            }
        }
    }
    found.sort();
    found.dedup();
    found
}

#[tauri::command]
fn scan_bedrock_worlds() -> Vec<Value> {
    let mut out = vec![];
    for cm in bedrock_com_mojang() {
        let (account, product) = (account_of(&cm), product_of(&cm));
        if let Ok(rd) = fs::read_dir(cm.join("minecraftWorlds")) {
            for e in rd.flatten() {
                if let Some(mut w) = world_entry(&e.path(), "bedrock") {
                    w["account"] = json!(account);
                    w["product"] = json!(product);
                    out.push(w);
                }
            }
        }
    }
    out.sort_by(|a, b| b["modified"].as_u64().cmp(&a["modified"].as_u64()));
    out
}

#[tauri::command]
fn import_world(st: State<AppState>, path: String) -> Result<String, String> {
    let src = PathBuf::from(&path);
    if !src.join("level.dat").exists() {
        return Err("That folder is not a Bedrock world (level.dat missing).".into());
    }
    let cfg = st.cfg.lock().unwrap().clone();
    let inst = instance_dir(&cfg, &st.data_dir);
    let base = fs::read_to_string(src.join("levelname.txt")).map(|s| s.trim().to_string()).ok().filter(|s| !s.is_empty()).unwrap_or_else(|| "Imported World".into());
    let safe: String = base.chars().map(|c| if c.is_alphanumeric() || c == ' ' || c == '-' || c == '_' { c } else { '_' }).collect();
    let mut name = safe.clone();
    let mut i = 2;
    while inst.join("worlds").join(&name).exists() {
        name = format!("{safe} {i}");
        i += 1;
    }
    // copy, never move: the original world stays untouched
    copy_dir(&src, &inst.join("worlds").join(&name), &[], |_| {}).map_err(|e| e.to_string())?;
    let _ = fs::write(inst.join("worlds").join(&name).join("levelname.txt"), &name);
    Ok(name)
}

#[tauri::command]
fn create_world(st: State<AppState>, name: String, seed: String, gamemode: String, difficulty: String) -> Result<NewWorld, String> {
    let name = name.trim().to_string();
    if name.is_empty() || name.len() > 40 || name.chars().any(|c| "\\/:*?\"<>|".contains(c)) {
        return Err("World names need 1-40 characters without \\ / : * ? \" < > |".into());
    }
    let mut cfg = st.cfg.lock().unwrap();
    let inst = instance_dir(&cfg, &st.data_dir);
    if cfg.new_worlds.iter().any(|w| w.name == name) || inst.join("worlds").join(&name).exists() {
        return Err("A world with that name already exists.".into());
    }
    let w = NewWorld { id: format!("w{}", now_secs()), name: name.clone(), seed, gamemode, difficulty, created: now_secs() };
    cfg.new_worlds.push(w.clone());
    drop(cfg);
    save_cfg(&st);
    Ok(w)
}

// ---- world control for the MCP server (list, create a disposable lab world, select one)
pub fn admin_worlds(st: &AppState) -> Value {
    let cfg = st.cfg.lock().unwrap().clone();
    let inst = instance_dir(&cfg, &st.data_dir);
    let mut worlds: Vec<Value> = vec![];
    if let Ok(rd) = fs::read_dir(inst.join("worlds")) {
        for e in rd.flatten() {
            if e.path().join("level.dat").exists() {
                let folder = e.file_name().to_string_lossy().to_string();
                worlds.push(json!({ "name": folder, "exists": true, "protected": cfg.ai_protected_worlds.contains(&folder), "selected": folder == cfg.level_name }));
            }
        }
    }
    for n in cfg.new_worlds.iter().filter(|n| !inst.join("worlds").join(&n.name).exists()) {
        worlds.push(json!({ "name": n.name, "exists": false, "pending": true, "protected": false, "selected": n.name == cfg.level_name, "gamemode": n.gamemode, "difficulty": n.difficulty }));
    }
    json!({ "selected": cfg.level_name, "protected": cfg.ai_protected_worlds, "worlds": worlds })
}

pub fn admin_create_world(st: &AppState, name: &str, seed: &str, gamemode: &str, difficulty: &str) -> Result<Value, String> {
    let name = name.trim().to_string();
    if name.is_empty() || name.len() > 40 || name.chars().any(|c| "\\/:*?\"<>|".contains(c)) {
        return Err("World names need 1-40 characters without \\ / : * ? \" < > |".into());
    }
    if !["survival", "creative", "adventure"].contains(&gamemode) || !["peaceful", "easy", "normal", "hard"].contains(&difficulty) {
        return Err("gamemode must be survival|creative|adventure and difficulty peaceful|easy|normal|hard".into());
    }
    let mut cfg = st.cfg.lock().unwrap();
    let inst = instance_dir(&cfg, &st.data_dir);
    if cfg.new_worlds.iter().any(|w| w.name == name) || inst.join("worlds").join(&name).exists() {
        return Err("A world with that name already exists.".into());
    }
    let w = NewWorld { id: format!("w{}", now_secs()), name: name.clone(), seed: seed.to_string(), gamemode: gamemode.to_string(), difficulty: difficulty.to_string(), created: now_secs() };
    cfg.new_worlds.push(w);
    drop(cfg);
    save_cfg(st);
    Ok(json!({ "name": name, "note": "created on the next server start" }))
}

/// Selecting changes what the server loads next, so it is refused while the server runs and for protected worlds.
pub fn admin_select_world(st: &AppState, name: &str) -> Result<(), String> {
    if st.core.lock().unwrap().phase != "stopped" {
        return Err("Stop the server first: the world can only be changed while it is stopped.".into());
    }
    {
        let cfg = st.cfg.lock().unwrap();
        if cfg.ai_protected_worlds.iter().any(|p| p == name) {
            return Err(format!("World \"{name}\" is protected from AI tools (ai_protected_worlds in config.json). Create a lab world instead."));
        }
        let inst = instance_dir(&cfg, &st.data_dir);
        if !inst.join("worlds").join(name).join("level.dat").exists() && !cfg.new_worlds.iter().any(|w| w.name == name) {
            return Err(format!("No world called \"{name}\". Use worlds_list, or world_create first."));
        }
    }
    let mut cfg = st.cfg.lock().unwrap();
    if let Some(w) = cfg.new_worlds.iter().find(|w| w.name == name).cloned() {
        cfg.gamemode = w.gamemode;
        cfg.difficulty = w.difficulty;
    }
    cfg.level_name = name.to_string();
    drop(cfg);
    save_cfg(st);
    Ok(())
}

#[tauri::command]
fn select_world(st: State<AppState>, name: String) -> Result<(), String> {
    {
        let mut cfg = st.cfg.lock().unwrap();
        if let Some(w) = cfg.new_worlds.iter().find(|w| w.name == name).cloned() {
            cfg.gamemode = w.gamemode;
            cfg.difficulty = w.difficulty;
        }
        cfg.level_name = name;
    }
    save_cfg(&st);
    Ok(())
}

#[tauri::command]
fn open_path(path: String) {
    let _ = Command::new("explorer.exe").arg(path).creation_flags(CREATE_NO_WINDOW).spawn();
}

#[tauri::command]
fn list_plugins(st: State<AppState>) -> Value {
    let cfg = st.cfg.lock().unwrap().clone();
    let dir = instance_dir(&cfg, &st.data_dir).join("plugins");
    let mut items = vec![];
    for (folder, enabled) in [(dir.clone(), true), (dir.join(".disabled"), false)] {
        if let Ok(rd) = fs::read_dir(&folder) {
            for e in rd.flatten() {
                let name = e.file_name().to_string_lossy().to_string();
                let lower = name.to_lowercase();
                if e.file_type().map(|t| t.is_file()).unwrap_or(false) && (lower.ends_with(".dll") || lower.ends_with(".whl")) {
                    let size = e.metadata().map(|m| m.len()).unwrap_or(0);
                    items.push(json!({ "name": name, "size": size, "enabled": enabled, "builtin": name == PLUGIN_FILE, "kind": if lower.ends_with(".dll") { "native" } else { "python" } }));
                }
            }
        }
    }
    json!({ "dir": dir.to_string_lossy(), "items": items, "bundled_size": BOREAL_DLL.len() })
}

/// Switches a plugin on or off by moving its file between plugins/ and plugins/.disabled/. Nothing is deleted. Takes effect after a server restart.
#[tauri::command]
fn set_plugin_enabled(st: State<AppState>, name: String, enabled: bool) -> Result<(), String> {
    if name.contains(['\\', '/']) || name.starts_with('.') {
        return Err("bad name".into());
    }
    let cfg = st.cfg.lock().unwrap().clone();
    let dir = instance_dir(&cfg, &st.data_dir).join("plugins");
    let off = dir.join(".disabled");
    fs::create_dir_all(&off).map_err(|e| e.to_string())?;
    let (from, to) = if enabled { (off.join(&name), dir.join(&name)) } else { (dir.join(&name), off.join(&name)) };
    if !from.exists() {
        return Ok(());
    }
    let _ = fs::remove_file(&to);
    fs::rename(from, to).map_err(|e| e.to_string())
}

#[tauri::command]
fn import_plugin(st: State<AppState>, path: String) -> Result<String, String> {
    let src = PathBuf::from(&path);
    let name = src.file_name().ok_or("bad path")?.to_string_lossy().to_string();
    let lower = name.to_lowercase();
    if !(lower.ends_with(".dll") || lower.ends_with(".whl")) {
        return Err("Endstone plugins are .dll (native) or .whl (Python) files.".into());
    }
    let cfg = st.cfg.lock().unwrap().clone();
    let dir = instance_dir(&cfg, &st.data_dir).join("plugins");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    fs::copy(&src, dir.join(&name)).map_err(|e| e.to_string())?;
    Ok(name)
}

#[tauri::command]
fn remove_plugin(st: State<AppState>, name: String) -> Result<(), String> {
    if name.contains(['\\', '/']) {
        return Err("bad name".into());
    }
    let cfg = st.cfg.lock().unwrap().clone();
    let dir = instance_dir(&cfg, &st.data_dir).join("plugins");
    let off = dir.join(".disabled");
    fs::create_dir_all(&off).map_err(|e| e.to_string())?;
    // never deleted, only moved aside
    fs::rename(dir.join(&name), off.join(&name)).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_material(app: AppHandle, st: State<AppState>, kind: String, tint: u8) {
    {
        let mut c = st.cfg.lock().unwrap();
        c.material = kind.clone();
        c.tint = tint;
    }
    save_cfg(&st);
    apply_material(&app, &kind, tint);
}

// ---------------------------------------------------------------- background threads
fn start_background(app: AppHandle, core: Arc<Mutex<Core>>) {
    // tick query poller
    {
        let core = core.clone();
        thread::spawn(move || loop {
            thread::sleep(Duration::from_millis(1500));
            let running = core.lock().unwrap().phase == "running";
            if running {
                core.lock().unwrap().query_at = Some(Instant::now());
                send_line(&core, "btick query");
            }
        });
    }
    // stats emitter
    thread::spawn(move || {
        let mut sys = System::new();
        loop {
            thread::sleep(Duration::from_millis(1000));
            sys.refresh_memory();
            sys.refresh_cpu_usage();
            sys.refresh_processes(ProcessesToUpdate::All, true);
            let (pid, phase, tick, players, started) = {
                let c = core.lock().unwrap();
                (c.pid, c.phase.clone(), c.tick.clone(), c.players.clone(), c.started)
            };
            let (mut cpu, mut mem) = (0f32, 0u64);
            if let Some(root) = pid {
                let mut tree = vec![root];
                loop {
                    let before = tree.len();
                    for (p, proc_) in sys.processes() {
                        if let Some(par) = proc_.parent() {
                            if tree.contains(&par.as_u32()) && !tree.contains(&p.as_u32()) {
                                tree.push(p.as_u32());
                            }
                        }
                    }
                    if tree.len() == before {
                        break;
                    }
                }
                for id in tree {
                    if let Some(p) = sys.process(Pid::from_u32(id)) {
                        cpu += p.cpu_usage();
                        mem += p.memory();
                    }
                }
            }
            let cores = sys.cpus().len().max(1) as f32;
            let _ = app.emit(
                "stats",
                json!({
                    "phase": phase, "tick": tick, "players": players,
                    "cpu": cpu / cores, "mem_mb": mem as f64 / 1048576.0,
                    "sys_cpu": sys.global_cpu_usage(), "sys_mem_used_mb": sys.used_memory() as f64 / 1048576.0, "sys_mem_total_mb": sys.total_memory() as f64 / 1048576.0,
                    "uptime": started.filter(|_| phase != "stopped").map(|s| s.elapsed().as_secs()).unwrap_or(0),
                }),
            );
        }
    });
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from("."));
            let _ = fs::create_dir_all(&data_dir);
            let cfg_path = data_dir.join("config.json");
            let cfg: Config = fs::read_to_string(&cfg_path).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
            let core = Arc::new(Mutex::new(Core { stdin: None, child: None, pid: None, phase: "stopped".into(), tick: Tick::default(), players: vec![], logs: VecDeque::new(), serial: 0, started: None, query_at: None }));
            let (m, t) = (cfg.material.clone(), cfg.tint);
            let stop_on_exit = cfg.stop_on_exit;
            let cfg_arc = Arc::new(Mutex::new(cfg));
            let bus = Arc::new(net::Bus::new());
            let state = AppState { core: core.clone(), cfg: cfg_arc, cfg_path, data_dir, bus };
            net::start(app.handle().clone(), state.clone());
            app.manage(state);
            apply_material(app.handle(), &m, t);
            save_cfg(&app.state::<AppState>());
            // tidy up the installer an earlier update left in the temp folder
            let _ = fs::remove_file(std::env::temp_dir().join("Rimewright-Setup.exe"));
            {
                let c = app.state::<AppState>().cfg.lock().unwrap().consoles.clone();
                if c["enabled"].as_bool() == Some(true) {
                    let hosts: Vec<String> = c["hosts"].as_array().map(|a| a.iter().filter_map(|h| h.as_str().map(|s| s.to_string())).collect()).unwrap_or_default();
                    let _ = dns::dns_start(hosts, c["upstream"].as_str().unwrap_or("1.1.1.1").to_string(), c["ip"].as_str().unwrap_or("").to_string());
                }
            }
            start_background(app.handle().clone(), core.clone());
            if let Some(w) = app.get_webview_window("main") {
                let app_h = app.handle().clone();
                let core2 = core.clone();
                w.on_window_event(move |ev| {
                    if let WindowEvent::CloseRequested { api, .. } = ev {
                        let running = core2.lock().unwrap().child.is_some();
                        if running && stop_on_exit {
                            api.prevent_close();
                            let core3 = core2.clone();
                            let app3 = app_h.clone();
                            thread::spawn(move || {
                                send_line(&core3, "stop");
                                let t0 = Instant::now();
                                while t0.elapsed() < Duration::from_secs(45) && core3.lock().unwrap().child.is_some() {
                                    thread::sleep(Duration::from_millis(300));
                                }
                                app3.exit(0);
                            });
                        }
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_config, save_config, detect, install_server, install_boreal, server_start, server_stop, server_send, tick_cmd, get_logs,
            list_worlds, scan_bedrock_worlds, import_world, create_world, select_world, open_path, list_plugins, import_plugin, remove_plugin, set_material,
            packs::import_pack, packs::list_packs, packs::set_pack_enabled, packs::remove_pack, packs::list_studio_mods, packs::set_studio_mod_enabled,
            packs::import_studio_mod, packs::mods_dir_path, packs::scan_bedrock_packs, packs::mod_details, broadcast::broadcast_status, broadcast::broadcast_install, broadcast::broadcast_start, broadcast::broadcast_stop, broadcast::broadcast_open_folder, dns::dns_start, dns::dns_stop, dns::dns_status, dns::lobby_apply, dns::lobby_installed, set_plugin_enabled, packs::open_mod_window, packs::mod_settings_get, packs::mod_settings_set, packs::fetch_readme, packs::open_url, net::mcp_info, net::mcp_test, packs::create_studio_mod, net::api_info, net::mod_events_since, net::check_update, net::download_update, net::allow_firewall
        ])
        .build(tauri::generate_context!())
        .expect("error while building Rimewright")
        .run(|_app, event| {
            if let tauri::RunEvent::Exit = event {
                broadcast::kill();
                dns::dns_stop();
            }
        });
}
