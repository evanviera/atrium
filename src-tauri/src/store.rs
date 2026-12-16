//! Files on disk: this device's key and config (app config dir), the cache of
//! everything received per workspace (app data dir), and the workspace's
//! shared folder. The shared folder is only ever appended to, in files named
//! for this device, plus `atrium.json` and `AGENTS.md`.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Component, Path, PathBuf};

/// Get this device's signing key, making it on first launch. Hex, 32 bytes.
pub fn device_secret(config_dir: &Path) -> Result<String, String> {
    let file = config_dir.join("device-key");
    if let Ok(s) = fs::read_to_string(&file) {
        let s = s.trim().to_string();
        if s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Ok(s);
        }
    }
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
    let hex: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    fs::create_dir_all(config_dir).map_err(|e| e.to_string())?;
    write_private(&file, hex.as_bytes())?;
    Ok(hex)
}

/// Write a file only this user can read (the key, and the config that holds workspace keys).
pub fn write_private(file: &Path, bytes: &[u8]) -> Result<(), String> {
    let tmp = file.with_extension("tmp");
    {
        let mut opts = OpenOptions::new();
        opts.write(true).create(true).truncate(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let mut f = opts.open(&tmp).map_err(|e| e.to_string())?;
        f.write_all(bytes).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, file).map_err(|e| e.to_string())
}

/// Relative paths inside a workspace folder: no `..`, no absolute paths.
pub fn safe_join(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let p = Path::new(rel);
    if rel.is_empty() || p.components().any(|c| !matches!(c, Component::Normal(_))) {
        return Err(format!("Not a path inside the folder: {rel}"));
    }
    Ok(root.join(p))
}

fn is_hex(s: &str, len: usize) -> bool {
    s.len() == len && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn is_channel_id(s: &str) -> bool {
    !s.is_empty() && s.len() <= 40 && s.bytes().all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'-'))
}

fn is_day(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 10 && b[4] == b'-' && b[7] == b'-' && b.iter().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
}

/// Atrium's signed record lives in this folder (from 0.4). Older folders
/// kept it at the top level; both are read, only this one is written.
pub const DATA: &str = "atrium-data/";

/// Same rule as `isHistoryFile` in src/lib/folder.ts.
pub fn is_history_file(rel: &str) -> bool {
    let rel = rel.strip_prefix(DATA).unwrap_or(rel);
    let parts: Vec<&str> = rel.split('/').collect();
    match parts.as_slice() {
        ["workspace", f] => f.strip_suffix(".jsonl").map(|d| is_hex(d, 12)).unwrap_or(false),
        ["channels", ch, f] => {
            if !is_channel_id(ch) {
                return false;
            }
            let Some(stem) = f.strip_suffix(".jsonl") else { return false };
            match stem.split_once('.') {
                Some((day, dev)) => is_day(day) && is_hex(dev, 12),
                None => false,
            }
        }
        _ => false,
    }
}

/// Every history file in a workspace folder.
pub fn read_history(root: &Path) -> Vec<(String, String)> {
    let mut out = Vec::new();
    let mut push_dir = |dir: &Path, prefix: &str| {
        if let Ok(entries) = fs::read_dir(dir) {
            for e in entries.flatten() {
                let rel = format!("{prefix}{}", e.file_name().to_string_lossy());
                if is_history_file(&rel) {
                    if let Ok(text) = fs::read_to_string(e.path()) {
                        out.push((rel, text));
                    }
                }
            }
        }
    };
    for base in ["", DATA] {
        push_dir(&root.join(base).join("workspace"), &format!("{base}workspace/"));
        if let Ok(channels) = fs::read_dir(root.join(base).join("channels")) {
            for ch in channels.flatten() {
                if ch.path().is_dir() {
                    let name = ch.file_name().to_string_lossy().into_owned();
                    push_dir(&ch.path(), &format!("{base}channels/{name}/"));
                }
            }
        }
    }
    out.sort();
    out
}

pub fn read_files(root: &Path, paths: &[String]) -> Vec<(String, String)> {
    paths
        .iter()
        .filter(|p| is_history_file(p))
        .map(|p| (p.clone(), fs::read_to_string(root.join(p)).unwrap_or_default()))
        .collect()
}

/// Append lines to one of this device's history files. `device` is the first
/// 12 hex of this device's public key: we never write another device's file.
pub fn append_lines(root: &Path, rel: &str, device: &str, lines: &[String]) -> Result<(), String> {
    if !rel.starts_with(DATA) || !is_history_file(rel) || !rel.ends_with(&format!("{device}.jsonl")) {
        return Err(format!("Not this device's history file: {rel}"));
    }
    if lines.iter().any(|l| l.contains('\n')) {
        return Err("A line can't contain a line break".into());
    }
    let path = safe_join(root, rel)?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let mut f = OpenOptions::new().create(true).append(true).open(&path).map_err(|e| e.to_string())?;
    let mut buf = String::new();
    for l in lines {
        buf.push_str(l);
        buf.push('\n');
    }
    f.write_all(buf.as_bytes()).map_err(|e| e.to_string())
}

