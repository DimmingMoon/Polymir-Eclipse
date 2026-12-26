use super::*;
use aes_gcm::{
    Aes128Gcm, KeyInit, Nonce,
    aead::{Aead, OsRng, Payload, rand_core::RngCore},
};
use base64::{
    Engine,
    engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD},
};
use std::{
    io::Read,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tiny_http::{Request, Response, Server};
const LIMIT: u64 = 1048576;
#[derive(Default)]
pub struct Sync {
    snapshot: Arc<Mutex<V>>,
    active: Arc<AtomicBool>,
    code: String,
}
impl Sync {
    pub fn command(&mut self, m: &V, svc: &services::Services) {
        let file = svc.dir.join("pair.bin");
        let tx = svc.tx.clone();
        let hosts: Vec<String> = if_addrs::get_if_addrs()
            .unwrap_or_default()
            .into_iter()
            .filter_map(|i| match i.ip() {
                std::net::IpAddr::V4(ip) if ip.is_private() => Some(ip.to_string()),
                _ => None,
            })
            .collect();
        let mut error = "";
        let mut key = [0; 16];
        let start = match s(&m["type"]) {
            "syncData" => {
                *self.snapshot.lock().unwrap() = m["snapshot"].clone();
                return;
            }
            "syncStop" => {
                self.active.store(false, Ordering::Release);
                self.code.clear();
                let _ = std::fs::remove_file(&file);
                None
            }
            "syncStart" => {
                OsRng.fill_bytes(&mut key);
                Some(s(&m["host"]).to_owned())
            }
            "syncInit" if self.code.is_empty() && file.exists() => std::fs::read(&file)
                .ok()
                .and_then(|b| services::protect(&b, false).ok())
                .and_then(|b| String::from_utf8(b).ok())
                .and_then(|code| {
                    let (host, token) = code.split_once(' ')?;
                    key = URL_SAFE_NO_PAD.decode(token).ok()?.try_into().ok()?;
                    Some(host.to_owned())
                }),
            _ => None,
        };
        if let Some(host) = start {
            self.active.store(false, Ordering::Release);
            self.code.clear();
            if !hosts.contains(&host) {
                error = "Выберите доступную локальную сеть."
            } else if let Ok(server) = Server::http(format!("{host}:47831")) {
                let code = format!("{} {}", host, URL_SAFE_NO_PAD.encode(key));
                if services::protect(code.as_bytes(), true)
                    .and_then(|b| services::atomic(file, &b))
                    .is_ok()
                {
                    self.code = code;
                    self.active = Arc::new(AtomicBool::new(true));
                    let active = self.active.clone();
                    let snapshot = self.snapshot.clone();
                    let p = tx.clone();
                    std::thread::spawn(move || {
                        let cipher = Aes128Gcm::new_from_slice(&key).unwrap();
                        let mut recent = HashMap::new();
                        while active.load(Ordering::Acquire) {
                            if let Ok(Some(mut req)) =
                                server.recv_timeout(Duration::from_millis(250))
                            {
                                let result = exchange(&mut req, &cipher, &mut recent, &snapshot);
                                if let Some((bytes, peer)) =
                                    result.filter(|_| active.load(Ordering::Acquire))
                                {
                                    notify(&p, json!({"peer":peer}));
                                    let _ = req.respond(
                                        Response::from_data(bytes)
                                            .with_header(
                                                "Content-Type: application/octet-stream"
                                                    .parse::<tiny_http::Header>()
                                                    .unwrap(),
                                            )
                                            .with_header(
                                                "Cache-Control: no-store"
                                                    .parse::<tiny_http::Header>()
                                                    .unwrap(),
                                            ),
                                    );
                                } else {
                                    let _ = req.respond(Response::empty(403));
                                }
                            }
                        }
                    });
                } else {
                    error = "Не удалось сохранить ключ."
                }
            } else {
                error = "Порт 47831 занят."
            }
        }
        notify(
            &tx,
            json!({"sync":{"hosts":hosts,"code":self.code,"error":error}}),
        );
    }
}
fn exchange(
    req: &mut Request,
    cipher: &Aes128Gcm,
    recent: &mut HashMap<String, u64>,
    snapshot: &Mutex<V>,
) -> Option<(Vec<u8>, V)> {
    if req.method() != &tiny_http::Method::Post
        || req.url() != "/v1"
        || req.headers().iter().any(|h| h.field.equiv("Origin"))
        || !req.headers().iter().any(|h| {
            h.field.equiv("Content-Type") && h.value.as_str() == "application/octet-stream"
        })
    {
        return None;
    }
    let mut bytes = vec![];
    req.as_reader()
        .take(LIMIT + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    if !(28..=LIMIT).contains(&(bytes.len() as u64)) {
        return None;
    }
    let iv = &bytes[..12];
    let nonce = STANDARD.encode(iv);
    let plain = cipher
        .decrypt(
            Nonce::from_slice(iv),
            Payload {
                msg: &bytes[12..],
                aad: b"polymir-v1/android",
            },
        )
        .ok()?;
    let data: V = serde_json::from_slice(&plain).ok()?;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()?
        .as_millis() as u64;
    recent.retain(|_, t| *t > now);
    if data["time"].as_u64()?.abs_diff(now) > 300000 || recent.contains_key(&nonce) {
        return None;
    }
    recent.insert(nonce.clone(), now + 610000);
    let body = json!({"nonce":nonce,"snapshot":*snapshot.lock().ok()?}).to_string();
    let mut out = vec![0; 12];
    OsRng.fill_bytes(&mut out);
    let enc = cipher
        .encrypt(
            Nonce::from_slice(&out),
            Payload {
                msg: body.as_bytes(),
                aad: b"polymir-v1/pc",
            },
        )
        .ok()?;
    out.extend(enc);
    (out.len() <= LIMIT as usize).then(|| (out, data["snapshot"].clone()))
}
