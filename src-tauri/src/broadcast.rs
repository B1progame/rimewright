// Console Connect, "Add Friend" method: runs MCXboxBroadcast (GPL-3.0, https://github.com/MCXboxBroadcast/Broadcaster) as a separate hidden program.
// It signs in with a separate Microsoft account (an "alt" account for friends) and shows a joinable session in that account's friends' Friends tab.
// Joining it sends the player to the address configured here (normally this PC's server, which shows the server list).
// Nothing is downloaded until the user clicks Install; the jar is never bundled.
use super::*;
use std::sync::OnceLock;

const JAR_URL: &str = "https://github.com/MCXboxBroadcast/Broadcaster/releases/latest/download/MCXboxBroadcastStandalone.jar";

struct Live {
    child: Child,
    lines: Arc<Mutex<VecDeque<String>>>,
    /// The Microsoft sign-in code, kept apart so a noisy log can never push it out.
    code: Arc<Mutex<Option<String>>>,
}
static LIVE: OnceLock<Mutex<Option<Live>>> = OnceLock::new();
fn live() -> &'static Mutex<Option<Live>> {
    LIVE.get_or_init(|| Mutex::new(None))
}

fn dir(st: &AppState) -> PathBuf {
    st.data_dir.join("broadcast")
}

fn java_ok() -> bool {
    Command::new("java").arg("-version").creation_flags(CREATE_NO_WINDOW).stdout(Stdio::null()).stderr(Stdio::null()).status().map(|s| s.success()).unwrap_or(false)
}

#[tauri::command]
pub fn broadcast_status(st: State<AppState>) -> Value {
    let jar = dir(&st).join("MCXboxBroadcastStandalone.jar");
    let mut g = live().lock().unwrap();
    let mut running = false;
    let mut lines: Vec<String> = vec![];
    if let Some(l) = g.as_mut() {
        running = matches!(l.child.try_wait(), Ok(None));
        lines = l.lines.lock().unwrap().iter().cloned().collect();
    }
    if !running {
        *g = None;
    }
    let code = g.as_ref().and_then(|l| l.code.lock().unwrap().clone());
    json!({ "java": java_ok(), "installed": jar.exists(), "running": running, "code": code, "lines": lines.iter().rev().take(14).rev().collect::<Vec<_>>() })
}

#[tauri::command]
pub fn broadcast_install(app: AppHandle, st: State<AppState>) -> Result<(), String> {
    let d = dir(&st);
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    thread::spawn(move || {
        let dest = d.join("MCXboxBroadcastStandalone.jar");
        let tmp = d.join("download.part");
        let res = (|| -> Result<(), String> {
            let r = ureq::get(JAR_URL).set("User-Agent", "rimewright").call().map_err(|e| e.to_string())?;
            let total = r.header("Content-Length").and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
            let mut rd = r.into_reader();
            let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
            let (mut buf, mut done, mut last) = (vec![0u8; 1 << 16], 0u64, Instant::now());
            loop {
                let n = rd.read(&mut buf).map_err(|e| e.to_string())?;
                if n == 0 {
                    break;
                }
                f.write_all(&buf[..n]).map_err(|e| e.to_string())?;
                done += n as u64;
                if last.elapsed() > Duration::from_millis(200) {
                    last = Instant::now();
                    let _ = app.emit("broadcast-progress", json!({ "done": done, "total": total }));
                }
            }
            drop(f);
            // a real jar is a zip: refuse anything else
            let mut magic = [0u8; 2];
            fs::File::open(&tmp).and_then(|mut f| f.read_exact(&mut magic)).map_err(|e| e.to_string())?;
            if &magic != b"PK" || done < 1_000_000 {
                let _ = fs::remove_file(&tmp);
                return Err("The download is not a valid program file.".into());
            }
            fs::rename(&tmp, &dest).map_err(|e| e.to_string())
        })();
        let _ = app.emit("broadcast-progress", json!({ "finished": true, "error": res.err() }));
    });
    Ok(())
}

