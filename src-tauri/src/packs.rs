// Studio mods (folders with mod.json) and Minecraft packs (.mcpack / .mcaddon / .zip behaviour and resource packs).
use super::*;
use std::collections::HashMap;

fn safe_name(s: &str) -> String {
    let n: String = s.chars().map(|c| if c.is_alphanumeric() || c == ' ' || c == '-' || c == '_' || c == '.' { c } else { '_' }).collect();
    let n = n.trim().trim_matches('.').to_string();
    if n.is_empty() { "pack".into() } else { n }
}

pub fn mods_dir(cfg: &Config, data: &Path) -> PathBuf {
    if !cfg.mods_dir.is_empty() {
        PathBuf::from(&cfg.mods_dir)
    } else {
        data.join("mods")
    }
}

fn extract_zip(src: &Path, dst: &Path) -> Result<(), String> {
    let f = fs::File::open(src).map_err(|e| e.to_string())?;
    let mut z = zip::ZipArchive::new(f).map_err(|e| format!("Not a valid archive: {e}"))?;
    for i in 0..z.len() {
        let mut e = z.by_index(i).map_err(|e| e.to_string())?;
        // enclosed_name rejects path traversal (zip-slip)
        let Some(rel) = e.enclosed_name() else { continue };
        let out = dst.join(rel);
        if e.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
        } else {
            if let Some(p) = out.parent() {
                fs::create_dir_all(p).map_err(|e| e.to_string())?;
            }
            let mut w = fs::File::create(&out).map_err(|e| e.to_string())?;
            std::io::copy(&mut e, &mut w).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn find_files(dir: &Path, name: &str, depth: usize, out: &mut Vec<PathBuf>) {
    if depth > 4 {
        return;
    }
    if let Ok(rd) = fs::read_dir(dir) {
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() {
                find_files(&p, name, depth + 1, out);
            } else if p.file_name().map(|n| n.eq_ignore_ascii_case(name)).unwrap_or(false) {
                out.push(p);
            }
        }
    }
}

fn strip_json_comments(s: &str) -> String {
    // manifests in the wild contain // comments and trailing commas
    let mut out = String::new();
    let mut in_str = false;
    let mut chars = s.trim_start_matches('\u{feff}').chars().peekable();
    while let Some(c) = chars.next() {
        if in_str {
            out.push(c);
            if c == '\\' {
                if let Some(n) = chars.next() {
                    out.push(n);
                }
            } else if c == '"' {
                in_str = false;
            }
        } else if c == '"' {
            in_str = true;
            out.push(c);
        } else if c == '/' && chars.peek() == Some(&'/') {
            while let Some(&n) = chars.peek() {
                if n == '\n' {
                    break;
                }
                chars.next();
            }
        } else {
            out.push(c);
        }
    }
    out.replace(",]", "]").replace(",}", "}").replace(", ]", "]").replace(", }", "}")
}

#[derive(Serialize, Deserialize, Clone)]
pub struct PackRec {
    uuid: String,
    name: String,
    version: Vec<u32>,
    kind: String, // behavior | resource
    folder: String,
}

fn packs_file(st: &AppState) -> PathBuf {
    st.data_dir.join("packs.json")
}
fn load_packs(st: &AppState) -> Vec<PackRec> {
    fs::read_to_string(packs_file(st)).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}
fn save_packs(st: &AppState, p: &[PackRec]) {
    let _ = fs::write(packs_file(st), serde_json::to_string_pretty(p).unwrap_or_default());
}

fn world_pack_file(inst: &Path, level: &str, kind: &str) -> PathBuf {
    inst.join("worlds").join(level).join(if kind == "behavior" { "world_behavior_packs.json" } else { "world_resource_packs.json" })
}
fn read_world_packs(f: &Path) -> Vec<Value> {
    fs::read_to_string(f).ok().and_then(|s| serde_json::from_str::<Vec<Value>>(&strip_json_comments(&s)).ok()).unwrap_or_default()
}

#[tauri::command]
pub fn import_pack(st: State<AppState>, path: String) -> Result<Vec<String>, String> {
    import_pack_inner(&st, &path).map(|v| v.into_iter().map(|(_, n)| n).collect())
}

pub fn import_pack_inner(st: &AppState, path: &str) -> Result<Vec<(String, String)>, String> {
    let path = path.to_string();
    let src = PathBuf::from(&path);
    let cfg = st.cfg.lock().unwrap().clone();
    let inst = instance_dir(&cfg, &st.data_dir);
    let tmp = st.data_dir.join("tmp-import");
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    if src.is_dir() {
        copy_dir(&src, &tmp, &[], |_| {}).map_err(|e| e.to_string())?;
    } else {
        extract_zip(&src, &tmp)?;
        // .mcaddon may contain nested .mcpack files
        let mut nested = vec![];
        if let Ok(rd) = fs::read_dir(&tmp) {
            for e in rd.flatten() {
                let n = e.file_name().to_string_lossy().to_lowercase();
                if n.ends_with(".mcpack") || n.ends_with(".zip") {
                    nested.push(e.path());
                }
            }
        }
        for n in nested {
            let d = tmp.join(format!("{}-x", n.file_stem().unwrap_or_default().to_string_lossy()));
            let _ = extract_zip(&n, &d);
        }
    }
    let mut manifests = vec![];
    find_files(&tmp, "manifest.json", 0, &mut manifests);
    if manifests.is_empty() {
        let _ = fs::remove_dir_all(&tmp);
        return Err("No manifest.json found: this does not look like a Minecraft pack.".into());
    }
    let mut recs = load_packs(&st);
    let mut names = vec![];
    for m in manifests {
        let text = fs::read_to_string(&m).map_err(|e| e.to_string())?;
        let v: Value = serde_json::from_str(&strip_json_comments(&text)).map_err(|e| format!("Bad manifest: {e}"))?;
        let uuid = v["header"]["uuid"].as_str().ok_or("manifest has no header.uuid")?.to_string();
        let name = v["header"]["name"].as_str().unwrap_or("Pack").to_string();
        let version: Vec<u32> = v["header"]["version"].as_array().map(|a| a.iter().map(|x| x.as_u64().unwrap_or(0) as u32).collect()).unwrap_or(vec![1, 0, 0]);
        let ty = v["modules"][0]["type"].as_str().unwrap_or("data");
        let kind = if ty == "resources" { "resource" } else { "behavior" };
        let root = m.parent().unwrap().to_path_buf();
        let folder = safe_name(&format!("{}-{}", name, &uuid[..8.min(uuid.len())]));
        let dest = inst.join(if kind == "behavior" { "behavior_packs" } else { "resource_packs" }).join(&folder);
        let _ = fs::remove_dir_all(&dest);
        copy_dir(&root, &dest, &[], |_| {}).map_err(|e| e.to_string())?;
        recs.retain(|r| r.uuid != uuid);
        names.push((uuid.clone(), name.clone()));
        recs.push(PackRec { uuid, name, version, kind: kind.into(), folder });
    }
    save_packs(st, &recs);
    let _ = fs::remove_dir_all(&tmp);
    Ok(names)
}

#[tauri::command]
pub fn list_packs(st: State<AppState>) -> Value {
    list_packs_inner(&st)
}

fn dir_size(dir: &Path, depth: usize) -> u64 {
    if depth > 8 {
        return 0;
    }
    fs::read_dir(dir).map(|rd| rd.flatten().map(|e| match e.metadata() { Ok(m) if m.is_dir() => dir_size(&e.path(), depth + 1), Ok(m) => m.len(), _ => 0 }).sum()).unwrap_or(0)
}

pub fn list_packs_inner(st: &AppState) -> Value {
    let cfg = st.cfg.lock().unwrap().clone();
    let inst = instance_dir(&cfg, &st.data_dir);
    let packs = load_packs(&st);
    let mut enabled: HashMap<String, bool> = HashMap::new();
    for kind in ["behavior", "resource"] {
        for e in read_world_packs(&world_pack_file(&inst, &cfg.level_name, kind)) {
            if let Some(id) = e["pack_id"].as_str() {
                enabled.insert(id.to_string(), true);
            }
        }
    }
    json!({ "world": cfg.level_name, "items": packs.iter().map(|p| json!({ "uuid": p.uuid, "name": p.name, "version": p.version, "kind": p.kind, "enabled": enabled.contains_key(&p.uuid), "size": dir_size(&inst.join(if p.kind == "behavior" { "behavior_packs" } else { "resource_packs" }).join(&p.folder), 0) })).collect::<Vec<_>>(), "require_packs": cfg.require_packs })
}

#[tauri::command]
pub fn set_pack_enabled(st: State<AppState>, uuid: String, enabled: bool) -> Result<(), String> {
    set_pack_enabled_inner(&st, &uuid, enabled)
}

pub fn set_pack_enabled_inner(st: &AppState, uuid: &str, enabled: bool) -> Result<(), String> {
    let uuid = uuid.to_string();
    let cfg = st.cfg.lock().unwrap().clone();
    let inst = instance_dir(&cfg, &st.data_dir);
    let packs = load_packs(&st);
    let p = packs.iter().find(|p| p.uuid == uuid).ok_or("Unknown pack")?;
    let f = world_pack_file(&inst, &cfg.level_name, &p.kind);
    fs::create_dir_all(f.parent().unwrap()).map_err(|e| e.to_string())?;
    let mut list = read_world_packs(&f);
    list.retain(|e| e["pack_id"].as_str() != Some(&uuid));
    if enabled {
        list.push(json!({ "pack_id": uuid, "version": p.version }));
    }
    fs::write(&f, serde_json::to_string_pretty(&list).unwrap_or_default()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn remove_pack(st: State<AppState>, uuid: String) -> Result<(), String> {
    let cfg = st.cfg.lock().unwrap().clone();
    let inst = instance_dir(&cfg, &st.data_dir);
    let mut packs = load_packs(&st);
    let Some(i) = packs.iter().position(|p| p.uuid == uuid) else { return Err("Unknown pack".into()) };
    let p = packs.remove(i);
    let from = inst.join(if p.kind == "behavior" { "behavior_packs" } else { "resource_packs" }).join(&p.folder);
    let to = inst.join("_removed_packs").join(&p.folder);
    let _ = fs::create_dir_all(inst.join("_removed_packs"));
    // moved aside, never deleted
    let _ = fs::rename(&from, &to);
    for kind in ["behavior", "resource"] {
        let f = world_pack_file(&inst, &cfg.level_name, kind);
        if f.exists() {
            let mut l = read_world_packs(&f);
            l.retain(|e| e["pack_id"].as_str() != Some(&uuid));
            let _ = fs::write(&f, serde_json::to_string_pretty(&l).unwrap_or_default());
        }
    }
    save_packs(&st, &packs);
    Ok(())
}

// ------------------------------------------------------------------ studio mods
fn read_manifest(dir: &Path) -> Option<Value> {
    let t = fs::read_to_string(dir.join("mod.json")).ok()?;
    serde_json::from_str(&strip_json_comments(&t)).ok()
}

#[tauri::command]
pub fn list_studio_mods(st: State<AppState>) -> Value {
    let cfg = st.cfg.lock().unwrap().clone();
    let dir = mods_dir(&cfg, &st.data_dir);
    let inst = instance_dir(&cfg, &st.data_dir);
    let mut items = vec![];
    if let Ok(rd) = fs::read_dir(&dir) {
        for e in rd.flatten() {
            if !e.path().is_dir() {
                continue;
            }
            if let Some(m) = read_manifest(&e.path()) {
                let id = m["id"].as_str().unwrap_or("").to_string();
                if id.is_empty() {
                    continue;
                }
                let plugin = m["plugin"].as_str().unwrap_or("");
                let installed = !plugin.is_empty() && inst.join("plugins").join(plugin).exists();
                items.push(json!({ "id": id, "name": m["name"], "version": m["version"], "author": m["author"], "description": m["description"], "page": m["page"], "pages": pages_of(&m), "settings": m["settings"], "plugin": plugin,
                    "permissions": m["permissions"], "enabled": cfg.enabled_mods.contains(&id), "installed": installed, "path": e.path().to_string_lossy() }));
            }
        }
    }
    json!({ "dir": dir.to_string_lossy(), "items": items })
}

#[tauri::command]
pub fn set_studio_mod_enabled(st: State<AppState>, id: String, enabled: bool) -> Result<(), String> {
    set_mod_enabled_inner(&st, &id, enabled)
}

pub fn set_mod_enabled_inner(st: &AppState, id: &str, enabled: bool) -> Result<(), String> {
    let id = id.to_string();
    let cfg0 = st.cfg.lock().unwrap().clone();
    let dir = mods_dir(&cfg0, &st.data_dir);
    let inst = instance_dir(&cfg0, &st.data_dir);
    let mdir = fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten().map(|e| e.path()).find(|p| read_manifest(p).map(|m| m["id"].as_str() == Some(&id)).unwrap_or(false)).ok_or("Mod not found")?;
    let m = read_manifest(&mdir).unwrap();
    if let Some(plugin) = m["plugin"].as_str().filter(|p| !p.is_empty() && !p.contains(['/', '\\'])) {
        let target = inst.join("plugins").join(plugin);
        if enabled {
            let src = mdir.join(plugin);
            if !src.exists() {
                return Err(format!("{plugin} is not built yet. Ask your AI assistant to build the mod, or place the file in the mod folder."));
            }
            fs::create_dir_all(inst.join("plugins")).map_err(|e| e.to_string())?;
            fs::copy(&src, &target).map_err(|e| e.to_string())?;
        } else if target.exists() {
            let off = inst.join("plugins").join(".disabled");
            let _ = fs::create_dir_all(&off);
            fs::rename(&target, off.join(plugin)).map_err(|e| e.to_string())?;
        }
    }
    {
        let mut cfg = st.cfg.lock().unwrap();
        cfg.enabled_mods.retain(|x| x != &id);
        if enabled {
            cfg.enabled_mods.push(id);
        }
    }
    save_cfg(&st);
    Ok(())
}

#[tauri::command]
pub fn import_studio_mod(st: State<AppState>, path: String) -> Result<String, String> {
    let src = PathBuf::from(&path);
    let cfg = st.cfg.lock().unwrap().clone();
    let dir = mods_dir(&cfg, &st.data_dir);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let tmp = st.data_dir.join("tmp-mod");
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    if src.is_dir() {
        copy_dir(&src, &tmp, &[], |_| {}).map_err(|e| e.to_string())?;
    } else {
        extract_zip(&src, &tmp)?;
    }
    let mut found = vec![];
    find_files(&tmp, "mod.json", 0, &mut found);
    let mj = found.first().ok_or("No mod.json found: a Rimewright mod needs one.")?;
    let root = mj.parent().unwrap().to_path_buf();
    let m = read_manifest(&root).ok_or("mod.json is not valid JSON")?;
    let id = safe_name(m["id"].as_str().ok_or("mod.json needs an id")?);
    let dest = dir.join(&id);
    let _ = fs::remove_dir_all(&dest);
    copy_dir(&root, &dest, &[], |_| {}).map_err(|e| e.to_string())?;
    let _ = fs::remove_dir_all(&tmp);
    Ok(m["name"].as_str().unwrap_or(&id).to_string())
}

#[tauri::command]
pub fn mods_dir_path(st: State<AppState>) -> String {
    let cfg = st.cfg.lock().unwrap().clone();
    let d = mods_dir(&cfg, &st.data_dir);
    let _ = fs::create_dir_all(&d);
    d.to_string_lossy().to_string()
}

// ------------------------------------------------------------------ create a new mod from the template
const T_PLUGIN: &str = include_str!("../templates/plugin.cpp");
const T_STUDIO: &str = include_str!("../templates/studio.h");
const T_CMAKE: &str = include_str!("../templates/CMakeLists.txt");
const T_BUILD: &str = include_str!("../templates/build.ps1");
const T_UI: &str = include_str!("../templates/ui_index.html");

fn camel(id: &str) -> String {
    id.split(|c| c == '-' || c == '_').filter(|p| !p.is_empty()).map(|p| p[..1].to_uppercase() + &p[1..]).collect::<String>() + "Plugin"
}
fn fill(t: &str, id: &str, name: &str, desc: &str) -> String {
    let plug = id.replace('-', "_");
    let cmd: String = id.chars().filter(|c| c.is_ascii_alphanumeric()).take(16).collect();
    t.replace("{{ID_PLUGIN}}", &plug).replace("{{ID_CMD}}", &cmd).replace("{{ID}}", id).replace("{{CLASS}}", &camel(id)).replace("{{NAME}}", name).replace("{{DESCRIPTION}}", &desc.replace('"', "'"))
}

#[tauri::command]
pub fn create_studio_mod(st: State<AppState>, id: String, name: String, description: String, kind: String) -> Result<String, String> {
    if id.is_empty() || id.len() > 40 || !id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_') || !id.chars().next().map(|c| c.is_ascii_lowercase()).unwrap_or(false) {
        return Err("The id must be lowercase letters, digits, - or _ and start with a letter.".into());
    }
    let cfg = st.cfg.lock().unwrap().clone();
    let dir = mods_dir(&cfg, &st.data_dir).join(&id);
    if dir.exists() {
        return Err("A mod with that id already exists.".into());
    }
    let name = if name.trim().is_empty() { id.clone() } else { name.trim().to_string() };
    let desc = if description.trim().is_empty() { "A Rimewright mod".to_string() } else { description.trim().to_string() };
    let plugin = kind == "plugin" || kind == "both";
    let page = kind == "page" || kind == "both";
    fs::create_dir_all(dir.join("src")).map_err(|e| e.to_string())?;
    let mut m = json!({ "id": id, "name": name, "version": "0.1.0", "author": "", "description": desc, "permissions": ["events"] });
    let w = |rel: &str, text: String| -> Result<(), String> {
        let p = dir.join(rel);
        if let Some(par) = p.parent() {
            fs::create_dir_all(par).map_err(|e| e.to_string())?;
        }
        fs::write(p, text).map_err(|e| e.to_string())
    };
    if plugin {
        m["plugin"] = json!(format!("{}.dll", id.replace('-', "_")));
        w("src/plugin.cpp", fill(T_PLUGIN, &id, &name, &desc))?;
        w("src/studio.h", fill(T_STUDIO, &id, &name, &desc))?;
        w("CMakeLists.txt", fill(T_CMAKE, &id, &name, &desc))?;
        w("build.ps1", fill(T_BUILD, &id, &name, &desc))?;
    }
    if page {
        m["page"] = json!("ui/index.html");
        m["permissions"] = json!(["events", "console"]);
        w("ui/index.html", fill(T_UI, &id, &name, &desc))?;
    }
    w("mod.json", serde_json::to_string_pretty(&m).unwrap_or_default())?;
    w("README.md", format!("# {name}

{desc}
"))?;
    Ok(dir.to_string_lossy().to_string())
}

// ------------------------------------------------------------------ packs already installed in Minecraft (all accounts and editions)
fn lang_lookup(pack_dir: &Path, key: &str) -> Option<String> {
    let f = pack_dir.join("texts").join("en_US.lang");
    let t = fs::read_to_string(f).ok()?;
    t.lines().find_map(|l| l.strip_prefix(&format!("{key}=")).map(|v| v.split('#').next().unwrap_or("").trim().to_string()))
}

#[tauri::command]
pub fn scan_bedrock_packs() -> Vec<Value> {
    let mut out = vec![];
    for cm in super::bedrock_com_mojang() {
        let (account, product) = (super::account_of(&cm), super::product_of(&cm));
        for (dirname, kind) in [("behavior_packs", "behavior"), ("resource_packs", "resource"), ("development_behavior_packs", "behavior"), ("development_resource_packs", "resource")] {
            let Ok(rd) = fs::read_dir(cm.join(dirname)) else { continue };
            for e in rd.flatten() {
                let dir = e.path();
                let Ok(text) = fs::read_to_string(dir.join("manifest.json")) else { continue };
                let Ok(v) = serde_json::from_str::<Value>(&strip_json_comments(&text)) else { continue };
                let Some(uuid) = v["header"]["uuid"].as_str() else { continue };
                let raw = v["header"]["name"].as_str().unwrap_or("");
                let name = if raw.contains('.') && !raw.contains(' ') { lang_lookup(&dir, raw).unwrap_or_else(|| e.file_name().to_string_lossy().to_string()) } else if raw.is_empty() { e.file_name().to_string_lossy().to_string() } else { raw.to_string() };
                let version: Vec<u32> = v["header"]["version"].as_array().map(|a| a.iter().map(|x| x.as_u64().unwrap_or(0) as u32).collect()).unwrap_or_default();
                out.push(json!({ "uuid": uuid, "name": name, "kind": kind, "version": version, "path": dir.to_string_lossy(), "account": account, "product": product, "dev": dirname.starts_with("development") }));
            }
        }
    }
    out.sort_by(|a, b| a["name"].as_str().unwrap_or("").to_lowercase().cmp(&b["name"].as_str().unwrap_or("").to_lowercase()));
    out
}

// ------------------------------------------------------------------ details pages (local text and GitHub README)
fn safe_repo(r: &str) -> bool {
    let p: Vec<&str> = r.split('/').collect();
    p.len() == 2 && p.iter().all(|s| !s.is_empty() && s.len() < 100 && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c)))
}

#[tauri::command]
pub fn mod_details(st: State<AppState>, id: String) -> Result<Value, String> {
    let cfg = st.cfg.lock().unwrap().clone();
    let dir = mods_dir(&cfg, &st.data_dir);
    let mdir = fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten().map(|e| e.path()).find(|p| read_manifest(p).map(|m| m["id"].as_str() == Some(&id)).unwrap_or(false)).ok_or("Mod not found")?;
    let m = read_manifest(&mdir).unwrap();
    let rel = m["readme"].as_str().unwrap_or("README.md");
    let local = if rel.contains("..") || rel.contains(':') || rel.starts_with('/') || rel.starts_with('\\') { None } else { fs::read_to_string(mdir.join(rel)).ok() };
    let repo = m["repo"].as_str().filter(|r| safe_repo(r)).map(|s| s.to_string());
    Ok(json!({ "id": id, "name": m["name"], "version": m["version"], "author": m["author"], "description": m["description"], "repo": repo, "details": m["details"], "settings": m["settings"], "readme": local,
        "permissions": m["permissions"], "plugin": m["plugin"], "path": mdir.to_string_lossy() }))
}

#[tauri::command]
pub fn fetch_readme(repo: String) -> Result<Value, String> {
    if !safe_repo(&repo) {
        return Err("Invalid repository name.".into());
    }
    let url = format!("https://api.github.com/repos/{repo}/readme");
    let r = ureq::get(&url).set("User-Agent", "rimewright").set("Accept", "application/vnd.github.raw").timeout(Duration::from_secs(12)).call().map_err(|e| match e {
        ureq::Error::Status(404, _) => "This repository has no README (or it is private).".to_string(),
        e => format!("Could not reach GitHub: {e}"),
    })?;
    let mut text = r.into_string().map_err(|e| e.to_string())?;
    text.truncate(400_000);
    Ok(json!({ "text": text, "url": format!("https://github.com/{repo}") }))
}

#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://github.com/") || url.contains(['"', ' ', '^', '&', '|', '<', '>']) {
        return Err("Only GitHub links can be opened from here.".into());
    }
    let _ = Command::new("explorer.exe").arg(url).creation_flags(CREATE_NO_WINDOW).spawn();
    Ok(())
}

