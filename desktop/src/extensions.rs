use super::*;
use std::{
    fs,
    io::{self, Read},
    os::windows::fs::MetadataExt,
    path::Path,
};
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const LIMIT: u64 = 128 * 1024 * 1024;
const INVALID: &str = "Выберите папку с manifest.json или ZIP с одним расширением.";
const FAILED: &str =
    "WebView2 не смог применить изменение. Проверьте совместимость расширения и версию WebView2.";
fn publish(tx: &Proxy, msg: &str) {
    notify(tx, json!({"extensionStatus":msg}));
}

// Use a dedicated, private copy of each package. Never load a site extension in the UI shell.
struct Package(PathBuf);
impl Drop for Package {
    fn drop(&mut self) {
        if !self.0.as_os_str().is_empty() {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
}
fn valid_part(part: &str) -> bool {
    let stem = part.split('.').next().unwrap_or("").trim().to_uppercase();
    !part.is_empty()
        && !part.ends_with(['.', ' '])
        && !part.contains(['\\', ':', '/', '\0'])
        && !matches!(
            stem.as_str(),
            "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
        )
        && !((stem.starts_with("COM") || stem.starts_with("LPT")) && stem.chars().count() == 4)
}
fn save_file(input: impl Read, dest: &Path, left: &mut u64) -> Result<()> {
    let mut out = fs::File::create_new(dest)?;
    let n = io::copy(&mut input.take(*left + 1), &mut out)?;
    *left = left.checked_sub(n).ok_or("Превышен размер пакета")?;
    Ok(())
}
fn copy_tree(from: &Path, to: &Path, left: &mut u64, count: &mut usize, depth: u8) -> Result<()> {
    if depth > 32 {
        return Err(INVALID.into());
    }
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let name = entry.file_name();
        if name == "_metadata" || name == ".git" {
            continue;
        }
        *count += 1;
        if *count > 10000
            || !valid_part(name.to_str().ok_or(INVALID)?)
            || entry.metadata()?.file_attributes() & 0x400 != 0
        {
            return Err(INVALID.into());
        }
        let dest = to.join(name);
        if entry.file_type()?.is_dir() {
            fs::create_dir(&dest)?;
            copy_tree(&entry.path(), &dest, left, count, depth + 1)?;
        } else if entry.file_type()?.is_file() {
            save_file(fs::File::open(entry.path())?, &dest, left)?;
        } else {
            return Err(INVALID.into());
        }
    }
    Ok(())
}
fn unpack(file: &Path, root: &Path) -> Result<()> {
    if fs::metadata(file)?.len() > LIMIT {
        return Err(INVALID.into());
    }
    let mut zip = zip::ZipArchive::new(fs::File::open(file)?)?;
    if zip.len() > 10000 {
        return Err(INVALID.into());
    }
    let prefix = if zip.index_for_name("manifest.json").is_some() {
        String::new()
    } else {
        let mut matches = zip
            .file_names()
            .filter_map(|s| s.strip_suffix("manifest.json"))
            .filter(|p| p.ends_with('/'));
        let name = matches.next().ok_or(INVALID)?.to_string();
        if matches.next().is_some() {
            return Err(INVALID.into());
        }
        name
    };
    let mut left = LIMIT;
    for i in 0..zip.len() {
        let entry = zip.by_index(i)?;
        if entry.is_symlink() || entry.enclosed_name().is_none() {
            return Err(INVALID.into());
        }
        let Some(relative) = entry.name().strip_prefix(&prefix) else {
            continue;
        };
        if entry.is_dir() || relative.starts_with("_metadata/") || relative.starts_with("__MACOSX/")
        {
            continue;
        }
        if !relative.split('/').all(valid_part) {
            return Err(INVALID.into());
        }
        let dest = root.join(relative);
        fs::create_dir_all(dest.parent().ok_or(INVALID)?)?;
        save_file(entry, &dest, &mut left)?;
    }
    Ok(())
}
fn prepare(root: &Path, src: &Path, archive: bool, test: bool) -> Result<Option<Package>> {
    fs::create_dir_all(root)?;
    let dir = root.join(services::now_id());
    fs::create_dir(&dir)?;
    let package = Package(dir);
    let path = package.0.join("package");
    fs::create_dir(&path)?;
    if archive {
        unpack(src, &path)?;
    } else {
        if !src.join("manifest.json").is_file()
            || root.canonicalize()?.starts_with(src.canonicalize()?)
        {
            return Err(INVALID.into());
        }
        copy_tree(src, &path, &mut { LIMIT }, &mut 0, 0)?;
    }
    let file = path.join("manifest.json");
    if !file.is_file() || file.metadata()?.len() > 1024 * 1024 {
        return Err(INVALID.into());
    }
    let raw = fs::read_to_string(file)?;
    let m: V = serde_json::from_str(raw.trim_start_matches('\u{feff}'))?;
    if m["manifest_version"] != 3 || s(&m["name"]).is_empty() || s(&m["version"]).is_empty() {
        return Err("Нужно расширение Chromium с manifest_version 3.".into());
    }
    let mut access = Vec::new();
    for list in [&m["permissions"], &m["host_permissions"]]
        .into_iter()
        .chain(
            m["content_scripts"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|cs| &cs["matches"]),
        )
    {
        for permission in list.as_array().into_iter().flatten().filter_map(V::as_str) {
            if !access.contains(&permission) {
                access.push(permission);
            }
        }
    }
    if !test {
        let permissions = if access.is_empty() {
            "Нет заявленных разрешений".into()
        } else {
            access.join(", ")
        };
        let detail = format!(
            "{} · {}\n\nЗапрошенный доступ\n{}\n\nРасширения могут читать и изменять данные сайтов в пределах разрешений. Устанавливайте только из доверенных источников.",
            s(&m["name"])
                .chars()
                .filter(|c| !c.is_control())
                .take(90)
                .collect::<String>(),
            s(&m["version"]).chars().take(24).collect::<String>(),
            if permissions.chars().count() > 800 {
                format!(
                    "{}… (список сокращён)",
                    permissions.chars().take(800).collect::<String>()
                )
            } else {
                permissions
            }
        );
        if rfd::MessageDialog::new()
            .set_title("Установить расширение?")
            .set_description(detail)
            .set_buttons(rfd::MessageButtons::OkCancel)
            .show()
            != rfd::MessageDialogResult::Ok
        {
            return Ok(None);
        }
    }
    Ok(Some(package))
}
pub fn pick(tx: Proxy, root: PathBuf, archive: bool, test: bool) {
    std::thread::spawn(move || {
        let dialog = rfd::FileDialog::new().set_title("Выберите расширение Chromium");
        let src = if test {
            Some(root.with_file_name(if archive { "test.zip" } else { "test-folder" }))
        } else if archive {
            dialog.add_filter("ZIP", &["zip"]).pick_file()
        } else {
            dialog.pick_folder()
        };
        let Some(src) = src else {
            return publish(&tx, "");
        };
        match prepare(&root, &src, archive, test) {
            Ok(Some(mut package)) => {
                let _ = tx.send_event(Message::AddExtension(std::mem::take(&mut package.0)));
            }
            Ok(None) => publish(&tx, ""),
            Err(e) => publish(
                &tx,
                if e.to_string().contains("manifest_version") {
                    "Поддерживаются расширения Chromium Manifest V3."
                } else {
                    INVALID
                },
            ),
        }
    });
}
fn id(ext: &ICoreWebView2BrowserExtension) -> windows::core::Result<String> {
    let mut id = PWSTR::null();
    unsafe {
        ext.Id(&mut id)?;
    }
    Ok(take_pwstr(id))
}
fn managed(root: &Path) -> HashMap<String, PathBuf> {
    let mut paths = HashMap::new();
    if let Ok(entries) = fs::read_dir(root) {
        for item in entries.flatten() {
            if item.file_name().to_string_lossy().parse::<u128>().is_ok()
                && item.file_type().is_ok_and(|t| t.is_dir())
                && let Ok(key) = fs::read_to_string(item.path().join("id"))
            {
                paths.insert(key, item.path());
            }
        }
    }
    paths
}
fn clean(root: &Path, id: &str) {
    if let Some(path) = managed(root).get(id) {
        let _ = fs::remove_dir_all(path);
    }
}
fn handle(
    list: ICoreWebView2BrowserExtensionList,
    tx: &Proxy,
    m: &V,
    root: PathBuf,
) -> windows::core::Result<()> {
    unsafe {
        let mut count = 0;
        list.Count(&mut count)?;
        let mut rows = Vec::new();
        let installed = managed(&root);
        for index in 0..count {
            let ext = list.GetValueAtIndex(index)?;
            let key = id(&ext)?;
            // Built-in WebView2 components are not user-installed extensions.
            let Some(folder) = installed.get(&key) else {
                continue;
            };
            let version = fs::read_to_string(folder.join("package/manifest.json"))
                .ok()
                .and_then(|text| {
                    serde_json::from_str::<V>(text.trim_start_matches('\u{feff}')).ok()
                })
                .map(|m| s(&m["version"]).to_string())
                .unwrap_or_default();
            if m["type"] == "extensionChange" {
                if m["extensionId"] != key {
                    continue;
                }
                let back = tx.clone();
                if m["remove"] == true {
                    return ext.Remove(&BrowserExtensionRemoveCompletedHandler::create(Box::new(
                        move |result| {
                            if result.is_ok() {
                                clean(&root, &key);
                                publish(&back, "Расширение удалено")
                            } else {
                                publish(&back, FAILED)
                            }
                            Ok(())
                        },
                    )));
                }
                return ext.Enable(
                    m["enabled"] == true,
                    &BrowserExtensionEnableCompletedHandler::create(Box::new(move |result| {
                        publish(
                            &back,
                            if result.is_ok() {
                                "Изменения применены. Обновите открытые страницы."
                            } else {
                                FAILED
                            },
                        );
                        Ok(())
                    })),
                );
            }
            let mut name = PWSTR::null();
            ext.Name(&mut name)?;
            let name = take_pwstr(name);
            let mut enabled = BOOL(0);
            ext.IsEnabled(&mut enabled)?;
            rows.push(json!({"name":name,"version":version,"id":key,"enabled":enabled.as_bool()}));
        }
        notify(tx, json!({"extensions":rows}));
        Ok(())
    }
}
pub fn command(
    view: &mut Option<WebView>,
    window: &Window,
    ctx: &mut WebContext,
    tx: &Proxy,
    root: PathBuf,
    m: V,
    package: Option<PathBuf>,
) {
    let install = package.map(Package);
    let run = || -> Result<()> {
        if view.is_none() {
            *view = Some(
                WebViewBuilder::new_with_web_context(ctx)
                    .with_browser_extensions_enabled(true)
                    .with_visible(false)
                    .with_focused(false)
                    .build_as_child(window)?,
            );
        }
        let back = tx.clone();
        unsafe {
            let profile = view
                .as_ref()
                .unwrap()
                .webview()
                .cast::<ICoreWebView2_13>()?
                .Profile()?
                .cast::<ICoreWebView2Profile7>()?;
            if let Some(mut package) = install {
                let path = HSTRING::from(package.0.join("package").as_path());
                profile.AddBrowserExtension(
                    &path,
                    &ProfileAddBrowserExtensionCompletedHandler::create(Box::new(
                        move |result, ext| {
                            if result.is_ok()
                                && let Some(ext) = ext
                                && let Ok(key) = id(&ext)
                            {
                                clean(&root, &key);
                                let _ = fs::write(package.0.join("id"), key);
                                package.0.clear();
                                publish(
                                    &back,
                                    "Расширение установлено. Обновите открытые страницы.",
                                );
                            } else {
                                publish(&back, FAILED)
                            }
                            Ok(())
                        },
                    )),
                )?;
            } else {
                profile.GetBrowserExtensions(
                    &ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(
                        move |result, list| {
                            if result.is_err()
                                || list.is_none()
                                || handle(list.unwrap(), &back, &m, root).is_err()
                            {
                                notify(&back, json!({"extensionError":FAILED}));
                            }
                            Ok(())
                        },
                    )),
                )?;
            }
        }
        Ok(())
    };
    if run().is_err() {
        notify(tx, json!({"extensionError":FAILED}));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn package_names() {
        for bad in [
            "..",
            ".",
            "a/b",
            "a\\b",
            "CON",
            "C:",
            "file.",
            "NUL.txt",
            "file:stream",
        ] {
            assert!(!valid_part(bad));
        }
        assert!(valid_part("manifest.json"));
    }
    #[test]
    fn unsupported_package_cleanup() {
        let dir = std::env::temp_dir().join(format!("polymir-package-{}", services::now_id()));
        fs::create_dir(&dir).unwrap();
        let _owned = Package(dir.clone());
        let src = dir.join("source");
        fs::create_dir(&src).unwrap();
        fs::write(src.join("manifest.json"), r#"{"manifest_version":2}"#).unwrap();
        let dest = dir.join("Extensions");
        assert!(prepare(&dest, &src, false, true).is_err());
        assert_eq!(fs::read_dir(&dest).unwrap().count(), 0);
        assert!(src.join("manifest.json").exists());
    }
}
