// Local Mod API (127.0.0.1 only), update checker/downloader and Windows firewall setup.
use super::packs::mods_dir;
use super::*;
use std::collections::HashMap;
use std::io::Read as _;

pub struct Bus {
    pub frames: Mutex<HashMap<String, (Vec<u8>, String)>>,
    pub events: Mutex<HashMap<String, VecDeque<Value>>>,
    pub info: Mutex<(u16, String)>,
}

impl Bus {
    pub fn new() -> Bus {
        Bus { frames: Mutex::new(HashMap::new()), events: Mutex::new(HashMap::new()), info: Mutex::new((0, String::new())) }
    }
}

const SDK_JS: &str = r#"// Rimewright mod SDK. Include with <script src="/sdk.js"></script> inside your mod page.
(function () {
  const q = new URLSearchParams(location.search);
  const token = q.get('token') || '';
  const base = location.origin;
  const hdr = { 'X-Boreal-Token': token, 'Content-Type': 'application/json' };
  const id = q.get('mod') || location.pathname.split('/')[2];
  const api = {
    id, token,
    state: () => fetch(base + '/api/v1/state', { headers: hdr }).then(r => r.json()),
    command: (cmd) => fetch(base + '/api/v1/command', { method: 'POST', headers: hdr, body: JSON.stringify({ cmd, mod: id }) }).then(r => r.json()),
    frameUrl: () => base + '/api/v1/mods/' + id + '/frame?token=' + token + '&t=' + Date.now(),
    events: (since) => fetch(base + '/api/v1/mods/' + id + '/events?since=' + (since || 0), { headers: hdr }).then(r => r.json()),
    on(fn, ms) { let last = 0; setInterval(async () => { try { const e = await api.events(last); (e.events || []).forEach(x => { last = Math.max(last, x.n); fn(x.data); }); } catch (_) {} }, ms || 500); },
    toast: (msg) => fetch(base + '/api/v1/toast', { method: 'POST', headers: hdr, body: JSON.stringify({ msg }) }),
  };
  window.Rimewright = window.BorealStudio = api;
})();
"#;

fn mime(p: &Path) -> &'static str {
    match p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase().as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "svg" => "image/svg+xml",
        "webp" => "image/webp",
        "woff2" => "font/woff2",
        _ => "application/octet-stream",
    }
}

fn gen_token() -> String {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    let mut h = Sha256::new();
    for _ in 0..4 {
        let mut s = RandomState::new().build_hasher();
        s.write_u64(now_secs());
        h.update(s.finish().to_le_bytes());
    }
    h.update(std::process::id().to_le_bytes());
    h.finalize().iter().take(16).map(|b| format!("{:02x}", b)).collect()
}

fn query_param(url: &str, key: &str) -> Option<String> {
    let q = url.split('?').nth(1)?;
    q.split('&').find_map(|kv| kv.split_once('=').filter(|(k, _)| *k == key).map(|(_, v)| v.to_string()))
}

