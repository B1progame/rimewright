// Console Connect: a tiny DNS server for the local network.
// Game consoles cannot type a server address, but they can use a custom DNS server. This one answers the names of Bedrock's
// "featured servers" with this PC; every other name is forwarded to a normal DNS server. Only private network clients are served.
use super::*;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, UdpSocket};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::OnceLock;

struct Runtime {
    stop: Arc<AtomicBool>,
    redirected: Arc<AtomicU64>,
    forwarded: Arc<AtomicU64>,
    last: Arc<Mutex<VecDeque<String>>>,
    hosts: Vec<String>,
}

static RT: OnceLock<Mutex<Option<Runtime>>> = OnceLock::new();
fn rt() -> &'static Mutex<Option<Runtime>> {
    RT.get_or_init(|| Mutex::new(None))
}

fn private(ip: &IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => v.is_private() || v.is_loopback() || v.is_link_local(),
        IpAddr::V6(v) => v.is_loopback(),
    }
}

/// (name, qtype, end of question section)
fn parse_question(p: &[u8]) -> Option<(String, u16, usize)> {
    if p.len() < 17 || (p[2] & 0x80) != 0 || u16::from_be_bytes([p[4], p[5]]) != 1 {
        return None;
    }
    let (mut i, mut name) = (12usize, String::new());
    loop {
        let l = *p.get(i)? as usize;
        if l == 0 {
            i += 1;
            break;
        }
        if l & 0xC0 != 0 {
            return None;
        }
        if !name.is_empty() {
            name.push('.');
        }
        name.push_str(&String::from_utf8_lossy(p.get(i + 1..i + 1 + l)?).to_lowercase());
        i += 1 + l;
    }
    let qtype = u16::from_be_bytes([*p.get(i)?, *p.get(i + 1)?]);
    Some((name, qtype, i + 4))
}

fn matches(name: &str, hosts: &[String]) -> bool {
    hosts.iter().any(|h| name == h || name.ends_with(&format!(".{h}")))
}

fn answer(q: &[u8], end: usize, ip: Option<Ipv4Addr>) -> Vec<u8> {
    let mut r = q[..end].to_vec();
    r[2] = 0x81; // response, recursion desired
    r[3] = 0x80; // recursion available, no error
    r[6] = 0;
    r[7] = if ip.is_some() { 1 } else { 0 };
    r[8..12].copy_from_slice(&[0, 0, 0, 0]);
    if let Some(ip) = ip {
        r.extend_from_slice(&[0xC0, 0x0C, 0, 1, 0, 1, 0, 0, 0, 30, 0, 4]);
        r.extend_from_slice(&ip.octets());
    }
    r
}

/// The address of this PC that the given client can reach.
fn local_ip_for(peer: SocketAddr) -> Option<Ipv4Addr> {
    let s = UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect(peer).ok()?;
    match s.local_addr().ok()?.ip() {
        IpAddr::V4(v) if !v.is_loopback() => Some(v),
        _ => None,
    }
}

pub fn lan_ip() -> Option<Ipv4Addr> {
    let s = UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect("8.8.8.8:80").ok()?;
    match s.local_addr().ok()?.ip() {
        IpAddr::V4(v) => Some(v),
        _ => None,
    }
}

