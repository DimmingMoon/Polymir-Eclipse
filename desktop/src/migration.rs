//! Import only the old Polymir UI's own file-origin records, never site storage.
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value as V, json};
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const SESSION: &str = "polymir.openTabs.v1";
const KEYS: [&str; 5] = ["polymir", "visits", "files", SESSION, "siteIcons"];

fn decode(raw: &[u8]) -> Result<V> {
    let text: String = match raw.split_first() {
        Some((1, bytes)) => bytes.iter().map(|b| char::from(*b)).collect(),
        Some((0, bytes)) if bytes.len() % 2 == 0 => String::from_utf16(
            &bytes
                .chunks_exact(2)
                .map(|pair| u16::from_le_bytes([pair[0], pair[1]]))
                .collect::<Vec<_>>(),
        )?,
        _ => return Err("Invalid legacy value".into()),
    };
    Ok(serde_json::from_str(&text)?)
}
fn source() -> Result<PathBuf> {
    Ok(PathBuf::from(std::env::var_os("APPDATA").ok_or("APPDATA")?)
        .join("Polymir")
        .join("Local Storage")
        .join("leveldb"))
}
fn read_legacy(src: &Path, copy: &Path) -> Result<V> {
    fs::create_dir(copy)?;
    for item in fs::read_dir(src)? {
        let item = item?;
        if item.file_type()?.is_file() && item.file_name() != "LOCK" {
            fs::copy(item.path(), copy.join(item.file_name()))?;
        }
    }
    let opts = rusty_leveldb::Options {
        create_if_missing: false,
        paranoid_checks: true,
        ..Default::default()
    };
    let mut db = rusty_leveldb::DB::open(copy, opts)?;
    let snapshot = db.get_snapshot();
    let mut old = json!({});
    for key in KEYS {
        if let Some(raw) = db.get_at(&snapshot, format!("_file://\0\x01{key}").as_bytes())? {
            old[key] = decode(&raw)?;
        }
    }
    if !old["polymir"].is_object() {
        return Err("No legacy profile".into());
    }
    Ok(old)
}