pub fn start(app: AppHandle, state: AppState) {
    let (core, cfg, data_dir, bus) = (state.core.clone(), state.cfg.clone(), state.data_dir.clone(), state.bus.clone());
    let server = match tiny_http::Server::http("127.0.0.1:0") {
        Ok(s) => s,
        Err(_) => return,
    };
    let port = server.server_addr().to_ip().map(|a| a.port()).unwrap_or(0);
    let token = gen_token();
    let admin = gen_token();
    *bus.info.lock().unwrap() = (port, token.clone());
    let _ = fs::write(data_dir.join("api.json"), serde_json::to_string(&json!({ "port": port, "token": token, "admin": admin, "pid": std::process::id() })).unwrap_or_default());
    thread::spawn(move || {
        for mut req in server.incoming_requests() {
            let url = req.url().to_string();
            let path = url.split('?').next().unwrap_or("").to_string();
            let method = req.method().as_str().to_string();
            let hdr_tok = req.headers().iter().find(|h| h.field.equiv("X-Boreal-Token")).map(|h| h.value.as_str().to_string());
            let authed = hdr_tok.or_else(|| query_param(&url, "token")).map(|t| t == token).unwrap_or(false);
            let mut body = Vec::new();
            let _ = req.as_reader().take(16 * 1024 * 1024).read_to_end(&mut body);
            let json_hdr = tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]).unwrap();
            let reply = |req: tiny_http::Request, code: u16, ct: Option<String>, data: Vec<u8>| {
                let mut r = tiny_http::Response::from_data(data).with_status_code(code);
                if let Some(c) = ct {
                    r = r.with_header(tiny_http::Header::from_bytes(&b"Content-Type"[..], c.as_bytes()).unwrap());
                }
                let _ = req.respond(r);
            };
            let jerr = |req: tiny_http::Request, code: u16, msg: &str| {
                let r = tiny_http::Response::from_string(json!({ "error": msg }).to_string()).with_status_code(code).with_header(tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]).unwrap());
                let _ = req.respond(r);
            };

            if path == "/sdk.js" {
                reply(req, 200, Some("text/javascript".into()), SDK_JS.as_bytes().to_vec());
                continue;
            }
            // static mod files: /mods/<id>/<file...>
            if let Some(rest) = path.strip_prefix("/mods/") {
                let mut parts = rest.splitn(2, '/');
                let (id, file) = (parts.next().unwrap_or(""), parts.next().unwrap_or("index.html"));
                if id.is_empty() || id.contains("..") || file.contains("..") || file.contains(':') {
                    jerr(req, 400, "bad path");
                    continue;
                }
                let dir = mods_dir(&cfg.lock().unwrap(), &data_dir);
                // folder name may differ from id: find by manifest id
                let root = fs::read_dir(&dir).ok().and_then(|rd| rd.flatten().map(|e| e.path()).find(|p| fs::read_to_string(p.join("mod.json")).map(|t| t.contains(&format!("\"{}\"", id))).unwrap_or(false)));
                match root.map(|r| r.join(file)).filter(|p| p.is_file()) {
                    Some(p) => reply(req, 200, Some(mime(&p).into()), fs::read(&p).unwrap_or_default()),
                    None => jerr(req, 404, "not found"),
                }
                continue;
            }
            if let Some(sub) = path.strip_prefix("/api/v1/admin/") {
                // Admin routes are for the MCP server / trusted local tools. The admin secret is only written to api.json, never handed to mods.
                let ok = req.headers().iter().any(|h| h.field.equiv("X-Boreal-Admin") && h.value.as_str() == admin);
                if !ok {
                    jerr(req, 401, "missing or wrong X-Boreal-Admin");
                    continue;
                }
                let v: Value = serde_json::from_slice(&body).unwrap_or(json!({}));
                let out: Result<Value, String> = match (method.as_str(), sub) {
                    ("GET", "logs") => {
                        let since: u64 = query_param(&url, "since").and_then(|s| s.parse().ok()).unwrap_or(0);
                        let c = core.lock().unwrap();
                        Ok(json!(c.logs.iter().filter(|(n, _, _)| *n > since).map(|(n, k, t)| json!({ "n": n, "k": k, "t": t })).collect::<Vec<_>>()))
                    }
                    ("GET", "status") => {
                        let c = core.lock().unwrap();
                        let cf = cfg.lock().unwrap().clone();
                        Ok(json!({ "phase": c.phase, "tick": c.tick, "players": c.players, "level": cf.level_name, "mods_dir": mods_dir(&cf, &data_dir).to_string_lossy(), "instance": instance_dir(&cf, &data_dir).to_string_lossy() }))
                    }
                    ("POST", "command") => {
                        let cmd = v["cmd"].as_str().unwrap_or("").trim().trim_start_matches('/').to_string();
                        if cmd.is_empty() || cmd.lines().count() > 1 {
                            Err("bad command".into())
                        } else {
                            push_log(&app, &core, "cmd", &format!("> {cmd}  (ai)"));
                            Ok(json!({ "ok": send_line(&core, &cmd) }))
                        }
                    }
                    ("GET", "worlds") => Ok(admin_worlds(&state)),
                    ("POST", "world") => match v["action"].as_str().unwrap_or("") {
                        "create" => admin_create_world(&state, v["name"].as_str().unwrap_or(""), v["seed"].as_str().unwrap_or(""), v["gamemode"].as_str().unwrap_or("creative"), v["difficulty"].as_str().unwrap_or("easy")),
                        "select" => admin_select_world(&state, v["name"].as_str().unwrap_or("")).map(|_| json!({ "ok": true, "selected": v["name"] })),
                        _ => Err("action must be create or select".into()),
                    },
                    ("POST", "server") => match v["action"].as_str().unwrap_or("") {
                        "start" => {
                            let selected = match v["world"].as_str() {
                                Some(w) => admin_select_world(&state, w),
                                None => Ok(()),
                            };
                            selected.and_then(|_| start_inner(app.clone(), &state)).map(|_| json!({ "ok": true }))
                        }
                        "stop" => {
                            send_line(&core, "stop");
                            Ok(json!({ "ok": true }))
                        }
                        _ => Err("action must be start or stop".into()),
                    },
                    ("POST", "mod") => packs::set_mod_enabled_inner(&state, v["id"].as_str().unwrap_or(""), v["enabled"].as_bool().unwrap_or(true)).map(|_| {
                        let _ = app.emit("mods-changed", ());
                        json!({ "ok": true })
                    }),
                    ("GET", "packs") => Ok(packs::list_packs_inner(&state)),
                    ("POST", "pack") => {
                        let path = v["path"].as_str().unwrap_or("").to_string();
                        packs::import_pack_inner(&state, &path).and_then(|imp| {
                            if v["enable"].as_bool().unwrap_or(false) {
                                for (u, _) in &imp {
                                    packs::set_pack_enabled_inner(&state, u, true)?;
                                }
                            }
                            Ok(json!({ "imported": imp.iter().map(|(_, n)| n.clone()).collect::<Vec<_>>(), "restart_required": true }))
                        })
                    }
                    _ => Err("unknown admin endpoint".into()),
                };
                match out {
                    Ok(j) => {
                        let _ = req.respond(tiny_http::Response::from_string(j.to_string()).with_header(json_hdr.clone()));
                    }
                    Err(e) => jerr(req, 400, &e),
                }
                continue;
            }
            if !path.starts_with("/api/v1/") {
                jerr(req, 404, "not found");
                continue;
            }
            if !authed {
                jerr(req, 401, "missing or wrong X-Boreal-Token");
                continue;
            }
            let sub = &path["/api/v1/".len()..];
            match (method.as_str(), sub) {
                ("GET", "state") => {
                    let c = core.lock().unwrap();
                    let v = json!({ "phase": c.phase, "tick": c.tick, "players": c.players, "pid": c.pid, "api": "1" });
                    drop(c);
                    let _ = req.respond(tiny_http::Response::from_string(v.to_string()).with_header(json_hdr));
                }
                ("POST", "command") => {
                    let v: Value = serde_json::from_slice(&body).unwrap_or(json!({}));
                    let id = v["mod"].as_str().unwrap_or("");
                    let cmd = v["cmd"].as_str().unwrap_or("").trim().trim_start_matches('/').to_string();
                    let dir = mods_dir(&cfg.lock().unwrap(), &data_dir);
                    let allowed = fs::read_dir(&dir).ok().map(|rd| rd.flatten().any(|e| {
                        fs::read_to_string(e.path().join("mod.json")).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()).map(|m| m["id"].as_str() == Some(id) && m["permissions"].as_array().map(|a| a.iter().any(|p| p == "console")).unwrap_or(false)).unwrap_or(false)
                    })).unwrap_or(false);
                    if !allowed {
                        jerr(req, 403, "this mod does not have the 'console' permission in mod.json");
                    } else if cmd.is_empty() || cmd.contains('\n') {
                        jerr(req, 400, "bad command");
                    } else {
                        push_log(&app, &core, "cmd", &format!("> {cmd}  (mod {id})"));
                        let ok = send_line(&core, &cmd);
                        let _ = req.respond(tiny_http::Response::from_string(json!({ "ok": ok }).to_string()).with_header(json_hdr));
                    }
                }
                ("POST", "toast") => {
                    let v: Value = serde_json::from_slice(&body).unwrap_or(json!({}));
                    let _ = app.emit("studio-toast", v["msg"].as_str().unwrap_or("").to_string());
                    let _ = req.respond(tiny_http::Response::from_string("{\"ok\":true}").with_header(json_hdr));
                }
                (m, s) if s.starts_with("mods/") => {
                    let mut it = s["mods/".len()..].splitn(2, '/');
                    let id = it.next().unwrap_or("").to_string();
                    let what = it.next().unwrap_or("");
                    if id.is_empty() || id.contains("..") || id.contains('/') {
                        jerr(req, 400, "bad mod id");
                        continue;
                    }
                    match (m, what) {
                        ("POST", "event") => {
                            let data: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
                            let mut ev = bus.events.lock().unwrap();
                            let q = ev.entry(id.clone()).or_default();
                            let n = q.back().and_then(|e| e["n"].as_u64()).unwrap_or(0) + 1;
                            q.push_back(json!({ "n": n, "data": data }));
                            while q.len() > 300 {
                                q.pop_front();
                            }
                            let _ = app.emit("mod-event", json!({ "id": id, "n": n }));
                            let _ = req.respond(tiny_http::Response::from_string("{\"ok\":true}").with_header(json_hdr));
                        }
                        ("GET", "events") => {
                            let since: u64 = query_param(&url, "since").and_then(|s| s.parse().ok()).unwrap_or(0);
                            let ev = bus.events.lock().unwrap();
                            let list: Vec<Value> = ev.get(&id).map(|q| q.iter().filter(|e| e["n"].as_u64().unwrap_or(0) > since).cloned().collect()).unwrap_or_default();
                            let _ = req.respond(tiny_http::Response::from_string(json!({ "events": list }).to_string()).with_header(json_hdr));
                        }
                        ("POST", "frame") => {
                            let ct = req.headers().iter().find(|h| h.field.equiv("Content-Type")).map(|h| h.value.as_str().to_string()).unwrap_or("image/png".into());
                            bus.frames.lock().unwrap().insert(id.clone(), (body, ct));
                            let _ = req.respond(tiny_http::Response::from_string("{\"ok\":true}").with_header(json_hdr));
                        }
                        ("GET", "frame") => {
                            let f = bus.frames.lock().unwrap().get(&id).cloned();
                            match f {
                                Some((data, ct)) => reply(req, 200, Some(ct), data),
                                None => jerr(req, 404, "no frame yet"),
                            }
                        }
                        _ => jerr(req, 404, "unknown mod endpoint"),
                    }
                }
                _ => jerr(req, 404, "unknown endpoint"),
            }
        }
    });
}

