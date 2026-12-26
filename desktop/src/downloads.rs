use super::*;
use windows::Win32::UI::{Shell::*, WindowsAndMessaging::SW_SHOWNORMAL};
use windows::core::Result;
pub type Downloads = HashMap<String, ICoreWebView2DownloadOperation>;
pub fn folder() -> Result<PathBuf> {
    unsafe {
        Ok(take_pwstr(SHGetKnownFolderPath(
            &FOLDERID_Downloads,
            KF_FLAG_DEFAULT,
            None,
        )?)
        .into())
    }
}
fn report(op: &ICoreWebView2DownloadOperation, key: &str, tx: &Proxy, id: u64) -> Result<()> {
    unsafe {
        let (mut got, mut total) = (0, 0);
        let mut path = PWSTR::null();
        let mut state = Default::default();
        let mut reason = Default::default();
        op.State(&mut state)?;
        op.BytesReceived(&mut got)?;
        op.TotalBytesToReceive(&mut total)?;
        op.ResultFilePath(&mut path)?;
        let path = PathBuf::from(take_pwstr(path));
        let status = if state == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED {
            "completed"
        } else if state == COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS {
            "progressing"
        } else {
            op.InterruptReason(&mut reason)?;
            match reason {
                COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_PAUSED => "paused",
                COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_CANCELED => "cancelled",
                _ => "interrupted",
            }
        };
        notify(
            tx,
            json!({"transfer":{"key":key,"tab":id,"name":path.file_name().unwrap_or_default().to_string_lossy(),"path":path,"size":total.max(0),"bytes":got,"state":status}}),
        );
    }
    Ok(())
}
pub fn attach(
    core: &ICoreWebView2,
    secret: bool,
    id: u64,
    dl: Shared<Downloads>,
    tx: Proxy,
) -> Result<()> {
    unsafe {
        core.cast::<ICoreWebView2_4>()?.add_DownloadStarting(
            &DownloadStartingEventHandler::create(Box::new(move |_, args| {
                let Some(a) = args else { return Ok(()) };
                if secret {
                    a.SetCancel(true)?;
                    notify(
                        &tx,
                        json!({"notice":"В приватных вкладках загрузки отключены"}),
                    );
                    return Ok(());
                }
                if std::env::args().any(|a| a == "--smoke") {
                    let path = std::env::temp_dir()
                        .join(format!("polymir-test-{}", std::process::id()))
                        .join(format!("{}.txt", services::now_id()));
                    a.SetResultFilePath(&HSTRING::from(path.as_os_str()))?;
                }
                let op = a.DownloadOperation()?;
                a.SetHandled(true)?;
                let key = services::now_id();
                dl.borrow_mut().insert(key.clone(), op.clone());
                let k = key.clone();
                let p = tx.clone();
                op.add_BytesReceivedChanged(
                    &BytesReceivedChangedEventHandler::create(Box::new(move |op, _| {
                        if let Some(op) = op {
                            report(&op, &k, &p, id)?
                        }
                        Ok(())
                    })),
                    &mut 0,
                )?;
                let k = key.clone();
                let p = tx.clone();
                op.add_StateChanged(
                    &StateChangedEventHandler::create(Box::new(move |op, _| {
                        if let Some(op) = op {
                            report(&op, &k, &p, id)?
                        }
                        Ok(())
                    })),
                    &mut 0,
                )?;
                report(&op, &key, &tx, id)
            })),
            &mut 0,
        )
    }
}
pub fn command(dl: &Shared<Downloads>, m: &V, tx: &Proxy, db: &rusqlite::Connection) {
    let key = s(&m["key"]);
    let kind = s(&m["type"]);
    unsafe {
        if kind == "transfer" {
            if let Some(op) = dl.borrow().get(key).cloned() {
                let r = match s(&m["op"]) {
                    "pause" => op.Pause(),
                    "resume" => op.Resume(),
                    "cancel" => op.Cancel(),
                    _ => return,
                };
                if r.is_err() {
                    notify(tx, json!({"notice":"Не удалось изменить загрузку"}))
                }
            }
            return;
        }
        let path = if kind == "downloadsDir" {
            folder().ok()
        } else {
            db.query_row("SELECT path FROM downloads WHERE id=?", [key], |row| {
                row.get::<_, String>(0)
            })
            .ok()
            .map(PathBuf::from)
        };
        let Some(path) = path
            .filter(|p| p.is_absolute() && p.exists() && !p.to_string_lossy().starts_with("\\\\"))
        else {
            notify(tx, json!({"notice":"Файл перемещён или удалён"}));
            return;
        };
        if kind == "reveal" {
            let _ = std::process::Command::new("explorer.exe")
                .arg("/select,")
                .arg(path)
                .spawn();
            return;
        }
        if kind == "openFile"
            && !matches!(
                path.extension()
                    .and_then(|v| v.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase()
                    .as_str(),
                "pdf"
                    | "png"
                    | "jpg"
                    | "jpeg"
                    | "gif"
                    | "webp"
                    | "txt"
                    | "mp4"
                    | "mp3"
                    | "wav"
                    | "zip"
            )
            && rfd::MessageDialog::new()
                .set_title("Открыть файл?")
                .set_description(format!(
                    "Открывайте файлы только из доверенных источников.\n{}",
                    path.display()
                ))
                .set_buttons(rfd::MessageButtons::OkCancel)
                .show()
                != rfd::MessageDialogResult::Ok
        {
            return;
        }
        if (ShellExecuteW(
            None,
            w!("open"),
            &HSTRING::from(path.as_os_str()),
            None,
            None,
            SW_SHOWNORMAL,
        )
        .0 as isize)
            <= 32
        {
            notify(tx, json!({"notice":"Не удалось открыть файл"}))
        }
    }
}
