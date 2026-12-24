//! Atrium: a calm team chat. The web side does the chat (signing, sealing,
//! the relay connection); this side keeps the device key, the config and the
//! cache, and reads and appends the workspace's shared-folder files.

mod layout;
mod cerno;
mod locus;
mod menu;
mod pairing;
mod store;
mod watch;

#[cfg(test)]
mod tests;

use ed25519_dalek::SigningKey;
use serde::Serialize;
use serde_json::Value;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

struct AppState {
    config_dir: PathBuf,
    data_dir: PathBuf,
    /// Forme pairing folder, shared by the Forme apps on this computer.
    pairing_dir: PathBuf,
    secret: String,
    /// First 12 hex of this device's public key: the name of its files.
    device: String,
    watcher: Mutex<Option<watch::FolderWatcher>>,
    /// An `atrium://` link that arrived before the window asked for it.
    pending_link: Mutex<Option<String>>,
}

#[derive(Serialize)]
struct FileText {
    path: String,
    text: String,
}

fn files(list: Vec<(String, String)>) -> Vec<FileText> {
    list.into_iter().map(|(path, text)| FileText { path, text }).collect()
}

pub fn device_of(secret_hex: &str) -> Result<String, String> {
    let mut bytes = [0u8; 32];
    for (i, b) in bytes.iter_mut().enumerate() {
        *b = u8::from_str_radix(secret_hex.get(i * 2..i * 2 + 2).ok_or("short key")?, 16).map_err(|e| e.to_string())?;
    }
    let public = SigningKey::from_bytes(&bytes).verifying_key().to_bytes();
    Ok(public.iter().take(6).map(|b| format!("{b:02x}")).collect())
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())
}

#[tauri::command]
fn device_secret(state: State<AppState>) -> String {
    state.secret.clone()
}

#[tauri::command]
fn load_config(state: State<AppState>) -> Value {
    std::fs::read_to_string(state.config_dir.join("config.json"))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_else(|| serde_json::json!({ "workspaces": [], "current": null }))
}

#[tauri::command]
fn save_config(state: State<AppState>, config: Value) -> Result<(), String> {
    std::fs::create_dir_all(&state.config_dir).map_err(|e| e.to_string())?;
    let text = serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?;
    // It holds workspace keys, so only this user can read it.
    store::write_private(&state.config_dir.join("config.json"), text.as_bytes())
}

#[tauri::command]
async fn pick_folder() -> Result<Option<String>, String> {
    blocking(|| rfd::FileDialog::new().set_title("Choose your team's shared folder").pick_folder().map(|p| p.to_string_lossy().into_owned())).await
}

#[tauri::command]
async fn read_history(folder: String) -> Result<Vec<FileText>, String> {
    blocking(move || files(store::read_history(&PathBuf::from(folder)))).await
}

#[tauri::command]
async fn read_files(folder: String, paths: Vec<String>) -> Result<Vec<FileText>, String> {
    blocking(move || files(store::read_files(&PathBuf::from(folder), &paths))).await
}

#[tauri::command]
fn append_lines(state: State<AppState>, folder: String, path: String, lines: Vec<String>) -> Result<(), String> {
    store::append_lines(&PathBuf::from(folder), &path, &state.device, &lines)
}

#[tauri::command]
fn read_text(folder: String, path: String) -> Option<String> {
    store::read_text(&PathBuf::from(folder), &path)
}

#[tauri::command]
fn write_text(folder: String, path: String, text: String) -> Result<(), String> {
    store::write_text(&PathBuf::from(folder), &path, &text)
}

#[tauri::command]
fn read_cache(state: State<AppState>, workspace: String) -> Result<String, String> {
    Ok(std::fs::read_to_string(store::cache_file(&state.data_dir, &workspace)?).unwrap_or_default())
}

#[tauri::command]
fn append_cache(state: State<AppState>, workspace: String, lines: Vec<String>) -> Result<(), String> {
    store::append_cache(&state.data_dir, &workspace, &lines)
}

#[tauri::command]
fn watch_folder(app: AppHandle, state: State<AppState>, folder: Option<String>) -> Result<(), String> {
    let mut slot = state.watcher.lock().unwrap();
    *slot = None;
    if let Some(f) = folder {
        *slot = Some(watch::start(app.clone(), PathBuf::from(f), state.device.clone()).map_err(|e| e.to_string())?);
    }
    Ok(())
}

