//! Atrium: a calm team chat. The web side does the chat (signing, sealing,
//! the relay connection); this side keeps the device key, the config and the
//! cache, and reads and appends the workspace's shared-folder files.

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
use tauri::{AppHandle, Manager, State};

struct AppState {
    config_dir: PathBuf,
    data_dir: PathBuf,
    /// Forme pairing folder, shared by the Forme apps on this computer.
    pairing_dir: PathBuf,
    secret: String,
    /// First 12 hex of this device's public key: the name of its files.
    device: String,
    watcher: Mutex<Option<watch::FolderWatcher>>,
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
    let path = store::image_file(&state.data_dir, &header(&request, "x-workspace"), folder.as_deref(), &header(&request, "x-path"))?;
    store::save_image(&path, bytes)
}

/// An image's bytes, or nothing if it isn't on this computer yet.
#[tauri::command]
async fn load_file(app: AppHandle, workspace: String, folder: Option<String>, path: String) -> Result<tauri::ipc::Response, String> {
    let data_dir = app.state::<AppState>().data_dir.clone();
    blocking(move || {
        let file = store::image_file(&data_dir, &workspace, folder.as_deref().map(std::path::Path::new), &path)?;
        Ok(tauri::ipc::Response::new(std::fs::read(file).unwrap_or_default()))
    })
    .await?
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
        && ["https://", "http://", "mailto:", "limn://", "locus://"].iter().any(|p| lower.starts_with(p))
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

#[tauri::command]
fn restart_app(app: AppHandle) {
    app.restart();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let config_dir = app.path().app_config_dir()?;
            let data_dir = app.path().app_data_dir()?;
            let pairing_dir = app.path().data_dir()?.join("Forme");
            let secret = store::device_secret(&config_dir).map_err(|e| Box::<dyn std::error::Error>::from(e))?;
            let device = device_of(&secret).map_err(|e| Box::<dyn std::error::Error>::from(e))?;
            app.manage(AppState { config_dir, data_dir, pairing_dir, secret, device, watcher: Mutex::new(None) });
            Ok(())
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
            open_link,
            pairing_card,
            write_pairing_card,
            pairing_notes,
            pairing_note_done,
            locus_board,
            restart_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running Atrium");
}