/// The only plain files Atrium writes in the shared folder.
/// Plus the readable copies: README.md and Chat/<channel>/<YYYY>/<YYYY-MM-DD>.md.
pub fn write_text(root: &Path, rel: &str, text: &str) -> Result<(), String> {
    if rel != "atrium.json" && rel != "AGENTS.md" && !crate::layout::is_page(rel) {
        return Err(format!("Atrium doesn't write {rel}"));
    }
    let path = safe_join(root, rel)?;
    if fs::read_to_string(&path).map(|t| t == text).unwrap_or(false) {
        return Ok(());
    }
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    // Whole file at once, so a sync app never picks up half a page.
    let tmp = path.with_extension("md.part");
    fs::write(&tmp, text).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

/// Plain files Atrium may read: its own manifest and agent notes, and a Limn
/// vault's card and board files (for card previews and Limn updates).
pub fn is_readable_text(rel: &str) -> bool {
    let id_file = |prefix: &str, ext: &str| {
        rel.strip_prefix(prefix)
            .and_then(|r| r.strip_suffix(ext))
            .is_some_and(|id| !id.is_empty() && id.len() <= 80 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-'))
    };
    rel == "atrium.json" || rel == "AGENTS.md" || id_file("cards/", ".md") || id_file("boards/", ".json")
}

/// Text files are small; anything bigger isn't one we want.
const MAX_TEXT_BYTES: u64 = 2 * 1024 * 1024;

pub fn read_text(root: &Path, rel: &str) -> Option<String> {
    if !is_readable_text(rel) {
        return None;
    }
    let path = safe_join(root, rel).ok()?;
    if fs::metadata(&path).ok()?.len() > MAX_TEXT_BYTES {
        return None;
    }
    fs::read_to_string(path).ok()
}

/// The device's cache for a workspace: everything it has received.
pub fn cache_file(data_dir: &Path, workspace: &str) -> Result<PathBuf, String> {
    if workspace.is_empty() || workspace.len() > 64 || !workspace.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
        return Err("Bad workspace id".into());
    }
    Ok(data_dir.join("workspaces").join(workspace).join("events.jsonl"))
}

/// The device's own folder for a workspace (cache, and files when there's no shared folder).
pub fn cache_dir(data_dir: &Path, workspace: &str) -> Result<PathBuf, String> {
    Ok(cache_file(data_dir, workspace)?.parent().unwrap().to_path_buf())
}

pub fn append_cache(data_dir: &Path, workspace: &str, lines: &[String]) -> Result<(), String> {
    let path = cache_file(data_dir, workspace)?;
    fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    let mut f = OpenOptions::new().create(true).append(true).open(&path).map_err(|e| e.to_string())?;
    let mut buf = String::new();
    for l in lines.iter().filter(|l| !l.contains('\n')) {
        buf.push_str(l);
        buf.push('\n');
    }
    f.write_all(buf.as_bytes()).map_err(|e| e.to_string())
}

/// Any posted file: `files/<sha256 hex>.<ext>`, ext lowercase letters and digits.
pub fn is_file_path(rel: &str) -> bool {
    let Some(name) = rel.strip_prefix("files/") else { return false };
    let Some((hash, ext)) = name.split_once('.') else { return false };
    is_hex(hash, 64) && !ext.is_empty() && ext.len() <= 10 && ext.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
}

/// Files Atrium will hand to their default app. Anything else (apps,
/// installers, scripts, web pages) is only shown in Finder or Explorer.
pub fn is_openable_file(rel: &str) -> bool {
    const OK: &[&str] = &[
        "pdf", "txt", "md", "csv", "rtf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "key", "pages", "numbers", "odt", "ods", "odp", "png", "jpg", "jpeg", "gif", "webp", "heic", "tif", "tiff",
        "psd", "ai", "fig", "sketch", "blend", "kra", "procreate", "mp3", "wav", "m4a", "aac", "flac", "mp4", "mov", "m4v", "webm", "zip", "json", "srt", "ttf", "otf", "woff", "woff2",
    ];
    is_file_path(rel) && rel.rsplit('.').next().is_some_and(|ext| OK.contains(&ext))
}

pub fn save_image(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if path.exists() {
        return Ok(());
    }
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("part");
    fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}