#[tauri::command]
pub fn api_info(st: State<AppState>) -> Value {
    let i = st.bus.info.lock().unwrap();
    json!({ "port": i.0, "token": i.1 })
}

#[tauri::command]
pub fn mod_events_since(st: State<AppState>, id: String, since: u64) -> Value {
    let ev = st.bus.events.lock().unwrap();
    let list: Vec<Value> = ev.get(&id).map(|q| q.iter().filter(|e| e["n"].as_u64().unwrap_or(0) > since).cloned().collect()).unwrap_or_default();
    json!(list)
}

// ------------------------------------------------------------------ updates
fn parse_ver(s: &str) -> Vec<u32> {
    s.trim_start_matches('v').split(|c: char| !c.is_ascii_digit()).filter(|p| !p.is_empty()).map(|p| p.parse().unwrap_or(0)).collect()
}

#[tauri::command]
pub fn check_update(st: State<AppState>) -> Result<Value, String> {
    let repo = st.cfg.lock().unwrap().update_repo.clone();
    let url = format!("https://api.github.com/repos/{repo}/releases/latest");
    let resp = ureq::get(&url).set("User-Agent", "rimewright").set("Accept", "application/vnd.github+json").timeout(Duration::from_secs(12)).call();
    let current = env!("CARGO_PKG_VERSION");
    match resp {
        Ok(r) => {
            let v: Value = r.into_json().map_err(|e| e.to_string())?;
            let tag = v["tag_name"].as_str().unwrap_or("").to_string();
            let asset = v["assets"].as_array().and_then(|a| a.iter().find(|x| x["name"].as_str().map(|n| n.to_lowercase().ends_with(".exe")).unwrap_or(false))).cloned();
            let newer = parse_ver(&tag) > parse_ver(current);
            Ok(json!({ "current": current, "latest": tag, "newer": newer, "notes": v["body"], "page": v["html_url"], "asset": asset.as_ref().and_then(|a| a["browser_download_url"].as_str()), "size": asset.as_ref().and_then(|a| a["size"].as_u64()) }))
        }
        Err(ureq::Error::Status(404, _)) => Ok(json!({ "current": current, "latest": null, "newer": false, "none": true })),
        Err(e) => Err(format!("Could not reach GitHub: {e}")),
    }
}

