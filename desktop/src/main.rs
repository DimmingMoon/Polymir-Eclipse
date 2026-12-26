#![windows_subsystem = "windows"]
use serde_json::{Value as V, json};
use std::{
    borrow::Cow,
    cell::RefCell,
    collections::{HashMap, HashSet},
    path::PathBuf,
    rc::Rc,
};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy},
    window::{Fullscreen, Window, WindowBuilder},
};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::core::{BOOL, HSTRING, Interface, PWSTR, w};
use wry::{
    NewWindowResponse, Rect, WebContext, WebView, WebViewBuilder, WebViewBuilderExtWindows,
    WebViewExtWindows,
};
mod downloads;
mod extensions;
mod migration;
mod page;
mod services;
mod smoke;
mod sync;
type Proxy = EventLoopProxy<Message>;
type Shared<T> = Rc<RefCell<T>>;
enum Message {
    Command(V),
    AddExtension(PathBuf),
    Update(V),
    Filter(HashSet<String>),
}
fn notify(p: &Proxy, v: V) {
    let _ = p.send_event(Message::Update(v));
}
fn s(v: &V) -> &str {
    v.as_str().unwrap_or("")
}
fn safe(u: &str) -> bool {
    url::Url::parse(u).is_ok_and(|x| {
        matches!(x.scheme(), "http" | "https") && x.username().is_empty() && x.password().is_none()
    })
}
fn asset(path: &str) -> Option<&'static str> {
    Some(match path {
        "desktop.js" => include_str!("../desktop.js"),
        "desktop.css" => include_str!("../desktop.css"),
        _ => include!(concat!(env!("OUT_DIR"), "/assets.rs")),
    })
}
fn rect(r: &V) -> Rect {
    Rect {
        position: wry::dpi::LogicalPosition::new(
            r["x"].as_f64().unwrap_or(0.),
            r["y"].as_f64().unwrap_or(0.),
        )
        .into(),
        size: wry::dpi::LogicalSize::new(
            r["width"].as_f64().unwrap_or(1.),
            r["height"].as_f64().unwrap_or(1.),
        )
        .into(),
    }
}
fn main() {
    let test = std::env::args().any(|a| a == "--smoke");
    let dir = if test {
        std::env::temp_dir().join(format!("polymir-test-{}", std::process::id()))
    } else {
        PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap()).join("Polymir Rust")
    };
    std::fs::create_dir_all(&dir).unwrap();
    if !test && std::env::args().any(|a| a == "--migrate-profile") {
        std::process::exit(if migration::run(&dir).is_ok() {0} else {1});
    }
    let loop_ = EventLoopBuilder::<Message>::with_user_event().build();
    let tx = loop_.create_proxy();
    let window = WindowBuilder::new()
        .with_title("Polymir Eclipse")
        .with_decorations(false)
        .with_inner_size(LogicalSize::new(1320., 840.))
        .with_min_inner_size(LogicalSize::new(800., 540.))
        .build(&loop_)
        .unwrap();
    let mut services = services::Services::new(dir.clone(), tx.clone());
    let mut shell_ctx = WebContext::new(Some(dir.join("Interface")));
    let mut site_ctx = WebContext::new(Some(dir.join("Sites")));
    let ipc = tx.clone();
    if test {smoke::extension(&dir);}
    let test_host = if test { smoke::server() } else { String::new() };
    let init = format!(
        "window.desktop={{send:m=>ipc.postMessage(JSON.stringify(m)),listen:fn=>window.update=fn}};window.ignis={};window.inspectUI={};window.smoke={test};window.testHost={test_host:?};window.initialData={};",
        json!(include_str!("../ignis.svg")),
        std::env::args().any(|a| a == "--inspect-ui"),
        services.initial()
    );
    let shell = WebViewBuilder::new_with_web_context(&mut shell_ctx)
        .with_custom_protocol("polymir".into(), |_, req| {
            let path = req.uri().path().trim_start_matches('/');
            let (mime, body) = if path.is_empty() {
                (
                    "text/html",
                    Cow::Owned(
                        include_str!("../../app/ui/index.html")
                            .replace(
                                "</head>",
                                r#"<link rel="stylesheet" href="desktop.css"></head>"#,
                            )
                            .replace(
                                r#"<script src="ui.js">"#,
                                r#"<script src="desktop.js"></script><script src="ui.js">"#,
                            )
                            .into_bytes(),
                    ),
                )
            } else if let Some(image) = match path {
                "zen-dark.png" => Some(include_bytes!("../../app/ui/zen-dark.png").as_slice()),
                "zen-light.png" => Some(include_bytes!("../../app/ui/zen-light.png").as_slice()),
                "zen-sakura.png" => Some(include_bytes!("../../app/ui/zen-sakura.png").as_slice()),
                _ => None,
            } {
                ("image/png", Cow::Borrowed(image))
            } else if let Some(data) = asset(path) {
                (
                    if path.ends_with(".css") {
                        "text/css"
                    } else {
                        "text/javascript"
                    },
                    Cow::Borrowed(data.as_bytes()),
                )
            } else {
                return wry::http::Response::builder()
                    .status(404)
                    .body(Cow::Owned(vec![]))
                    .unwrap();
            };
            wry::http::Response::builder()
                .header("Content-Type", format!("{mime}; charset=utf-8"))
                .header("Cache-Control", "no-store")
                .body(body)
                .unwrap()
        })
        .with_https_scheme(true)
        .with_url("polymir://localhost/")
        .with_navigation_handler(|u| {
            matches!(
                u.as_str(),
                "https://polymir.localhost/" | "polymir://localhost/"
            )
        })
        .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
        .with_default_context_menus(false)
        .with_browser_accelerator_keys(false)
        .with_initialization_script(init)
        .with_ipc_handler(move |req| {
            if req.uri().host() == Some("polymir.localhost")
                && let Ok(v) = serde_json::from_str(req.body())
            {
                let _ = ipc.send_event(Message::Command(v));
            }
        })
        .build(&window)
        .unwrap();
    page::keys(&shell, tx.clone()).unwrap();
    let mut extension_view=None;
    let extension_dir=dir.join("Extensions");
    let mut pages: HashMap<u64, page::Page> = HashMap::new();
    let dl = Shared::<downloads::Downloads>::default();
    let filter = Rc::new(RefCell::new(services.filter()));
    let prefs = Rc::new(RefCell::new(json!({})));
    let resources = page::Resources {
        tx: tx.clone(),
        dl: dl.clone(),
        filter: filter.clone(),
        prefs: prefs.clone(),
    };
    let mut sync = sync::Sync::default();
    let start = std::time::Instant::now();
    loop_.run(move |event, _, flow| {
        *flow = if test {
            ControlFlow::WaitUntil(start + std::time::Duration::from_secs(30))
        } else {
            ControlFlow::Wait
        };
        if test && start.elapsed().as_secs() >= 30 {
            std::process::exit(2)
        }
        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => *flow = ControlFlow::Exit,
            Event::UserEvent(Message::Filter(next)) => *filter.borrow_mut() = next,
            Event::UserEvent(Message::Update(v)) => {
                if let Some(t) = v.get("transfer") {
                    let key = s(&t["key"]);
                    if t["state"] == "completed" {
                        let _ = services.db.execute(
                            "INSERT OR REPLACE INTO downloads VALUES(?1,?2)",
                            [key, s(&t["path"])],
                        );
                    }
                    if matches!(s(&t["state"]), "completed" | "cancelled" | "interrupted") {
                        dl.borrow_mut().remove(key);
                    }
                }
                let _ = shell.evaluate_script(&format!("window.update({v})"));
            }
            Event::UserEvent(Message::AddExtension(path)) => extensions::command(&mut extension_view,&window,&mut site_ctx,&tx,extension_dir.clone(),V::Null,Some(path)),
            Event::UserEvent(Message::Command(m)) => {
                let id = m["id"].as_u64().unwrap_or(0);
                let url = s(&m["url"]);
                let kind = s(&m["type"]);
                match kind {
                    "extensionPick" => extensions::pick(tx.clone(),extension_dir.clone(),m["archive"]==true,test),
                    "extensionList"|"extensionChange" => extensions::command(&mut extension_view,&window,&mut site_ctx,&tx,extension_dir.clone(),m,None),
                    "capture" if test => smoke::capture(
                        &shell,
                        dir.join(match m["name"].as_str() {
                            Some("dark") => "dark.png",
                            Some("light") => "light.png",
                            Some("sakura") => "sakura.png",
                            Some("menu") => "menu.png",
                            Some("tabs") => "tabs.png",
                            Some("extensions") => "extensions.png",
                            Some("look") => "look.png",
                            Some("library") => "library.png",
                            _ => "downloads.png",
                        }),
                    ),
                    "smoke" if test => {
                        std::fs::write(dir.join("result.json"), m.to_string()).unwrap();
                        std::process::exit(if m["ok"] == true { 0 } else { 1 })
                    }
                    "prefs" => {
                        *prefs.borrow_mut() = m["prefs"].clone();
                        for p in pages.values() {
                            p.apply_preferences(&prefs.borrow())
                        }
                        notify(
                            &tx,
                            json!({"rules":filter.borrow().len(),"canPrivate":true}),
                        );
                    }
                    "go" if safe(url) => {
                        if let Some(p) = pages.get(&id) {
                            let _ = p.view.load_url(url);
                        } else {
                            match page::create(
                                &window,
                                &mut site_ctx,
                                id,
                                m["secret"] == true,
                                url,
                                resources.clone(),
                            ) {
                                Ok(p) => {
                                    pages.insert(id, p);
                                }
                                Err(e) => notify(
                                    &tx,
                                    json!({"id":id,"error":e.to_string(),"loading":false}),
                                ),
                            }
                        }
                    }
                    "layout" => {
                        for (&key, p) in &pages {
                            let r = if key == id {
                                &m["rect"]
                            } else if m["other"] == key {
                                &m["otherRect"]
                            } else {
                                &V::Null
                            };
                            p.layout(r, &m["cut"], window.scale_factor());
                        }
                    }
                    "drop" => {
                        pages.remove(&id);
                        notify(&tx, json!({"endSharing":id}));
                    }
                    "checkPasswordSetting" if test => {
                        let mut enabled = BOOL(0);
                        let ok = pages.get(&id).is_some_and(|page| unsafe {
                            page.view.webview().Settings()
                                .and_then(|s| s.cast::<ICoreWebView2Settings4>())
                                .and_then(|s| s.IsPasswordAutosaveEnabled(&mut enabled)).is_ok()
                        });
                        notify(&tx, json!({"passwordCheck":if ok {enabled.as_bool().into()} else {V::Null}}));
                    }
                    "focus" => {
                        let _ = shell.focus();
                    }
                    "min" => window.set_minimized(true),
                    "max" => window.set_maximized(!window.is_maximized()),
                    "drag" => {
                        let _ = window.drag_window();
                    }
                    "zen" | "exitFullscreen" => {
                        let full = kind == "zen" && window.fullscreen().is_none();
                        window.set_fullscreen(full.then_some(Fullscreen::Borderless(None)));
                        notify(&tx, json!({"fullscreen":full}));
                        if !full && let Some(p) = pages.get(&id) {
                            let _ = p
                                .view
                                .evaluate_script("document.exitFullscreen().catch(()=>{})");
                        }
                    }
                    "quit" => *flow = ControlFlow::Exit,
                    "transfer" | "reveal" | "openFile" | "downloadsDir" => {
                        downloads::command(&dl, &m, &tx, &services.db)
                    }
                    k if k.starts_with("sync") => sync.command(&m, &services),
                    "file" | "quickAsset" | "filterUpdate" | "manifest" | "getRelease"
                    | "vaultRead" | "vaultWrite" | "saveData" | "suggest" => services.command(m),
                    _ => {
                        if let Some(p) = pages.get_mut(&id)
                            && p.command(&m, &tx, id).is_err()
                        {
                            notify(&tx, json!({"notice":"Действие недоступно"}))
                        }
                    }
                }
            }
            _ => {}
        }
    });
}