fn header(request: &tauri::ipc::Request, name: &str) -> String {
    let raw = request.headers().get(name).and_then(|v| v.to_str().ok()).unwrap_or_default();
    percent_decode(raw)
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Save an image (the body). Headers: x-workspace, x-folder ("" = none), x-path.
#[tauri::command]
fn save_file(state: State<AppState>, request: tauri::ipc::Request) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected the file's bytes".into());
    };
    let folder = header(&request, "x-folder");
    let folder = (!folder.is_empty()).then(|| PathBuf::from(folder));
    let cache = store::cache_dir(&state.data_dir, &header(&request, "x-workspace"))?;
    let path = layout::write_target(&cache, folder.as_deref(), &header(&request, "x-path"))?;
    store::save_image(&path, bytes)
}

/// A posted file's bytes (`files/<hash>.<ext>`, found wherever it is), or
/// nothing if it isn't on this computer yet. `month` (YYYY-MM) is a hint.
#[tauri::command]
async fn load_file(app: AppHandle, workspace: String, folder: Option<String>, path: String, month: Option<String>) -> Result<tauri::ipc::Response, String> {
    let data_dir = app.state::<AppState>().data_dir.clone();
    blocking(move || {
        let cache = store::cache_dir(&data_dir, &workspace)?;
        let file = layout::read_target(&cache, folder.as_deref().map(std::path::Path::new), &path, month.as_deref())?;
        Ok(tauri::ipc::Response::new(file.and_then(|f| std::fs::read(f).ok()).unwrap_or_default()))
    })
    .await?
}

/// Where a posted file is on this computer (for dragging it out to another
/// app), or nothing if it isn't here yet.
#[tauri::command]
fn file_location(state: State<AppState>, workspace: String, folder: Option<String>, path: String) -> Result<Option<String>, String> {
    let cache = store::cache_dir(&state.data_dir, &workspace)?;
    Ok(layout::read_target(&cache, folder.as_deref().map(std::path::Path::new), &path, None)?.map(|p| p.to_string_lossy().into_owned()))
}

/// Move this computer's history from an older folder layout into atrium-data/.
#[tauri::command]
async fn migrate_folder(app: AppHandle, folder: String) -> Result<usize, String> {
    let device = app.state::<AppState>().device.clone();
    blocking(move || layout::migrate_own(&PathBuf::from(folder), &device)).await
}

/// Open a posted file in its app (documents, pictures, media) or, for
/// anything that could run, show it in Finder or Explorer instead.
#[tauri::command]
fn open_file(state: State<AppState>, workspace: String, folder: Option<String>, path: String, reveal: bool, month: Option<String>) -> Result<(), String> {
    let cache = store::cache_dir(&state.data_dir, &workspace)?;
    let Some(file) = layout::read_target(&cache, folder.as_deref().map(std::path::Path::new), &path, month.as_deref())? else {
        return Err("That file isn't on this computer yet.".into());
    };
    if !reveal && store::is_openable_file(&path) {
        return open::that_detached(&file).map_err(|e| e.to_string());
    }
    reveal_in_files(&file)
}

fn reveal_in_files(file: &std::path::Path) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg("-R").arg(file).spawn();
    #[cfg(target_os = "windows")]
    let r = std::process::Command::new("explorer").arg(format!("/select,{}", file.display())).spawn();
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let r = std::process::Command::new("xdg-open").arg(file.parent().unwrap_or(file)).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn reveal_folder(folder: String) -> Result<(), String> {
    open::that_detached(folder).map_err(|e| e.to_string())
}

/// Links in messages open in the browser, or in the Forme app they belong to.
/// Only these schemes, so a message can't open a file or run something.
pub fn is_openable_link(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    url.len() <= 2048
        && !url.chars().any(|c| c.is_control() || c.is_whitespace())
        && ["https://", "http://", "mailto:", "limn://", "locus://", "cerno://", "atrium://"].iter().any(|p| lower.starts_with(p))
}

#[tauri::command]
fn open_link(url: String) -> Result<(), String> {
    if !is_openable_link(&url) {
        return Err("Atrium only opens web, mail and Forme app links.".into());
    }
    open::that_detached(url).map_err(|e| e.to_string())
}

#[tauri::command]
fn pairing_card(state: State<AppState>, app: String) -> Option<String> {
    pairing::read_card(&state.pairing_dir, &app)
}