// ------------------------------------------------------------------ pages, windows and per-mod settings
pub fn pages_of(m: &Value) -> Value {
    if let Some(a) = m["pages"].as_array() {
        let v: Vec<Value> = a.iter().filter_map(|p| {
            let path = p["path"].as_str()?;
            Some(json!({ "title": p["title"].as_str().unwrap_or(path), "path": path, "window": p["window"].as_bool().unwrap_or(false) }))
        }).collect();
        return json!(v);
    }
    if let Some(p) = m["page"].as_str() {
        return json!([{ "title": m["name"].as_str().unwrap_or("Page"), "path": p, "window": false }]);
    }
    json!([])
}

fn safe_id(id: &str) -> bool {
    !id.is_empty() && id.len() < 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

#[tauri::command]
pub async fn open_mod_window(app: AppHandle, st: State<'_, AppState>, id: String, path: String, title: String, index: u32) -> Result<(), String> {
    if !safe_id(&id) || path.contains("..") || path.contains(':') || path.starts_with('/') || path.starts_with('\\') || path.contains(['?', '#', '"']) {
        return Err("Invalid page.".into());
    }
    let (port, token) = {
        let i = st.bus.info.lock().unwrap();
        (i.0, i.1.clone())
    };
    let label = format!("mod-{id}-{index}");
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.set_focus();
        return Ok(());
    }
    let url = format!("http://127.0.0.1:{port}/mods/{id}/{}?token={token}&mod={id}", path.replace('\\', "/").replace(' ', "%20"));
    tauri::WebviewWindowBuilder::new(&app, label, tauri::WebviewUrl::External(url.parse().map_err(|e| format!("{e}"))?))
        .title(title)
        .inner_size(980.0, 700.0)
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn find_mod_manifest(st: &AppState, id: &str) -> Result<Value, String> {
    let cfg = st.cfg.lock().unwrap().clone();
    let dir = mods_dir(&cfg, &st.data_dir);
    fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten().map(|e| e.path()).filter_map(|p| read_manifest(&p)).find(|m| m["id"].as_str() == Some(id)).ok_or_else(|| "Mod not found".to_string())
}

fn settings_file(st: &AppState, id: &str) -> PathBuf {
    st.data_dir.join("mod_settings").join(format!("{id}.json"))
}

#[tauri::command]
pub fn mod_settings_get(st: State<AppState>, id: String) -> Result<Value, String> {
    if !safe_id(&id) {
        return Err("Invalid id".into());
    }
    let m = find_mod_manifest(&st, &id)?;
    let stored: Value = fs::read_to_string(settings_file(&st, &id)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(json!({}));
    let mut values = serde_json::Map::new();
    for s in m["settings"].as_array().cloned().unwrap_or_default() {
        if let Some(k) = s["key"].as_str() {
            values.insert(k.to_string(), if stored.get(k).is_some() { stored[k].clone() } else { s["default"].clone() });
        }
    }
    Ok(json!({ "schema": m["settings"], "values": values }))
}

#[tauri::command]
pub fn mod_settings_set(app: AppHandle, st: State<AppState>, id: String, key: String, value: Value) -> Result<(), String> {
    if !safe_id(&id) {
        return Err("Invalid id".into());
    }
    let m = find_mod_manifest(&st, &id)?;
    let def = m["settings"].as_array().and_then(|a| a.iter().find(|s| s["key"].as_str() == Some(&key))).cloned().ok_or("Unknown setting")?;
    let ty = def["type"].as_str().unwrap_or("text");
    let ok = match ty {
        "bool" => value.is_boolean(),
        "number" => value.as_f64().map(|n| n >= def["min"].as_f64().unwrap_or(f64::MIN) && n <= def["max"].as_f64().unwrap_or(f64::MAX)).unwrap_or(false),
        "select" => value.as_str().map(|v| def["options"].as_array().map(|o| o.iter().any(|x| x.as_str() == Some(v) || x["value"].as_str() == Some(v))).unwrap_or(false)).unwrap_or(false),
        _ => value.as_str().map(|s| s.len() < 500 && !s.contains('\n')).unwrap_or(false),
    };
    if !ok {
        return Err("That value is not allowed for this setting.".into());
    }
    let f = settings_file(&st, &id);
    let _ = fs::create_dir_all(f.parent().unwrap());
    let mut cur: Value = fs::read_to_string(&f).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(json!({}));
    cur[&key] = value.clone();
    let text = serde_json::to_string_pretty(&cur).map_err(|e| e.to_string())?;
    fs::write(&f, &text).map_err(|e| e.to_string())?;
    // the mod's plugin reads its settings from <server>/plugins/<id>/settings.json
    let cfg = st.cfg.lock().unwrap().clone();
    let pdir = instance_dir(&cfg, &st.data_dir).join("plugins").join(&id);
    if fs::create_dir_all(&pdir).is_ok() {
        let _ = fs::write(pdir.join("settings.json"), &text);
    }
    // optional live command, e.g. "btick playerscale {value}"
    if let Some(tpl) = def["command"].as_str() {
        let v = match &value { Value::Bool(b) => if *b { "on".to_string() } else { "off".to_string() }, Value::Number(n) => n.to_string(), Value::String(s) => s.clone(), _ => String::new() };
        if v.chars().all(|c| c.is_ascii_alphanumeric() || " ._-".contains(c)) && !tpl.contains('\n') {
            let cmd = tpl.replace("{value}", &v);
            push_log(&app, &st.core, "cmd", &format!("> {cmd}"));
            let _ = send_line(&st.core, &cmd);
        }
    }
    Ok(())
}
