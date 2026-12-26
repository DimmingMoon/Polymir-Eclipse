use super::*;
use base64::{Engine, engine::general_purpose::STANDARD};
use windows::Win32::{
    Foundation::HWND, Graphics::Gdi::*, UI::Input::KeyboardAndMouse::GetKeyState,
};
use windows::core::Result;
pub struct Page {
    pub view: WebView,
    last_layout: RefCell<Option<(V, V, f64)>>,
    secret: bool,
    cinema: Rc<std::cell::Cell<bool>>,
}
pub fn keys(view: &WebView, tx: Proxy) -> Result<()> {
    unsafe {
        view.controller().add_AcceleratorKeyPressed(
            &AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
                let Some(a) = args else { return Ok(()) };
                let mut code = 0;
                let mut kind = Default::default();
                a.VirtualKey(&mut code)?;
                a.KeyEventKind(&mut kind)?;
                if kind != COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN
                    && kind != COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN
                {
                    return Ok(());
                }
                let shift = GetKeyState(16) < 0;
                let key = if GetKeyState(17) < 0 {
                    match code {
                        84 if shift => "reopen",
                        84 => "new",
                        70 => "find",
                        72 => "history",
                        74 => "downloads",
                        78 if shift => "private",
                        188 => "settings",
                        87 => "close",
                        76 | 75 => "address",
                        82 => "reload",
                        68 => "bookmark",
                        9 if shift => "prev",
                        9 => "next",
                        _ => "",
                    }
                } else if GetKeyState(18) < 0 {
                    match code {
                        37 => "back",
                        39 => "forward",
                        _ => "",
                    }
                } else {
                    match code {
                        116 => "reload",
                        122 => "zen",
                        27 => "escape",
                        _ => "",
                    }
                };
                if !key.is_empty() {
                    a.SetHandled(true)?;
                    notify(&tx, json!({"action":key}));
                }
                Ok(())
            })),
            &mut 0,
        )
    }
}
fn find_status(f: Option<ICoreWebView2Find>, tx: &Proxy, id: u64) -> Result<()> {
    if let Some(f) = f {
        unsafe {
            let (mut n, mut i) = (0, 0);
            f.MatchCount(&mut n)?;
            f.ActiveMatchIndex(&mut i)?;
            notify(tx, json!({"id":id,"found":n,"index":i+1}));
        }
    }
    Ok(())
}
fn blocked(host: &str, filter: &HashSet<String>) -> bool {
    let mut h = host;
    while let Some((_, tail)) = h.split_once('.') {
        if filter.contains(h) {
            return true;
        }
        h = tail
    }
    false
}
#[derive(Clone)]
pub struct Resources {
    pub tx: Proxy,
    pub dl: Shared<downloads::Downloads>,
    pub filter: Shared<HashSet<String>>,
    pub prefs: Shared<V>,
}
pub fn create(
    window: &Window,
    ctx: &mut WebContext,
    id: u64,
    secret: bool,
    url: &str,
    resources: Resources,
) -> std::result::Result<Page, Box<dyn std::error::Error>> {
    let Resources {
        tx,
        dl,
        filter,
        prefs,
    } = resources;
    let pop = tx.clone();
    let title = tx.clone();
    let loading = tx.clone();
    let cinema = Rc::new(std::cell::Cell::new(false));
    let reset = cinema.clone();
    let events = tx.clone();
    let builder = WebViewBuilder::new_with_web_context(ctx).with_browser_extensions_enabled(true);
    let builder = if secret {
        builder
            .with_incognito(true)
            .with_profile_name(format!("Private{id}"))
    } else {
        builder
    };
    let view=builder
 .with_visible(false)
 .with_focused(false)
 .with_initialization_script_for_main_only(include_str!("../capture.js"),true)
 .with_ipc_handler(move|req|{
 // A site may only report its own screen-sharing status. Never dispatch shell commands here.
 match req.body().as_str(){
 "sharing"|"sharingAudio" => notify(&events,json!({"sharing":{"id":id,"origin":req.uri().host().unwrap_or(""),"audio":req.body()=="sharingAudio"}})),
 "stopped" => notify(&events,json!({"endSharing":id})),
 _=>{}
 }
 })
 .with_navigation_handler(|u|safe(&u))
 .with_new_window_req_handler(move|u,_|{
 if safe(&u){notify(&pop,json!({"action":if secret{"privatePopup"}else{"popup"},"url":u}))}NewWindowResponse::Deny})
 .with_document_title_changed_handler(move|t|notify(&title,json!({"id":id,"title":t.chars().take(160).collect::<String>()})))
 .with_on_page_load_handler(move|e,u|{if safe(&u){if matches!(e,wry::PageLoadEvent::Started){notify(&loading,json!({"endSharing":id}));} reset.set(false);notify(&loading,json!({"id":id,"cinema":false,"url":u,"loading":matches!(e,wry::PageLoadEvent::Started),"error":""}))}})
 .build_as_child(window)?;
    keys(&view, tx.clone())?;
    let cursor = tx.clone();
    unsafe {
        view.controller().add_GotFocus(
            &FocusChangedEventHandler::create(Box::new(move |_, _| {
                notify(&cursor, json!({"pageClick":true}));
                Ok(())
            })),
            &mut 0,
        )?;
    }
    context_menu(&view, secret, tx.clone())?;
    let core = view.webview();
    downloads::attach(&core, secret, id, dl, tx.clone())?;
    let a = tx.clone();
    let b = tx.clone();
    let c = tx.clone();
    let d = tx.clone();
    let e = tx.clone();
    let f = tx.clone();
    let env = view.environment();
    let rules = prefs.clone();
    unsafe {
        core.cast::<ICoreWebView2_8>()?
            .add_IsDocumentPlayingAudioChanged(
                &IsDocumentPlayingAudioChangedEventHandler::create(Box::new(move |v, _| {
                    if let Some(v) = v {
                        let mut on = BOOL(0);
                        v.cast::<ICoreWebView2_8>()?
                            .IsDocumentPlayingAudio(&mut on)?;
                        notify(
                            &a,
                            json!({"id":id,"audio":on.as_bool(),"playing":on.as_bool()}),
                        );
                    }
                    Ok(())
                })),
                &mut 0,
            )?;
        core.add_ContainsFullScreenElementChanged(
            &ContainsFullScreenElementChangedEventHandler::create(Box::new(move |v, _| {
                if let Some(v) = v {
                    let mut full = BOOL(0);
                    v.ContainsFullScreenElement(&mut full)?;
                    notify(
                        &b,
                        json!({"id":id,"fullscreen":false,"htmlFullscreen":full.as_bool()}),
                    );
                }
                Ok(())
            })),
            &mut 0,
        )?;
        core.add_SourceChanged(
            &SourceChangedEventHandler::create(Box::new(move |v, _| {
                if let Some(v) = v {
                    let mut p = PWSTR::null();
                    v.Source(&mut p)?;
                    let u = take_pwstr(p);
                    if safe(&u) {
                        notify(&c, json!({"id":id,"url":u}));
                    }
                }
                Ok(())
            })),
            &mut 0,
        )?;
        core.AddWebResourceRequestedFilter(w!("*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL)?;
        core.add_WebResourceRequested(
            &WebResourceRequestedEventHandler::create(Box::new(move |v, args| {
                let (Some(v), Some(args)) = (v, args) else {
                    return Ok(());
                };
                let prefs = rules.borrow();
                if prefs["block"] == false {
                    return Ok(());
                }
                let mut kind = Default::default();
                args.ResourceContext(&mut kind)?;
                if kind == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT {
                    return Ok(());
                }
                let mut p = PWSTR::null();
                args.Request()?.Uri(&mut p)?;
                if let Ok(u) = url::Url::parse(&take_pwstr(p))
                    && blocked(u.host_str().unwrap_or(""), &filter.borrow())
                {
                    v.Source(&mut p)?;
                    if let Ok(top) = url::Url::parse(&take_pwstr(p))
                        && prefs["except"]
                            .as_array()
                            .is_some_and(|xs| xs.iter().any(|h| h == top.host_str().unwrap_or("")))
                    {
                        return Ok(());
                    }
                    args.SetResponse(&env.CreateWebResourceResponse(
                        None,
                        403,
                        w!("Blocked"),
                        w!(""),
                    )?)?;
                    notify(&d, json!({"blocked":1}));
                }
                Ok(())
            })),
            &mut 0,
        )?;
        if let Ok(api) = core.cast::<ICoreWebView2_28>() {
            let find = api.Find()?;
            find.add_MatchCountChanged(
                &FindMatchCountChangedEventHandler::create(Box::new(move |v, _| {
                    find_status(v, &e, id)
                })),
                &mut 0,
            )?;
            find.add_ActiveMatchIndexChanged(
                &FindActiveMatchIndexChangedEventHandler::create(Box::new(move |v, _| {
                    find_status(v, &f, id)
                })),
                &mut 0,
            )?;
        }
    }
    let page = Page {
        last_layout: RefCell::new(None),
        view,
        secret,
        cinema,
    };
    page.apply_preferences(&prefs.borrow());
    page.view.load_url(url)?;
    Ok(page)
}
impl Page {
    pub fn apply_preferences(&self, p: &V) {
        // Only the native profile handles credentials. Never expose form data to the shell.
        let enabled = !self.secret && p["passwordPrompts"] == true;
        unsafe {
            if let Ok(settings) = self.view.webview().Settings()
                .and_then(|s| s.cast::<ICoreWebView2Settings4>())
            {
                let _ = settings.SetIsPasswordAutosaveEnabled(enabled);
            }
        }
        let _ = self.view.zoom(p["zoom"].as_f64().unwrap_or(100.) / 100.);
    }
    pub fn layout(&self, r: &V, cut: &V, scale: f64) {
        if self
            .last_layout
            .borrow()
            .as_ref()
            .is_some_and(|(prev, clip, dpi)| prev == r && clip == cut && *dpi == scale)
        {
            return;
        }
        self.last_layout
            .replace(Some((r.clone(), cut.clone(), scale)));
        if r.is_null() {
            let _ = self.view.set_visible(false);
            return;
        }
        let _ = self.view.set_bounds(rect(r));
        // WebView2 children normally cover the UI. Clip only the rectangle occupied by a flyout.
        unsafe {
            let mut hwnd = HWND::default();
            if self.view.controller().ParentWindow(&mut hwnd).is_ok() {
                let px = |v: &V| (v.as_f64().unwrap_or(0.) * scale).round() as i32;
                if cut.is_null() {
                    SetWindowRgn(hwnd, None, true);
                } else {
                    let x = px(&r["x"]);
                    let y = px(&r["y"]);
                    let region = CreateRectRgn(0, 0, px(&r["width"]) + 2, px(&r["height"]) + 2);
                    let hole = CreateRoundRectRgn(
                        px(&cut["left"]) - x,
                        px(&cut["top"]) - y,
                        px(&cut["right"]) - x + 1,
                        px(&cut["bottom"]) - y + 1,
                        px(&json!(32)),
                        px(&json!(32)),
                    );
                    CombineRgn(Some(region), Some(region), Some(hole), RGN_DIFF);
                    let _ = DeleteObject(hole.into());
                    if SetWindowRgn(hwnd, Some(region), true) == 0 {
                        let _ = DeleteObject(region.into());
                    }
                }
            }
        }
        let _ = self.view.set_visible(true);
    }
    pub fn command(
        &mut self,
        m: &V,
        tx: &Proxy,
        id: u64,
    ) -> std::result::Result<(), Box<dyn std::error::Error>> {
        let core = self.view.webview();
        unsafe {
            match s(&m["type"]) {
                "back" => {
                    let mut can = BOOL(0);
                    core.CanGoBack(&mut can)?;
                    if can.as_bool() {
                        core.GoBack()?
                    } else {
                        notify(tx, json!({"action":"home"}))
                    }
                }
                "forward" => core.GoForward()?,
                "reload" => core.Reload()?,
                "mute" => {
                    let api = core.cast::<ICoreWebView2_8>()?;
                    let mut muted = BOOL(0);
                    api.IsMuted(&mut muted)?;
                    api.SetIsMuted(!muted.as_bool())?;
                    notify(tx, json!({"id":id,"muted":!muted.as_bool()}));
                }
                "stopShare" => self
                    .view
                    .evaluate_script("window.__polymirDisplayState?.(true)")?,
                "media" => self.view.evaluate_script(include_str!("../media.js"))?,
                "cinema" => {
                    let on = !self.cinema.get();
                    self.view.evaluate_script(if on {
                        include_str!("../cinema.js")
                    } else {
                        "document.getElementById('polymir-cinema')?.remove()"
                    })?;
                    self.cinema.set(on);
                    notify(tx, json!({"id":id,"cinema":on}));
                }
                "findText" => {
                    let find = core.cast::<ICoreWebView2_28>()?.Find()?;
                    if s(&m["text"]).is_empty() {
                        find.Stop()?
                    } else if m["next"] == true {
                        if m["prev"] == true {
                            find.FindPrevious()?
                        } else {
                            find.FindNext()?
                        }
                    } else {
                        let opt = self
                            .view
                            .environment()
                            .cast::<ICoreWebView2Environment15>()?
                            .CreateFindOptions()?;
                        opt.SetFindTerm(&HSTRING::from(s(&m["text"])))?;
                        opt.SetSuppressDefaultFindDialog(true)?;
                        opt.SetShouldHighlightAllMatches(true)?;
                        find.Start(
                            &opt,
                            &FindStartCompletedHandler::create(Box::new(|_| Ok(()))),
                        )?;
                    }
                }
                "position" if !self.secret && self.view.url()? == s(&m["url"]) => {
                    let tx = tx.clone();
                    let u = m["url"].clone();
                    self.view.evaluate_script_with_callback(
                        "scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)",
                        move |v| {
                            if let Ok(progress) = v.parse::<f64>() {
                                notify(&tx, json!({"id":id,"progress":progress,"urlAt":u}));
                            }
                        },
                    )?;
                }
                "resumePosition" if self.view.url()? == s(&m["url"]) => {
                    self.view.evaluate_script(&format!(
                        "scrollTo(0,(document.documentElement.scrollHeight-innerHeight)*{})",
                        m["value"].as_f64().unwrap_or(0.).clamp(0., 1.)
                    ))?
                }
                "preview" if !self.secret => {
                    use windows::Win32::{
                        System::Com::STREAM_SEEK_SET, UI::Shell::SHCreateMemStream,
                    };
                    let Some(stream) = SHCreateMemStream(None) else {
                        return Ok(());
                    };
                    let copy = stream.clone();
                    let tx = tx.clone();
                    core.CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_JPEG,&stream,&CapturePreviewCompletedHandler::create(Box::new(move|res|{
 res?;let mut n=0;copy.Seek(0,windows::Win32::System::Com::STREAM_SEEK_END,Some(&mut n))?;
 if n>0&&n<4000000{copy.Seek(0,STREAM_SEEK_SET,None)?;let mut bytes=vec![0;n as usize];copy.Read(bytes.as_mut_ptr().cast(),n as u32,None).ok()?;notify(&tx,json!({"id":id,"preview":format!("data:image/jpeg;base64,{}",STANDARD.encode(bytes))}));}Ok(())
 })))?;
                }
                _ => {}
            }
        }
        Ok(())
    }
}

fn context_menu(view: &WebView, secret: bool, tx: Proxy) -> Result<()> {
    let env = view.environment().cast::<ICoreWebView2Environment9>()?;
    unsafe {
        view.webview()
            .cast::<ICoreWebView2_11>()?
            .add_ContextMenuRequested(
                &ContextMenuRequestedEventHandler::create(Box::new(move |_, a| {
                    let Some(a) = a else { return Ok(()) };
                    let target = a.ContextMenuTarget()?;
                    let menu = a.MenuItems()?;
                    let item = |title: &str, action: &'static str, value: String| -> Result<()> {
                        let button = env.CreateContextMenuItem(
                            &HSTRING::from(title),
                            None,
                            COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND_COMMAND,
                        )?;
                        let p = tx.clone();
                        button.add_CustomItemSelected(
                            &CustomItemSelectedEventHandler::create(Box::new(move |_, _| {
                                notify(&p, json!({"action":action,"url":value}));
                                Ok(())
                            })),
                            &mut 0,
                        )?;
                        menu.InsertValueAtIndex(0, &button)
                    };
                    let mut yes = BOOL(0);
                    let mut text = PWSTR::null();
                    let popup = if secret { "privatePopup" } else { "popup" };
                    target.HasSelection(&mut yes)?;
                    if !secret && yes.as_bool() {
                        target.SelectionText(&mut text)?;
                        item(
                            "Найти выделенное",
                            "lookup",
                            take_pwstr(text).chars().take(800).collect(),
                        )?
                    }
                    target.HasSourceUri(&mut yes)?;
                    if yes.as_bool() {
                        target.SourceUri(&mut text)?;
                        let u = take_pwstr(text);
                        if safe(&u) {
                            item("Открыть медиафайл", popup, u)?
                        }
                    }
                    target.HasLinkUri(&mut yes)?;
                    if yes.as_bool() {
                        target.LinkUri(&mut text)?;
                        let u = take_pwstr(text);
                        if safe(&u) {
                            if !secret {
                                item("Быстрый просмотр", "peek", u.clone())?
                            }
                            item("Открыть в новой вкладке", popup, u)?
                        }
                    }
                    Ok(())
                })),
                &mut 0,
            )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn filter_matches_whole_labels() {
        let set = HashSet::from(["example.test".to_string()]);
        assert!(blocked("ad.example.test", &set));
        assert!(blocked("example.test", &set));
        assert!(!blocked("notexample.test", &set));
    }
    #[test]
    fn navigation_is_web_only() {
        assert!(safe("https://example.test/a"));
        for url in [
            "javascript:alert(1)",
            "file:///c:/example",
            "https://user:pass@example.test",
            "data:text/html,test",
        ] {
            assert!(!safe(url))
        }
    }
}