#[tauri::command]
fn write_pairing_card(state: State<AppState>, text: String) -> Result<(), String> {
    pairing::write_card(&state.pairing_dir, "atrium", &text)
}

#[tauri::command]
fn pairing_notes(state: State<AppState>) -> Vec<FileText> {
    files(pairing::read_notes(&state.pairing_dir, "atrium"))
}

#[tauri::command]
fn pairing_note_done(state: State<AppState>, name: String) -> Result<(), String> {
    pairing::note_done(&state.pairing_dir, "atrium", &name)
}

/// A Locus board link's preview, if Locus has that board on this computer.
#[tauri::command]
fn locus_board(state: State<AppState>, id: String, folder: Option<String>) -> Option<locus::BoardPreview> {
    locus::preview(&state.pairing_dir, &id, folder.as_deref().unwrap_or(""))
}

/// A version named by a Cerno link, if Cerno has that review folder on this computer.
#[tauri::command]
fn cerno_item(state: State<AppState>, project: String, media: String) -> Option<cerno::ReviewItem> {
    cerno::item(&state.pairing_dir, &project, &media)
}

/// An `atrium://message/...` link from outside: bring the window up and tell it.
fn handle_link(app: &AppHandle, url: &str) {
    if !url.starts_with("atrium://") || url.len() > 2048 {
        return;
    }
    if let Some(state) = app.try_state::<AppState>() {
        *state.pending_link.lock().unwrap() = Some(url.to_string());
    }
    show_main(app);
    let _ = app.emit_to("main", "open-link", url.to_string());
}

/// Bring Atrium's window forward, also when it was closed (hidden) or minimized.
pub(crate) fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// The link Atrium was opened with, once.
#[tauri::command]
fn take_link(state: State<AppState>) -> Option<String> {
    state.pending_link.lock().unwrap().take()
}

#[tauri::command]
fn restart_app(app: AppHandle) {
    app.restart();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();
    // First, so a link opened while Atrium runs goes to this copy (Windows and
    // Linux hand it to a second process as an argument).
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            for arg in argv.iter().skip(1).filter(|a| a.starts_with("atrium://")) {
                handle_link(app, arg);
            }
        }));
    }
    builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_drag::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let config_dir = app.path().app_config_dir()?;
            let data_dir = app.path().app_data_dir()?;
            let pairing_dir = app.path().data_dir()?.join("Forme");
            let secret = store::device_secret(&config_dir).map_err(|e| Box::<dyn std::error::Error>::from(e))?;
            let device = device_of(&secret).map_err(|e| Box::<dyn std::error::Error>::from(e))?;
            app.manage(AppState { config_dir, data_dir, pairing_dir, secret, device, watcher: Mutex::new(None), pending_link: Mutex::new(None) });
            // macOS hands links to the running app as Apple events.
            #[cfg(desktop)]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let handle = app.handle().clone();
                app.deep_link().on_open_url(move |event| {
                    for url in event.urls() {
                        handle_link(&handle, url.as_str());
                    }
                });
                if let Ok(Some(urls)) = app.deep_link().get_current() {
                    for url in urls {
                        handle_link(app.handle(), url.as_str());
                    }
                }
            }
            Ok(())
        })
        // On a Mac, closing the window keeps Atrium running, so messages still
        // reach you; the Dock icon brings it back and ⌘Q quits. (Hiding a full
        // screen window leaves a black screen, so that one leaves full screen.)
        .on_window_event(|_window, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::WindowEvent::CloseRequested { api, .. } = _event {
                api.prevent_close();
                if _window.is_fullscreen().unwrap_or(false) {
                    let _ = _window.set_fullscreen(false);
                } else {
                    let _ = _window.hide();
                }
            }
        })
        .menu(menu::build)
        .on_menu_event(|app, event| menu::forward(app, event.id().as_ref()))
        .invoke_handler(tauri::generate_handler![
            device_secret,
            load_config,
            save_config,
            pick_folder,
            read_history,
            read_files,
            append_lines,
            read_text,
            write_text,
            read_cache,
            append_cache,
            watch_folder,
            save_file,
            load_file,
            reveal_folder,
            open_file,
            migrate_folder,
            file_location,
            open_link,
            pairing_card,
            write_pairing_card,
            pairing_notes,
            pairing_note_done,
            locus_board,
            cerno_item,
            take_link,
            restart_app
        ])
        .build(tauri::generate_context!())
        .expect("error while running Atrium")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                show_main(_app);
            }
        });
}
