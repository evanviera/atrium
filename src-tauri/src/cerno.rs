//! Cerno review previews. Cerno lists the review folders it has opened on this
//! computer in its Forme pairing card (`apps/cerno.json`, docs/forme-pairing.md).
//! A link names the project's id (kept in `<folder>/cerno-data/project.json`)
//! and a version by its content id. Atrium reads only that version's small
//! meta.json and poster frame; it never opens the movies.

use base64::Engine;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

const MAX_META_BYTES: u64 = 64 * 1024;
const MAX_POSTER_BYTES: u64 = 400 * 1024;

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReviewItem {
    /// The review folder's name.
    pub project: String,
    /// The version's file name, without its extension.
    pub name: String,
    pub frames: u64,
    /// Its poster frame, as a `data:image/jpeg` URL.
    pub poster: Option<String>,
}

fn hex16(s: &str) -> bool {
    s.len() == 16 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn read(path: &Path, max: u64) -> Option<Vec<u8>> {
    let meta = fs::metadata(path).ok()?;
    (meta.is_file() && meta.len() <= max).then(|| fs::read(path).ok()).flatten()
}

fn json(path: &Path) -> Option<serde_json::Value> {
    serde_json::from_slice(&read(path, MAX_META_BYTES)?).ok()
}

/// The review folder on this computer, from Cerno's card, checked against the folder's own id.
fn find_project(pairing_dir: &Path, id: &str) -> Option<PathBuf> {
    let card: serde_json::Value = serde_json::from_str(&crate::pairing::read_card(pairing_dir, "cerno")?).ok()?;
    card.get("projects")?.as_array()?.iter().find_map(|p| {
        let path = PathBuf::from(p.get("path")?.as_str()?);
        let own = json(&path.join("cerno-data").join("project.json"))?;
        (p.get("id")?.as_str()? == id && own.get("id")?.as_str()? == id).then_some(path)
    })
}

/// A version in a review folder, if Cerno has that folder on this computer.
pub fn item(pairing_dir: &Path, project: &str, media: &str) -> Option<ReviewItem> {
    if !project.strip_prefix("project_").is_some_and(hex16) || !hex16(media) {
        return None;
    }
    let root = find_project(pairing_dir, project)?;
    let dir = root.join("cerno-data").join("media").join(media);
    let meta = json(&dir.join("meta.json"))?;
    let file = meta.get("source")?.get("name")?.as_str()?;
    let name = Path::new(file).file_stem()?.to_string_lossy().chars().take(200).collect();
    Some(ReviewItem {
        project: root.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
        name,
        frames: meta.get("frames").and_then(|f| f.as_u64()).unwrap_or(1),
        poster: read(&dir.join("poster.jpg"), MAX_POSTER_BYTES).map(|b| format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(b))),
    })
}
