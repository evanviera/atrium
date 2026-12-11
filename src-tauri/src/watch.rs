//! Watches the shared folder for teammates' history files as the sync app
//! brings them in. Debounced, so a sync dropping 200 files makes one event
//! listing them all. This device's own files are ignored.

use notify::{event::ModifyKind, recommended_watcher, Event, EventKind, RecursiveMode, Watcher};
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

pub struct FolderWatcher {
    _inner: notify::RecommendedWatcher,
}

fn relative(root: &Path, path: &Path) -> Option<String> {
    let rel = path.strip_prefix(root).ok()?;
    let s = rel.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect::<Vec<_>>().join("/");
    crate::store::is_history_file(&s).then_some(s)
}

pub fn start(app: AppHandle, root: PathBuf, device: String) -> notify::Result<FolderWatcher> {
    let (tx, rx) = mpsc::channel::<String>();
    let r = root.clone();
    let own = format!("{device}.jsonl");
    let mut watcher = recommended_watcher(move |res: notify::Result<Event>| {
        if let Ok(event) = res {
            if matches!(event.kind, EventKind::Access(_) | EventKind::Modify(ModifyKind::Metadata(_))) {
                return;
            }
            for p in &event.paths {
                if let Some(rel) = relative(&r, p) {
                    if !rel.ends_with(&own) {
                        let _ = tx.send(rel);
                    }
                }
            }
        }
    })?;
    watcher.watch(&root, RecursiveMode::Recursive)?;

    std::thread::spawn(move || {
        while let Ok(first) = rx.recv() {
            let mut changed = BTreeSet::from([first]);
            loop {
                match rx.recv_timeout(Duration::from_millis(300)) {
                    Ok(p) => {
                        changed.insert(p);
                    }
                    Err(mpsc::RecvTimeoutError::Timeout) => break,
                    Err(mpsc::RecvTimeoutError::Disconnected) => return,
                }
            }
            let list: Vec<String> = changed.into_iter().collect();
            let _ = app.emit("folder:changed", serde_json::to_string(&list).unwrap_or_default());
        }
    });
    Ok(FolderWatcher { _inner: watcher })
}