fn items(v: &V) -> impl Iterator<Item = &V> {
    v.as_array().into_iter().flatten()
}
fn extend(dst: &mut V, old: &V, key: impl Fn(&V) -> String) -> Result<()> {
    if dst.is_null() {
        *dst = json!([])
    }
    let list = dst.as_array_mut().ok_or("Unexpected record type")?;
    let mut keys: HashSet<_> = list.iter().map(&key).collect();
    for row in items(old) {
        if keys.insert(key(row)) {
            list.push(row.clone());
        }
    }
    Ok(())
}
fn merge(tx: &Connection, old: &V) -> Result<()> {
    let mut data = json!({});
    for k in KEYS {
        let text: Option<String> = tx
            .query_row("SELECT data FROM profile WHERE key=?", [k], |r| r.get(0))
            .optional()?;
        if let Some(text) = text {
            data[k] = serde_json::from_str(&text)?;
        }
    }
    let previous = &old["polymir"];
    let profile = &mut data["polymir"];
    if profile.is_null() {
        *profile = json!({});
    }
    if !profile.is_object() {
        return Err("Unexpected settings".into());
    }
    for (k, v) in previous.as_object().ok_or("Invalid settings")? {
        if !matches!(
            k.as_str(),
            "marks" | "removed" | "caps" | "except" | "quickLinks" | "channel" | "autoCheck"
        ) && profile.get(k).is_none()
        {
            profile[k] = v.clone();
        }
    }
    extend(&mut profile["removed"], &previous["removed"], V::to_string)?;
    let removed = profile["removed"].clone();
    let marks: Vec<_> = items(&previous["marks"])
        .filter(|m| !items(&removed).any(|id| id == &m["id"]))
        .collect();
    extend(&mut profile["marks"], &json!(marks), |m| {
        m["url"].to_string()
    })?;
    extend(&mut profile["caps"], &previous["caps"], V::to_string)?;
    extend(&mut profile["except"], &previous["except"], V::to_string)?;
    if previous["quickLinks"].is_array() {
        extend(&mut profile["quickLinks"], &previous["quickLinks"], |m| {
            m["url"].to_string()
        })?;
    }
    extend(&mut data["visits"], &old["visits"], |row| {
        row["url"].to_string()
    })?;
    data["visits"]
        .as_array_mut()
        .unwrap()
        .sort_by_key(|row| std::cmp::Reverse(row["when"].as_u64().unwrap_or(0)));
    extend(&mut data["siteIcons"], &old["siteIcons"], |row| {
        row[0].to_string()
    })?;
    let mut files = old["files"].clone();
    if let Some(list) = files.as_array_mut() {
        for file in list {
            if let Some(path) = file
                .as_object_mut()
                .and_then(|f| f.remove("path"))
                .and_then(|v| v.as_str().map(String::from))
            {
                if let Some(id) = file["key"].as_str().filter(|id| !id.is_empty()) {
                    if Path::new(&path).is_absolute() && !path.starts_with("\\\\") {
                        tx.execute(
                            "INSERT OR IGNORE INTO downloads(id,path) VALUES(?,?)",
                            params![id, path],
                        )?;
                    }
                }
            }
        }
    }
    extend(&mut data["files"], &files, |row| row["key"].to_string())?;
    if old[SESSION]["pages"].is_array() {
        if data[SESSION].is_null() {
            data[SESSION] = old[SESSION].clone();
        } else {
            if !data[SESSION].is_object() {
                return Err("Invalid tab state".into());
            }
            extend(&mut data[SESSION]["pages"], &old[SESSION]["pages"], |t| {
                format!("{}:{}", t["space"], t["url"])
            })?;
        }
    }
    for k in KEYS {
        if !data[k].is_null() {
            tx.execute(
                "INSERT OR REPLACE INTO profile(key,data) VALUES(?,?)",
                params![k, data[k].to_string()],
            )?;
        }
    }
    Ok(())
}
pub fn run(dir: &Path) -> Result<()> {
    let src = source()?;
    if !src.join("CURRENT").exists() {
        return Ok(());
    }
    let mut db = Connection::open(dir.join("polymir.sqlite"))?;
    db.execute_batch(crate::services::SCHEMA)?;
    db.execute_batch("CREATE TABLE IF NOT EXISTS migrations(id TEXT PRIMARY KEY)")?;
    if db
        .prepare("SELECT 1 FROM migrations WHERE id='electron-v1'")?
        .exists([])?
    {
        return Ok(());
    }
    let backup = dir.join("Backups").join(crate::services::now_id());
    fs::create_dir_all(&backup)?;
    db.execute(
        "VACUUM INTO ?",
        [backup.join("before.sqlite").to_str().ok_or("Backup path")?],
    )?;
    let old = read_legacy(&src, &backup.join("legacy-ui"))?;
    let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    if tx.execute(
        "INSERT OR IGNORE INTO migrations(id) VALUES('electron-v1')",
        [],
    )? == 1
    {
        merge(&tx, &old)?;
    }
    tx.commit()?;
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn merged_profile_preserves_selection_and_deduplicates() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(crate::services::SCHEMA).unwrap();
        let data = json!({"polymir":{"theme":"Zen Dark","marks":[{"url":"https://a.com"}]},
            "polymir.openTabs.v1":{"active":0,"pages":[{"url":"https://a.com","space":0}]}});
        merge(&db, &data).unwrap();
        let old = json!({"polymir":{"theme":"old","marks":[{"url":"https://b.com"}]},
            "polymir.openTabs.v1":{"active":0,"pages":[{"url":"https://a.com","space":1}]}});
        for _ in 0..2 {
            merge(&db, &old).unwrap();
        }
        let get = |key: &str| -> V {
            serde_json::from_str(
                &db.query_row("SELECT data FROM profile WHERE key=?", [key], |r| {
                    r.get::<_, String>(0)
                })
                .unwrap(),
            )
            .unwrap()
        };
        assert_eq!(get("polymir")["theme"], "Zen Dark");
        assert_eq!(items(&get("polymir")["marks"]).count(), 2);
        assert_eq!(items(&get(SESSION)["pages"]).count(), 2);
    }
}
