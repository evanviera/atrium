//! The shared folder's readable layout (Atrium 0.4):
//!
//!   README.md                         what the folder is
//!   Chat/<channel>/<YYYY>/<YYYY-MM-DD>.md   readable copy of each day (one computer writes these)
//!   Images/<YYYY-MM>/<YYYY-MM-DD> <name> <hash12>.<ext>   pictures, by day and who posted
//!   Files/<YYYY-MM>/<YYYY-MM-DD> <file name> <hash12>.<ext>  other files
//!   atrium-data/                      the signed record (history, older images)
//!
//! A posted file is found by its hash wherever it is: the readable place, the
//! record (`atrium-data/files/<hash>.<ext>`) or an older folder's `files/`.

use std::fs;
use std::path::{Path, PathBuf};

use crate::store::{is_history_file, safe_join, DATA};

fn digits(s: &str) -> bool {
    !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit())
}

fn is_month(s: &str) -> bool {
    s.len() == 7 && digits(&s[..4]) && &s[4..5] == "-" && digits(&s[5..])
}

fn is_date(s: &str) -> bool {
    s.len() == 10 && is_month(&s[..7]) && &s[7..8] == "-" && digits(&s[8..])
}

fn is_hex12(s: &str) -> bool {
    s.len() == 12 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn is_ext(s: &str) -> bool {
    !s.is_empty() && s.len() <= 10 && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
}

/// A name inside a file name: readable, but nothing a file system or a sync app minds.
fn is_label(s: &str) -> bool {
    !s.is_empty() && s.chars().count() <= 80 && !s.starts_with(['.', ' ']) && !s.ends_with([' ', '.']) && !s.chars().any(|c| c.is_control() || "/\\:*?\"<>|".contains(c))
}

/// `Images/<YYYY-MM>/<YYYY-MM-DD> <name> <hash12>.<ext>` (or `Files/...`).
pub fn is_media(rel: &str) -> bool {
    let parts: Vec<&str> = rel.split('/').collect();
    let [top, month, file] = parts.as_slice() else { return false };
    if !matches!(*top, "Images" | "Files") || !is_month(month) {
        return false;
    }
    let Some((stem, ext)) = file.rsplit_once('.') else { return false };
    let Some((rest, hash)) = stem.rsplit_once(' ') else { return false };
    let Some((date, label)) = rest.split_once(' ') else { return false };
    is_ext(ext) && is_hex12(hash) && is_date(date) && date.starts_with(*month) && is_label(label)
}

/// `README.md`, or `Chat/<channel id>/<YYYY>/<YYYY-MM-DD>.md`.
pub fn is_page(rel: &str) -> bool {
    if rel == "README.md" {
        return true;
    }
    let parts: Vec<&str> = rel.split('/').collect();
    let [top, ch, year, file] = parts.as_slice() else { return false };
    let ok_ch = !ch.is_empty() && ch.len() <= 40 && ch.bytes().all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'-'));
    *top == "Chat" && ok_ch && year.len() == 4 && digits(year) && file.strip_suffix(".md").is_some_and(|d| is_date(d) && d.starts_with(*year))
}

/// `files/<sha256>.<ext>` -> (hash, ext).
fn split_ref(rel: &str) -> Option<(&str, &str)> {
    rel.strip_prefix("files/").and_then(|n| n.split_once('.')).filter(|(h, e)| h.len() == 64 && h.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) && is_ext(e))
}

/// Where a file is in a shared folder, given `files/<hash>.<ext>` (and the
/// month it was posted, to look there first). None if it isn't here yet.
pub fn find_in_folder(root: &Path, rel: &str, month: Option<&str>) -> Option<PathBuf> {
    let (hash, ext) = split_ref(rel)?;
    for p in [root.join(DATA).join(rel), root.join(rel)] {
        if p.is_file() {
            return Some(p);
        }
    }
    let suffix = format!(" {}.{ext}", &hash[..12]);
    for top in ["Images", "Files"] {
        let dir = root.join(top);
        let Ok(read) = fs::read_dir(&dir) else { continue };
        let mut months: Vec<PathBuf> = read.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
        months.sort();
        months.reverse();
        if let Some(m) = month.filter(|m| is_month(m)) {
            months.sort_by_key(|p| p.file_name().map(|n| n != m).unwrap_or(true));
        }
        for m in months {
            let Ok(files) = fs::read_dir(&m) else { continue };
            if let Some(hit) = files.flatten().map(|e| e.path()).find(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.ends_with(&suffix))) {
                return Some(hit);
            }
        }
    }
    None
}

