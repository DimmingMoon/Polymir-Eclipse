use super::*;
use base64::{Engine, engine::general_purpose::STANDARD};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Read,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use windows::Win32::{
    Foundation::{HLOCAL, LocalFree},
    Security::Cryptography::*,
};
pub fn now_id() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos()
        .to_string()
}
pub const SCHEMA:&str="PRAGMA journal_mode=WAL;CREATE TABLE IF NOT EXISTS profile(key TEXT PRIMARY KEY,data TEXT NOT NULL);CREATE TABLE IF NOT EXISTS downloads(id TEXT PRIMARY KEY,path TEXT NOT NULL);";
pub struct Services {
    pub dir: PathBuf,
    pub db: rusqlite::Connection,
    pub tx: Proxy,
}
fn parse(text: &str) -> HashSet<String> {
    text.lines()
        .filter(|l| {
            l.contains('.')
                && l.bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'-')
        })
        .map(String::from)
        .collect()
}
pub fn protect(bytes: &[u8], encrypt: bool) -> std::io::Result<Vec<u8>> {
    let input = CRYPT_INTEGER_BLOB {
        cbData: bytes.len() as u32,
        pbData: bytes.as_ptr() as _,
    };
    let mut out = CRYPT_INTEGER_BLOB::default();
    unsafe {
        if encrypt {
            CryptProtectData(
                &input,
                None,
                None,
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        } else {
            CryptUnprotectData(
                &input,
                None,
                None,
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        }
        .map_err(std::io::Error::other)?;
        let data = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        LocalFree(Some(HLOCAL(out.pbData.cast())));
        Ok(data)
    }
}
pub fn atomic(file: PathBuf, data: &[u8]) -> std::io::Result<()> {
    let temp = file.with_extension(now_id());
    fs::write(&temp, data)?;
    fs::rename(temp, file)
}
impl Services {
    pub fn new(dir: PathBuf, tx: Proxy) -> Self {
        let db = rusqlite::Connection::open(dir.join("polymir.sqlite")).unwrap();
        db.execute_batch(SCHEMA).unwrap();
        Self { dir, db, tx }
    }
    pub fn initial(&self) -> V {
        let mut v = json!({});
        let mut q = self.db.prepare("SELECT key,data FROM profile").unwrap();
        for (key, data) in q
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .unwrap()
            .flatten()
        {
            v[key] = json!(data)
        }
        v
    }
    pub fn filter(&self) -> HashSet<String> {
        if let Ok(data) = fs::read_to_string(self.dir.join("filter.txt")) {
            let list = parse(&data);
            if list.len() > 30000 && list.contains("googlesyndication.com") {
                return list;
            }
        }
        parse(include_str!("../../app/ui/ads.txt"))
    }
    pub fn command(&mut self, m: V) {
        let tx = self.tx.clone();
        let dir = self.dir.clone();
        if m["type"] == "saveData" {
            let key = s(&m["key"]);
            if matches!(key, "visits" | "polymir" | "files" | "siteIcons" | "polymir.openTabs.v1") {
                let result = if m["data"].is_null() {
                    self.db.execute("DELETE FROM profile WHERE key=?", [key])
                } else {
                    self.db.execute(
                        "INSERT OR REPLACE INTO profile VALUES(?,?)",
                        [key, s(&m["data"])],
                    )
                };
                if result.is_err() {
                    notify(&tx, json!({"notice":"Не удалось сохранить профиль"}))
                }
            }
            return;
        }
        let vault = dir.join("vault.bin");
        if m["type"] == "vaultRead" || m["type"] == "vaultWrite" {
            let result = if m["type"] == "vaultRead" {
                if vault.exists() {
                    fs::read(vault)
                        .and_then(|b| protect(&b, false))
                        .map(|b| json!({"vaultBlob":String::from_utf8_lossy(&b)}))
                } else {
                    Ok(json!({"vaultBlob":""}))
                }
            } else {
                protect(s(&m["blob"]).as_bytes(), true)
                    .and_then(|b| atomic(vault, &b))
                    .map(|_| json!({"vaultSaved":true}))
            };
            notify(
                &tx,
                result.unwrap_or(json!({"notice":"Ошибка доступа к сейфу Windows"})),
            );
            return;
        }
        std::thread::spawn(move || match worker(&m, &tx, dir) {
            Ok(Some(v)) => notify(&tx, v),
            Ok(None) => (),
            Err(_) => notify(
                &tx,
                match s(&m["type"]) {
                    "suggest" => json!({"suggest":m["request"],"items":[]}),
                    "quickAsset" => json!({"quickAsset":m["request"]}),
                    "manifest" | "getRelease" => {
                        json!({"releaseStatus":"Не удалось получить или проверить обновление."})
                    }
                    "filterUpdate" => {
                        json!({"notice":"Фильтр не обновлён. Используется предыдущий список."})
                    }
                    _ => json!({"notice":"Не удалось прочитать файл. Допустимый размер до 10 МБ."}),
                },
            ),
        });
    }
}
fn worker(
    m: &V,
    tx: &Proxy,
    dir: PathBuf,
) -> std::result::Result<Option<V>, Box<dyn std::error::Error>> {
    let kind = s(&m["type"]);
    if kind == "file" {
        let wall = m["kind"] == "wall";
        let dialog = rfd::FileDialog::new();
        let dialog = if wall {
            dialog.add_filter("Обои", &["jpg", "jpeg", "png", "webp"])
        } else {
            dialog.add_filter("Закладки", &["html", "htm"])
        };
        let Some(path) = dialog.pick_file() else {
            return Ok(None);
        };
        if fs::metadata(&path)?.len() > 10000000 {
            return Err("size".into());
        }
        let data = if wall {
            STANDARD.encode(fs::read(path)?)
        } else {
            fs::read_to_string(path)?
        };
        return Ok(Some(json!({"picked":m["kind"],"data":data})));
    }
    let mut suggest_url;
    let (url, cap) = match kind {
        "suggest" => {
            let query = s(&m["query"]);
            if m["privateTab"] != false || query.len() > 320 || query.is_empty() {
                return Ok(None);
            }
            suggest_url = url::Url::parse("https://suggestqueries.google.com/complete/search?client=firefox&hl=ru&oe=utf-8")?;
            suggest_url.query_pairs_mut().append_pair("q", query);
            (suggest_url.as_str(), 65536)
        }
        "quickAsset" => (s(&m["resource"]), 524288),
        "manifest" => (s(&m["url"]), 65536),
        "getRelease" => (
            s(&m["file"]["url"]),
            m["file"]["size"].as_u64().unwrap_or(0),
        ),
        _ => (
            "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/light-onlydomains.txt",
            8000000,
        ),
    };
    if !safe(url)
        || cap == 0
        || cap > 450000000
        || if kind == "quickAsset" {
            url::Url::parse(url)?.origin().ascii_serialization() != s(&m["origin"])
        } else {
            !url.starts_with("https://")
        }
    {
        return Err("url".into());
    }
    let response = ureq::get(url)
        .config()
        .tls_config(
            ureq::tls::TlsConfig::builder()
                .provider(ureq::tls::TlsProvider::NativeTls)
                .build(),
        )
        .max_redirects(0)
        .timeout_global(Some(Duration::from_secs(if kind == "getRelease" {
            180
        } else if kind == "suggest" {
            3
        } else {
            12
        })))
        .build()
        .call()?;
    if response.status().is_redirection() && kind == "quickAsset" {
        let redirect = url::Url::parse(url)?.join(response.headers()["location"].to_str()?)?;
        return Ok(Some(
            json!({"quickAsset":m["request"],"redirect":redirect.as_str()}),
        ));
    }
    if !response.status().is_success() {
        return Err("status".into());
    }
    if kind == "suggest" {
        let data: V = serde_json::from_slice(&response.into_body().with_config().limit(cap).read_to_vec()?)?;
        return Ok(Some(json!({"suggest":m["request"],"items":data[1]})));
    }
    let mime = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .split(';')
        .next()
        .unwrap_or("")
        .to_owned();
    let mut bytes = vec![];
    response
        .into_body()
        .into_reader()
        .take(cap + 1)
        .read_to_end(&mut bytes)?;
    if kind == "quickAsset" {
        bytes.truncate(if mime == "text/html" { 98304 } else { 524288 });
        return Ok(Some(
            json!({"quickAsset":m["request"],"bytes":STANDARD.encode(bytes),"mime":mime}),
        ));
    }
    if bytes.len() as u64 > cap {
        return Err("size".into());
    }
    Ok(Some(match kind {
        "manifest" => json!({"channel":url,"manifest":String::from_utf8(bytes)?}),
        "getRelease" => {
            if bytes.len() as u64 != cap
                || format!("{:x}", Sha256::digest(&bytes)) != s(&m["file"]["sha256"])
            {
                return Err("hash".into());
            }
            let path = rfd::FileDialog::new()
                .set_file_name(s(&m["file"]["file"]))
                .save_file();
            if let Some(path) = path {
                fs::write(path, bytes)?;
                json!({"releaseStatus":"Пакет проверен и сохранён."})
            } else {
                json!({"releaseStatus":"Загрузка отменена"})
            }
        }
        _ => {
            let list = parse(std::str::from_utf8(&bytes)?);
            let n = list.len();
            if n < 30000 || !list.contains("googlesyndication.com") {
                return Err("invalid".into());
            }
            atomic(dir.join("filter.txt"), &bytes)?;
            let _ = tx.send_event(Message::Filter(list));
            json!({"rules":n,"filterAt":SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis()})
        }
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn vault_roundtrip() {
        let sample = b"test-only vault payload";
        let encrypted = protect(sample, true).unwrap();
        assert_ne!(encrypted, sample);
        assert_eq!(protect(&encrypted, false).unwrap(), sample);
    }
    #[test]
    fn bundled_filter() {
        let set = parse(include_str!("../../app/ui/ads.txt"));
        assert!(set.len() > 30000 && set.contains("googlesyndication.com"));
    }
}