fn patch_yaml(text: &str, edits: &[(&str, String)]) -> String {
    let mut done = vec![false; edits.len()];
    let mut out: Vec<String> = vec![];
    for line in text.lines() {
        let t = line.trim_start();
        let mut replaced = false;
        for (i, (k, v)) in edits.iter().enumerate() {
            if !done[i] && t.starts_with(&format!("{k}:")) {
                let indent = &line[..line.len() - t.len()];
                out.push(format!("{indent}{k}: \"{v}\""));
                done[i] = true;
                replaced = true;
                break;
            }
        }
        if !replaced {
            out.push(line.to_string());
        }
    }
    out.join("\n") + "\n"
}

fn spawn(d: &Path) -> Result<Child, String> {
    Command::new("java")
        .args(["-jar", "MCXboxBroadcastStandalone.jar"])
        .current_dir(d)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("Could not start Java: {e}"))
}

#[tauri::command]
pub fn broadcast_start(st: State<AppState>, host: String, port: u16, host_name: String, world_name: String) -> Result<(), String> {
    let d = dir(&st);
    if !d.join("MCXboxBroadcastStandalone.jar").exists() {
        return Err("Install the broadcaster first.".into());
    }
    if !java_ok() {
        return Err("Java 17 or newer is needed. Install it (for example from adoptium.net) and try again.".into());
    }
    let host = host.trim().to_string();
    if host.is_empty() || host.len() > 200 || !host.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-') {
        return Err("The server address must be an IP address or a name like play.example.com.".into());
    }
    let clean = |s: &str| s.chars().filter(|c| !matches!(c, '"' | '\\' | '\n' | '\r' | ':' | '#')).take(60).collect::<String>();
    let mut g = live().lock().unwrap();
    if let Some(l) = g.as_mut() {
        if matches!(l.child.try_wait(), Ok(None)) {
            return Ok(());
        }
    }
    let cfg = d.join("config.yml");
    if !cfg.exists() {
        // first run creates its default config; give it a few seconds, then stop it so we can fill in the address
        let mut c = spawn(&d)?;
        let t0 = Instant::now();
        while t0.elapsed() < Duration::from_secs(20) && !cfg.exists() {
            thread::sleep(Duration::from_millis(300));
        }
        let _ = c.kill();
        let _ = c.wait();
        if !cfg.exists() {
            return Err("The broadcaster did not create its settings file.".into());
        }
    }
    let text = fs::read_to_string(&cfg).map_err(|e| e.to_string())?;
    let patched = patch_yaml(&text, &[("remote-address", host), ("remote-port", port.to_string()), ("host-name", clean(&host_name)), ("world-name", clean(&world_name))]);
    fs::write(&cfg, patched).map_err(|e| e.to_string())?;
    let mut child = spawn(&d)?;
    let lines = Arc::new(Mutex::new(VecDeque::new()));
    let code: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
    for pipe in [child.stdout.take().map(|s| Box::new(s) as Box<dyn Read + Send>), child.stderr.take().map(|s| Box::new(s) as Box<dyn Read + Send>)].into_iter().flatten() {
        let l = lines.clone();
        let cd = code.clone();
        thread::spawn(move || {
            for line in BufReader::new(pipe).lines().map_while(Result::ok) {
                if let Some(c) = line.split("enter the code ").nth(1) {
                    *cd.lock().unwrap() = Some(c.split_whitespace().next().unwrap_or("").trim_end_matches('.').to_string());
                }
                // Java stack traces are noise for the user; keep the line that names the error but not the frames
                let t = line.trim_start();
                if t.starts_with("at ") || t.starts_with("Caused by:") || t.starts_with("... ") {
                    continue;
                }
                let mut q = l.lock().unwrap();
                q.push_back(line.chars().take(300).collect());
                if q.len() > 60 {
                    q.pop_front();
                }
            }
        });
    }
    *g = Some(Live { child, lines, code });
    Ok(())
}

pub fn kill() {
    if let Some(mut l) = live().lock().unwrap().take() {
        let _ = l.child.kill();
        let _ = l.child.wait();
    }
}

#[tauri::command]
pub fn broadcast_stop() {
    kill();
}

#[tauri::command]
pub fn broadcast_open_folder(st: State<AppState>) {
    let d = dir(&st);
    let _ = fs::create_dir_all(&d);
    let _ = Command::new("explorer.exe").arg(d).creation_flags(CREATE_NO_WINDOW).spawn();
}