/// Where to write a posted file: its readable place in the shared folder, or
/// (with no folder) this computer's cache, by hash.
pub fn write_target(cache: &Path, folder: Option<&Path>, rel: &str) -> Result<PathBuf, String> {
    match folder {
        Some(f) if is_media(rel) => safe_join(f, rel),
        Some(f) if split_ref(rel).is_some() => safe_join(&f.join(DATA), rel),
        None if is_media(rel) => {
            let (stem, ext) = rel.rsplit_once('.').unwrap();
            Ok(cache.join("files").join(format!("{}.{ext}", &stem[stem.len() - 12..])))
        }
        None if split_ref(rel).is_some() => Ok(cache.join(rel)),
        _ => Err(format!("Not a file path: {rel}")),
    }
}

/// Where to read a posted file (`files/<hash>.<ext>`) on this computer.
pub fn read_target(cache: &Path, folder: Option<&Path>, rel: &str, month: Option<&str>) -> Result<Option<PathBuf>, String> {
    let (hash, ext) = split_ref(rel).ok_or_else(|| format!("Not a file path: {rel}"))?;
    if let Some(f) = folder {
        if let Some(p) = find_in_folder(f, rel, month) {
            return Ok(Some(p));
        }
    }
    Ok([cache.join(rel), cache.join("files").join(format!("{}.{ext}", &hash[..12]))].into_iter().find(|p| p.is_file()))
}

/// Move this computer's own history from an older folder's top level into
/// `atrium-data/`, and older images in `files/` with it (they're named by
/// content, so any computer may move them). Leaves other computers' history
/// where it is: they move it when they update. Returns how many files moved.
pub fn migrate_own(root: &Path, device: &str) -> usize {
    let mut moved = 0;
    let own = format!(".{device}.jsonl");
    let mut move_file = |from: PathBuf, to: PathBuf, append: bool| {
        if let Some(dir) = to.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let ok = if to.exists() {
            if append {
                // Both exist (moved halfway before): keep every line, then drop the old one.
                fs::read_to_string(&from).ok().and_then(|text| fs::OpenOptions::new().append(true).open(&to).ok().map(|mut f| std::io::Write::write_all(&mut f, text.as_bytes()).is_ok())).unwrap_or(false) && fs::remove_file(&from).is_ok()
            } else {
                fs::remove_file(&from).is_ok()
            }
        } else {
            fs::rename(&from, &to).is_ok()
        };
        if ok {
            moved += 1;
        }
    };
    let ws = root.join("workspace").join(format!("{device}.jsonl"));
    if ws.is_file() {
        move_file(ws, root.join(DATA).join("workspace").join(format!("{device}.jsonl")), true);
    }
    if let Ok(chs) = fs::read_dir(root.join("channels")) {
        for ch in chs.flatten().filter(|c| c.path().is_dir()) {
            let name = ch.file_name().to_string_lossy().into_owned();
            for f in fs::read_dir(ch.path()).into_iter().flatten().flatten() {
                let file = f.file_name().to_string_lossy().into_owned();
                if file.ends_with(&own) && is_history_file(&format!("channels/{name}/{file}")) {
                    move_file(f.path(), root.join(DATA).join("channels").join(&name).join(&file), true);
                }
            }
        }
    }
    for f in fs::read_dir(root.join("files")).into_iter().flatten().flatten() {
        let file = f.file_name().to_string_lossy().into_owned();
        if split_ref(&format!("files/{file}")).is_some() && f.path().is_file() {
            move_file(f.path(), root.join(DATA).join("files").join(&file), false);
        }
    }
    // Tidy up folders left empty (never anything with files in it).
    if let Ok(chs) = fs::read_dir(root.join("channels")) {
        for ch in chs.flatten() {
            let _ = fs::remove_dir(ch.path());
        }
    }
    for d in ["channels", "workspace", "files"] {
        let _ = fs::remove_dir(root.join(d));
    }
    moved
}