#[tauri::command]
pub fn dns_start(hosts: Vec<String>, upstream: String, override_ip: String) -> Result<(), String> {
    let mut g = rt().lock().unwrap();
    if g.is_some() {
        return Ok(());
    }
    let hosts: Vec<String> = hosts.iter().map(|h| h.trim().trim_end_matches('.').to_lowercase()).filter(|h| !h.is_empty() && h.len() < 200 && h.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')).collect();
    if hosts.is_empty() {
        return Err("Add at least one server name to redirect.".into());
    }
    let up: SocketAddr = format!("{}:53", upstream.trim()).parse().map_err(|_| "The upstream DNS server must be an IP address like 1.1.1.1".to_string())?;
    let fixed: Option<Ipv4Addr> = if override_ip.trim().is_empty() { None } else { Some(override_ip.trim().parse().map_err(|_| "The PC address must look like 192.168.1.20".to_string())?) };
    // Port 53 is often held by Windows itself (Internet Connection Sharing, Hyper-V, WSL). If the wildcard address is taken,
    // listen on each private network address of this PC instead.
    let mut socks: Vec<UdpSocket> = vec![];
    if let Ok(s) = UdpSocket::bind("0.0.0.0:53") {
        socks.push(s);
    } else {
        let nets = sysinfo::Networks::new_with_refreshed_list();
        let mut ips: Vec<Ipv4Addr> = vec![];
        for (_, d) in nets.iter() {
            for n in d.ip_networks() {
                if let IpAddr::V4(v) = n.addr {
                    if v.is_private() && !ips.contains(&v) {
                        ips.push(v);
                    }
                }
            }
        }
        for ip in ips {
            if let Ok(s) = UdpSocket::bind((ip, 53)) {
                socks.push(s);
            }
        }
    }
    if socks.is_empty() {
        return Err("Could not open DNS port 53: another program holds it on every network address of this PC.".into());
    }
    let (stop, redirected, forwarded, last) = (Arc::new(AtomicBool::new(false)), Arc::new(AtomicU64::new(0)), Arc::new(AtomicU64::new(0)), Arc::new(Mutex::new(VecDeque::new())));
    for sock in socks {
        sock.set_read_timeout(Some(Duration::from_millis(400))).ok();
        let bound: Option<Ipv4Addr> = match sock.local_addr().map(|a| a.ip()) {
            Ok(IpAddr::V4(v)) if !v.is_unspecified() => Some(v),
            _ => None,
        };
        let (s2, r2, f2, l2, h2) = (stop.clone(), redirected.clone(), forwarded.clone(), last.clone(), hosts.clone());
        thread::spawn(move || {
            let sock = Arc::new(sock);
            let mut buf = [0u8; 1500];
            while !s2.load(Ordering::Relaxed) {
                let Ok((n, peer)) = sock.recv_from(&mut buf) else { continue };
                if !private(&peer.ip()) {
                    continue; // never act as an open resolver for the internet
                }
                let pkt = buf[..n].to_vec();
                match parse_question(&pkt) {
                    Some((name, qtype, end)) if matches(&name, &h2) => {
                        r2.fetch_add(1, Ordering::Relaxed);
                        {
                            let mut l = l2.lock().unwrap();
                            l.push_back(format!("{} -> this PC", name));
                            if l.len() > 12 {
                                l.pop_front();
                            }
                        }
                        let ip = if qtype == 1 { fixed.or(bound).or_else(|| local_ip_for(peer)) } else { None }; // AAAA etc: empty answer, console falls back to IPv4
                        let _ = sock.send_to(&answer(&pkt, end, ip), peer);
                    }
                    _ => {
                        f2.fetch_add(1, Ordering::Relaxed);
                        let sock = sock.clone();
                        thread::spawn(move || {
                            if let Ok(u) = UdpSocket::bind("0.0.0.0:0") {
                                u.set_read_timeout(Some(Duration::from_secs(3))).ok();
                                if u.send_to(&pkt, up).is_ok() {
                                    let mut b = [0u8; 1500];
                                    if let Ok((m, _)) = u.recv_from(&mut b) {
                                        let _ = sock.send_to(&b[..m], peer);
                                    }
                                }
                            }
                        });
                    }
                }
            }
        });
    }
    *g = Some(Runtime { stop, redirected, forwarded, last, hosts });
    Ok(())
}

#[tauri::command]
pub fn dns_stop() {
    if let Some(r) = rt().lock().unwrap().take() {
        r.stop.store(true, Ordering::Relaxed);
    }
}

#[tauri::command]
pub fn dns_status() -> Value {
    let ip = lan_ip().map(|i| i.to_string());
    match rt().lock().unwrap().as_ref() {
        Some(r) => json!({ "running": true, "ip": ip, "redirected": r.redirected.load(Ordering::Relaxed), "forwarded": r.forwarded.load(Ordering::Relaxed), "last": r.last.lock().unwrap().iter().cloned().collect::<Vec<_>>(), "hosts": r.hosts }),
        None => json!({ "running": false, "ip": ip, "redirected": 0, "forwarded": 0, "last": [], "hosts": [] }),
    }
}

// ---- lobby plugin (server list shown to players who join) ----
static LOBBY_WHL: &[u8] = include_bytes!("../assets/endstone_rimewright_lobby-0.2.0-py3-none-any.whl");
const LOBBY_FILE: &str = "endstone_rimewright_lobby-0.2.0-py3-none-any.whl";

fn plugins_dir(st: &AppState) -> PathBuf {
    let cfg = st.cfg.lock().unwrap().clone();
    instance_dir(&cfg, &st.data_dir).join("plugins")
}

/// Installs the lobby plugin and writes its config. Takes effect for the next player who joins (the config is re-read on every join); a first install needs a server restart.
#[tauri::command]
pub fn lobby_apply(st: State<AppState>, config: Value) -> Result<bool, String> {
    let dir = plugins_dir(&st);
    fs::create_dir_all(dir.join("rimewright_lobby")).map_err(|e| e.to_string())?;
    let target = dir.join(LOBBY_FILE);
    let fresh = fs::read(&target).map(|b| b != LOBBY_WHL).unwrap_or(true);
    if fresh {
        let _ = fs::remove_file(dir.join(".disabled").join(LOBBY_FILE));
        fs::write(&target, LOBBY_WHL).map_err(|e| e.to_string())?;
    }
    let text = serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?;
    fs::write(dir.join("rimewright_lobby").join("config.json"), text).map_err(|e| e.to_string())?;
    Ok(fresh)
}

#[tauri::command]
pub fn lobby_installed(st: State<AppState>) -> bool {
    plugins_dir(&st).join(LOBBY_FILE).exists()
}
