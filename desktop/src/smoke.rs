use super::*;
struct Slow(usize);
impl std::io::Read for Slow {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let n = self.0.min(buf.len()).min(8192);
        self.0 -= n;
        std::thread::sleep(std::time::Duration::from_millis(32));
        buf[..n].fill(65);
        Ok(n)
    }
}
pub fn server() -> String {
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let root = format!("http://{}/", server.server_addr());
    std::thread::spawn(move || {
        for req in server.incoming_requests() {
            if req.url().starts_with("/slow") {
                std::thread::spawn(move || {
                    let n = 512 * 1024;
                    let res = tiny_http::Response::new(
                        200.into(),
                        vec![
                            "Content-Disposition: attachment; filename=slow.txt"
                                .parse()
                                .unwrap(),
                        ],
                        Slow(n),
                        Some(n),
                        None,
                    );
                    let _ = req.respond(res);
                });
                continue;
            }
            let res = if req.url() == "/file" {
                tiny_http::Response::from_data(vec![65u8; 65536]).with_header(
                    "Content-Disposition: attachment; filename=sample.txt"
                        .parse::<tiny_http::Header>()
                        .unwrap(),
                )
            } else if req.url().starts_with("/private") {
                tiny_http::Response::from_string("<title>Private</title><script>document.title=localStorage.test?'Shared':'Isolated';localStorage.test='yes'</script>").with_header("Content-Type: text/html".parse::<tiny_http::Header>().unwrap())
            } else {
                tiny_http::Response::from_string("<title>Polymir test</title><body>Polymir browser test page. <a href='/file'>file</a></body>").with_header("Content-Type: text/html".parse::<tiny_http::Header>().unwrap())
            };
            let _ = req.respond(res);
        }
    });
    root
}
pub fn capture(view: &WebView, file: PathBuf) {
    use windows::Win32::{System::Com::*, UI::Shell::SHCreateMemStream};
    unsafe {
        let stream = SHCreateMemStream(None).unwrap();
        let copy = stream.clone();
        let _ = view.webview().CapturePreview(
            COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,
            &stream,
            &CapturePreviewCompletedHandler::create(Box::new(move |res| {
                res?;
                let mut n = 0;
                copy.Seek(0, STREAM_SEEK_END, Some(&mut n))?;
                copy.Seek(0, STREAM_SEEK_SET, None)?;
                let mut bytes = vec![0; n as usize];
                copy.Read(bytes.as_mut_ptr().cast(), n as u32, None).ok()?;
                let _ = std::fs::write(file, bytes);
                Ok(())
            })),
        );
    }
}

pub fn extension(dir: &std::path::Path) {
    use std::io::Write;
    let mut zip = zip::ZipWriter::new(std::fs::File::create(dir.join("test.zip")).unwrap());
    let opts = zip::write::SimpleFileOptions::default();
    zip.start_file("demo/manifest.json", opts).unwrap();
    zip.write_all(br#"{"name":"Polymir Test","version":"1.0","manifest_version":3,"content_scripts":[{"matches":["http://127.0.0.1/*"],"js":["test.js"]}]}"#).unwrap();
    zip.start_file("demo/test.js", opts).unwrap();
    zip.write_all(b"if(location.pathname==='/extension') document.title='Extension active'")
        .unwrap();
    zip.finish().unwrap();
    let folder = dir.join("test-folder");
    std::fs::create_dir(&folder).unwrap();
    std::fs::write(
        folder.join("manifest.json"),
        br#"{"name":"Polymir Folder","version":"1.0","manifest_version":3}"#,
    )
    .unwrap();
}
