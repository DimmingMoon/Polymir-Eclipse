use std::{env, fs, path::PathBuf};
fn main() {
    println!("cargo:rerun-if-changed=../app/ui");
    println!("cargo:rerun-if-changed=ignis.ico");
    winresource::WindowsResource::new()
        .set_icon("ignis.ico")
        .compile()
        .unwrap();
    let mut map = String::from("match path {");
    for entry in fs::read_dir("../app/ui").unwrap() {
        let p = entry.unwrap().path();
        if matches!(p.extension().and_then(|s| s.to_str()), Some("css" | "js")) {
            map += &format!(
                "{:?} => include_str!({:?}),",
                p.file_name().unwrap(),
                p.canonicalize().unwrap()
            );
        }
    }
    map += "_=>return None}";
    fs::write(
        PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("assets.rs"),
        map,
    )
    .unwrap();
}