#[tauri::command]
pub fn download_update(app: AppHandle, url: String) -> Result<(), String> {
    if !url.starts_with("https://github.com/") && !url.starts_with("https://objects.githubusercontent.com/") {
        return Err("Updates are only downloaded from GitHub.".into());
    }
    thread::spawn(move || {
        let dest = std::env::temp_dir().join("Rimewright-Setup.exe");
        let res = (|| -> Result<(), String> {
            let r = ureq::get(&url).set("User-Agent", "rimewright").call().map_err(|e| e.to_string())?;
            let total = r.header("Content-Length").and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
            let mut rd = r.into_reader();
            let mut f = fs::File::create(&dest).map_err(|e| e.to_string())?;
            let (mut buf, mut done, mut last) = (vec![0u8; 1 << 16], 0u64, Instant::now());
            loop {
                let n = rd.read(&mut buf).map_err(|e| e.to_string())?;
                if n == 0 {
                    break;
                }
                f.write_all(&buf[..n]).map_err(|e| e.to_string())?;
                done += n as u64;
                if last.elapsed() > Duration::from_millis(150) {
                    last = Instant::now();
                    let _ = app.emit("update-progress", json!({ "done": done, "total": total }));
                }
            }
            Ok(())
        })();
        match res {
            Ok(()) => {
                let _ = app.emit("update-progress", json!({ "finished": true }));
                // silent install: Windows asks once for permission (the installer needs admin for the firewall rules), then the app restarts itself
                let _ = Command::new(&dest).args(["/SILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/CLOSEAPPLICATIONS"]).spawn();
                thread::sleep(Duration::from_millis(800));
                app.exit(0);
            }
            Err(e) => {
                let _ = app.emit("update-progress", json!({ "finished": true, "error": e }));
            }
        }
    });
    Ok(())
}

