//! Locus board previews. Locus lists the boards it has opened on this computer
//! in its Forme pairing card (`apps/locus.json`, docs/forme-pairing.md). A
//! board link names the board's id (kept in `<board>/.locus/id.json`) and
//! maybe a folder inside it. Atrium reads only names and sizes, plus a few of
//! the small shared previews Locus keeps in `.locus/thumbs/`; it never opens
//! the images themselves, so nothing online-only gets downloaded.

use base64::Engine;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use xxhash_rust::xxh3::xxh3_64;

const IMAGE_EXT: &[&str] = &[
    "jpg", "jpeg", "png", "webp", "gif", "bmp", "tif", "tiff", "psd", "exr", "hdr", "tga", "qoi", "svg", "heic", "heif", "avif", "jxl", "dng", "cr2", "cr3", "nef", "arw", "raf",
];
/// Stop counting past this many files: a preview doesn't need the exact number of a huge board.
const MAX_COUNT: usize = 5000;
const THUMBS: usize = 4;
const MAX_THUMB_BYTES: u64 = 200 * 1024;

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BoardPreview {
    pub board: String,
    /// The folder's own name, when the link points inside the board.
    pub folder: Option<String>,
    pub images: usize,
    /// True when counting stopped at MAX_COUNT.
    pub more: bool,
    /// Up to four `data:image/jpeg` previews (only those a teammate's Locus already made).
    pub thumbs: Vec<String>,
}

fn is_id(id: &str) -> bool {
    id.len() >= 8 && id.len() <= 80 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn board_id(root: &Path) -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(&fs::read_to_string(root.join(".locus").join("id.json")).ok()?).ok()?;
    v.get("id")?.as_str().map(str::to_string)
}

/// The board's folder on this computer, from Locus's card, checked against the board's own id.
fn find_board(pairing_dir: &Path, id: &str) -> Option<PathBuf> {
    let card: serde_json::Value = serde_json::from_str(&crate::pairing::read_card(pairing_dir, "locus")?).ok()?;
    card.get("boards")?.as_array()?.iter().find_map(|b| {
        let path = PathBuf::from(b.get("path")?.as_str()?);
        (b.get("id")?.as_str()? == id && board_id(&path).as_deref() == Some(id)).then_some(path)
    })
}

fn is_image(p: &Path) -> bool {
    p.extension().and_then(|e| e.to_str()).is_some_and(|e| IMAGE_EXT.contains(&e.to_ascii_lowercase().as_str()))
}

fn hidden(p: &Path) -> bool {
    p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with('.'))
}

/// Same key as Locus's shared previews: file name + size.
fn shared_thumb(root: &Path, file: &Path, len: u64) -> PathBuf {
    let name = file.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let key = format!("{:016x}", xxh3_64(format!("{name}\u{0}{len}").as_bytes()));
    root.join(".locus").join("thumbs").join(&key[..2]).join(format!("{key}.jpg"))
}

/// Count images under `dir` (sorted walk), collecting the first ones' shared previews.
fn walk(root: &Path, dir: &Path, count: &mut usize, thumbs: &mut Vec<String>) {
    let Ok(read) = fs::read_dir(dir) else { return };
    let mut entries: Vec<_> = read.flatten().map(|e| e.path()).filter(|p| !hidden(p)).collect();
    entries.sort();
    let (dirs, files): (Vec<_>, Vec<_>) = entries.into_iter().partition(|p| p.is_dir());
    for f in files.iter().filter(|f| is_image(f)) {
        if *count >= MAX_COUNT {
            return;
        }
        *count += 1;
        if thumbs.len() < THUMBS {
            if let Ok(meta) = fs::metadata(f) {
                let t = shared_thumb(root, f, meta.len());
                if fs::metadata(&t).is_ok_and(|m| m.len() <= MAX_THUMB_BYTES) {
                    if let Ok(bytes) = fs::read(&t) {
                        thumbs.push(format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)));
                    }
                }
            }
        }
    }
    for d in dirs {
        if *count >= MAX_COUNT {
            return;
        }
        walk(root, &d, count, thumbs);
    }
}

/// A preview of a board (or a folder inside it), if Locus has it on this computer.
pub fn preview(pairing_dir: &Path, id: &str, folder: &str) -> Option<BoardPreview> {
    if !is_id(id) || folder.split('/').any(|p| p == ".." || p == "." || p == ".locus") || folder.contains('\\') {
        return None;
    }
    let root = find_board(pairing_dir, id)?;
    let folder = folder.trim_matches('/');
    let dir = if folder.is_empty() { root.clone() } else { root.join(folder) };
    if !dir.is_dir() {
        return None;
    }
    let (mut count, mut thumbs) = (0, Vec::new());
    walk(&root, &dir, &mut count, &mut thumbs);
    Some(BoardPreview {
        board: root.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
        folder: (!folder.is_empty()).then(|| folder.rsplit('/').next().unwrap_or(folder).to_string()),
        images: count,
        more: count >= MAX_COUNT,
        thumbs,
    })
}