// ------------------------------------------------------------------ firewall
#[tauri::command]
pub fn allow_firewall(st: State<AppState>) -> Result<(), String> {
    let cfg = st.cfg.lock().unwrap().clone();
    let inst = instance_dir(&cfg, &st.data_dir);
    let mut progs = vec![inst.join("bedrock_server.exe").to_string_lossy().to_string()];
    if let Ok(me) = std::env::current_exe() {
        progs.push(me.to_string_lossy().to_string());
    }
    // one elevated PowerShell (a single Windows UAC prompt), hidden, adds inbound allow rules for private AND public networks
    let mut script = String::new();
    for p in &progs {
        let name = format!("Rimewright - {}", Path::new(p).file_name().unwrap_or_default().to_string_lossy());
        script.push_str(&format!(
            "Get-NetFirewallRule -DisplayName '{n}' -ErrorAction SilentlyContinue | Remove-NetFirewallRule; New-NetFirewallRule -DisplayName '{n}' -Direction Inbound -Action Allow -Program '{p}' -Profile Private,Public | Out-Null; ",
            n = name.replace('\'', ""),
            p = p.replace('\'', "")
        ));
    }
    let ps = format!("Start-Process powershell -Verb RunAs -WindowStyle Hidden -ArgumentList '-NoProfile','-WindowStyle','Hidden','-Command',\"{}\"", script.replace('"', "`\""));
    Command::new("powershell.exe").args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps]).creation_flags(CREATE_NO_WINDOW).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

// ------------------------------------------------------------------ AI / MCP page
fn mcp_exe() -> PathBuf {
    std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join("rimewright-mcp.exe"))).unwrap_or_else(|| PathBuf::from("rimewright-mcp.exe"))
}

#[tauri::command]
pub fn mcp_info() -> Value {
    let p = mcp_exe();
    json!({ "path": p.to_string_lossy(), "exists": p.exists() })
}

/// Starts the MCP server hidden, performs the real handshake and lists its tools. Proves the exe works before the user wires it into an AI client.
#[tauri::command]
pub fn mcp_test() -> Result<Value, String> {
    let p = mcp_exe();
    if !p.exists() {
        return Err("rimewright-mcp.exe was not found next to the app.".into());
    }
    let mut child = Command::new(&p).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).creation_flags(CREATE_NO_WINDOW).spawn().map_err(|e| e.to_string())?;
    let mut stdin = child.stdin.take().ok_or("no stdin")?;
    let stdout = child.stdout.take().ok_or("no stdout")?;
    let (tx, rx) = std::sync::mpsc::channel::<String>();
    thread::spawn(move || {
        for l in BufReader::new(stdout).lines().map_while(Result::ok) {
            if tx.send(l).is_err() {
                break;
            }
        }
    });
    let _ = writeln!(stdin, "{}", json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": { "protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": { "name": "rimewright-selftest", "version": "1" } } }));
    let _ = writeln!(stdin, "{}", json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }));
    let _ = writeln!(stdin, "{}", json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" }));
    let _ = stdin.flush();
    let mut tools: Vec<String> = vec![];
    let mut server = String::new();
    let deadline = Instant::now() + Duration::from_secs(6);
    while Instant::now() < deadline && tools.is_empty() {
        if let Ok(line) = rx.recv_timeout(Duration::from_millis(300)) {
            if let Ok(v) = serde_json::from_str::<Value>(&line) {
                if v["id"] == 1 {
                    server = format!("{} {}", v["result"]["serverInfo"]["name"].as_str().unwrap_or(""), v["result"]["serverInfo"]["version"].as_str().unwrap_or(""));
                }
                if v["id"] == 2 {
                    tools = v["result"]["tools"].as_array().map(|a| a.iter().filter_map(|t| t["name"].as_str().map(|s| s.to_string())).collect()).unwrap_or_default();
                }
            }
        }
    }
    let _ = child.kill();
    let _ = child.wait();
    if tools.is_empty() {
        return Err("The MCP server did not answer in time.".into());
    }
    Ok(json!({ "server": server.trim(), "tools": tools }))
}
