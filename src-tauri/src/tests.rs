use crate::store::*;
use std::fs;

const DEV: &str = "0123456789ab";

#[test]
fn history_file_names() {
    assert!(is_history_file("workspace/0123456789ab.jsonl"));
    assert!(is_history_file("channels/design-reviews/2026-12-11.0123456789ab.jsonl"));
    assert!(!is_history_file("channels/Design/2026-12-11.0123456789ab.jsonl"));
    assert!(!is_history_file("channels/x/2026-12-11.0123456789ab.json"));
    assert!(!is_history_file("../workspace/0123456789ab.jsonl"));
    assert!(!is_history_file("atrium.json"));
}

#[test]
fn appends_only_to_this_devices_files() {
    let dir = tempfile::tempdir().unwrap();
    let rel = format!("atrium-data/channels/general/2026-12-11.{DEV}.jsonl");
    // The old top-level layout is read, never written.
    assert!(append_lines(dir.path(), &format!("channels/general/2026-12-11.{DEV}.jsonl"), DEV, &["x".into()]).is_err());
    append_lines(dir.path(), &rel, DEV, &["{\"a\":1}".into()]).unwrap();
    append_lines(dir.path(), &rel, DEV, &["{\"a\":2}".into()]).unwrap();
    assert_eq!(fs::read_to_string(dir.path().join(&rel)).unwrap(), "{\"a\":1}\n{\"a\":2}\n");
    assert!(append_lines(dir.path(), "atrium-data/channels/general/2026-12-11.ffffffffffff.jsonl", DEV, &["x".into()]).is_err());
    assert!(append_lines(dir.path(), &rel, DEV, &["two\nlines".into()]).is_err());
    let read = read_history(dir.path());
    assert_eq!(read.len(), 1);
    assert_eq!(read[0].0, rel);
}

#[test]
fn writes_only_its_own_plain_files() {
    let dir = tempfile::tempdir().unwrap();
    write_text(dir.path(), "AGENTS.md", "hi").unwrap();
    assert_eq!(read_text(dir.path(), "AGENTS.md").as_deref(), Some("hi"));
    assert!(write_text(dir.path(), "notes.txt", "x").is_err());
    assert!(read_text(dir.path(), "../secret").is_none());
    assert!(safe_join(dir.path(), "/etc/passwd").is_err());
}

#[test]
fn reads_limn_card_and_board_files_only() {
    let dir = tempfile::tempdir().unwrap();
    fs::create_dir_all(dir.path().join("cards")).unwrap();
    fs::create_dir_all(dir.path().join("boards")).unwrap();
    fs::write(dir.path().join("cards/card_mxny-9_q.md"), "---\ntitle: Reel 01\n---\n").unwrap();
    fs::write(dir.path().join("boards/board_1.json"), "{}").unwrap();
    fs::write(dir.path().join("cards/notes.txt"), "x").unwrap();
    assert!(read_text(dir.path(), "cards/card_mxny-9_q.md").unwrap().contains("Reel 01"));
    assert_eq!(read_text(dir.path(), "boards/board_1.json").as_deref(), Some("{}"));
    assert!(read_text(dir.path(), "cards/notes.txt").is_none());
    assert!(read_text(dir.path(), "cards/../atrium.json.md").is_none());
    assert!(read_text(dir.path(), "cards/.md").is_none());
    assert!(read_text(dir.path(), "settings.json").is_none());
}

#[test]
fn device_key_is_made_once_and_kept_private() {
    let dir = tempfile::tempdir().unwrap();
    let a = device_secret(dir.path()).unwrap();
    let b = device_secret(dir.path()).unwrap();
    assert_eq!(a, b);
    assert_eq!(a.len(), 64);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = fs::metadata(dir.path().join("device-key")).unwrap().permissions().mode();
        assert_eq!(mode & 0o077, 0);
    }
}

#[test]
fn device_id_matches_the_web_side() {
    // RFC 8032 test vector 1.
    let secret = "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60";
    assert_eq!(crate::device_of(secret).unwrap(), "d75a980182b1");
}

#[test]
fn cache_ids_are_checked() {
    let dir = tempfile::tempdir().unwrap();
    append_cache(dir.path(), "abc123", &["{}".into()]).unwrap();
    assert!(append_cache(dir.path(), "../x", &["{}".into()]).is_err());
}

#[test]
fn images_are_named_by_hash_and_never_overwritten() {
    use crate::layout::{read_target, write_target};
    let folder = tempfile::tempdir().unwrap();
    let cache = tempfile::tempdir().unwrap();
    let hash = format!("abcdef012345{}", "a".repeat(52));
    let rel = format!("files/{hash}.png");
    assert!(is_file_path(&rel));
    assert!(!is_file_path("files/../x.png"));
    // Posted into its readable place; found again by hash.
    let readable = "Images/2026-12/2026-12-16 Ann Lee abcdef012345.png";
    let target = write_target(cache.path(), Some(folder.path()), readable).unwrap();
    save_image(&target, b"one").unwrap();
    save_image(&target, b"two").unwrap();
    assert_eq!(fs::read(&target).unwrap(), b"one");
    assert_eq!(read_target(cache.path(), Some(folder.path()), &rel, Some("2026-12")).unwrap(), Some(target.clone()));
    assert_eq!(read_target(cache.path(), Some(folder.path()), &rel, None).unwrap(), Some(target));
    // No folder: the cache, by hash.
    let cached = write_target(cache.path(), None, readable).unwrap();
    assert!(cached.starts_with(cache.path()));
    save_image(&cached, b"c").unwrap();
    assert!(read_target(cache.path(), None, &rel, None).unwrap().is_some());
    assert!(write_target(cache.path(), None, "atrium.json").is_err());
    assert!(write_target(cache.path(), Some(folder.path()), "Images/2026-12/../../x 0123456789ab.png").is_err());
}

#[test]
fn percent_decoding() {
    assert_eq!(crate::percent_decode("%2FUsers%2Fme%2FTeam%20chat"), "/Users/me/Team chat");
    assert_eq!(crate::percent_decode("100%"), "100%");
}

#[test]
fn only_web_mail_and_forme_links_open() {
    assert!(crate::is_openable_link("https://limn.forme.md/open/card/card_abc"));
    assert!(crate::is_openable_link("limn://card/card_abc"));
    assert!(crate::is_openable_link("cerno://open/project_3f9c0a7e12b45d68/3f9c0a7e12b45d68?frame=112"));
    assert!(crate::is_openable_link("mailto:a@b.co"));
    assert!(!crate::is_openable_link("file:///etc/passwd"));
    assert!(!crate::is_openable_link("/Applications/Calculator.app"));
    assert!(!crate::is_openable_link("https://x.co/a b"));
}

#[test]
fn pairing_cards_and_notes() {
    use crate::pairing;
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(pairing::read_card(dir.path(), "limn"), None);
    pairing::write_card(dir.path(), "atrium", "{\"app\":\"atrium\"}").unwrap();
    assert_eq!(pairing::read_card(dir.path(), "atrium").as_deref(), Some("{\"app\":\"atrium\"}"));
    // Only plain app names: no paths.
    assert_eq!(pairing::read_card(dir.path(), "../atrium"), None);
    assert!(pairing::write_card(dir.path(), "Atrium", "x").is_err());

    let notes = dir.path().join("notes/atrium");
    fs::create_dir_all(&notes).unwrap();
    fs::write(notes.join("2-b.json"), "two").unwrap();
    fs::write(notes.join("1-a.json"), "one").unwrap();
    fs::write(notes.join("odd.txt"), "skip").unwrap();
    fs::write(notes.join(".tmp-1.json"), "skip").unwrap();
    let read = pairing::read_notes(dir.path(), "atrium");
    assert_eq!(read, vec![("1-a.json".to_string(), "one".to_string()), ("2-b.json".to_string(), "two".to_string())]);
    pairing::note_done(dir.path(), "atrium", "1-a.json").unwrap();
    pairing::note_done(dir.path(), "atrium", "1-a.json").unwrap();
    assert!(pairing::note_done(dir.path(), "atrium", "../x.json").is_err());
    assert_eq!(pairing::read_notes(dir.path(), "atrium").len(), 1);
}

#[test]
fn cerno_review_previews() {
    use crate::cerno;
    let pair = tempfile::tempdir().unwrap();
    let drive = tempfile::tempdir().unwrap();
    let root = drive.path().join("Lamplight shots");
    let (project, media) = ("project_3f9c0a7e12b45d68", "0123456789abcdef");
    assert_eq!(cerno::item(pair.path(), project, media), None);
    let dir = root.join("cerno-data/media").join(media);
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(root.join("cerno-data/project.json"), format!("{{\"id\":\"{project}\"}}")).unwrap();
    let meta = serde_json::json!({"frames":120,"source":{"name":"sh010_anim_v003.mov","path":"sh010/sh010_anim_v003.mov"}});
    std::fs::write(dir.join("meta.json"), meta.to_string()).unwrap();
    std::fs::write(dir.join("poster.jpg"), b"jpeg").unwrap();
    std::fs::create_dir_all(pair.path().join("apps")).unwrap();
    let card = serde_json::json!({"app":"cerno","format":1,"projects":[{"id":project,"name":"Lamplight shots","path":root}]});
    std::fs::write(pair.path().join("apps/cerno.json"), card.to_string()).unwrap();

    let item = cerno::item(pair.path(), project, media).unwrap();
    assert_eq!((item.project.as_str(), item.name.as_str(), item.frames), ("Lamplight shots", "sh010_anim_v003", 120));
    assert_eq!(item.poster.as_deref(), Some("data:image/jpeg;base64,anBlZw=="));
    // Only ids: never a path.
    assert_eq!(cerno::item(pair.path(), project, "../../../secret00"), None);
    assert_eq!(cerno::item(pair.path(), "project_../0a7e12b45d68", media), None);
    assert_eq!(cerno::item(pair.path(), project, "ffffffffffffffff"), None);
    // The card points at a folder that's another project now.
    std::fs::write(root.join("cerno-data/project.json"), "{\"id\":\"project_0000000000000000\"}").unwrap();
    assert_eq!(cerno::item(pair.path(), project, media), None);
}

#[test]
fn locus_board_previews() {
    use crate::locus;
    let pair = tempfile::tempdir().unwrap();
    let board = tempfile::tempdir().unwrap();
    let root = board.path();
    let id = "board_0123456789abcdef";
    // No card yet: no preview.
    assert_eq!(locus::preview(pair.path(), id, ""), None);
    std::fs::create_dir_all(root.join(".locus")).unwrap();
    std::fs::write(root.join(".locus/id.json"), format!("{{\"id\":\"{id}\"}}")).unwrap();
    std::fs::create_dir_all(root.join("Moodboard/Light")).unwrap();
    std::fs::write(root.join("a.png"), b"12345").unwrap();
    std::fs::write(root.join("notes.txt"), b"x").unwrap();
    std::fs::write(root.join("Moodboard/b.jpg"), b"1").unwrap();
    std::fs::write(root.join("Moodboard/Light/c.JPG"), b"12").unwrap();
    // A shared preview for a.png (name + size key, as Locus writes it).
    let key = format!("{:016x}", xxhash_rust::xxh3::xxh3_64(b"a.png\x005"));
    let thumbs = root.join(".locus/thumbs").join(&key[..2]);
    std::fs::create_dir_all(&thumbs).unwrap();
    std::fs::write(thumbs.join(format!("{key}.jpg")), b"jpg").unwrap();
    let card = serde_json::json!({"app":"locus","format":1,"boards":[{"id":id,"name":"Refs","path":root}]});
    std::fs::create_dir_all(pair.path().join("apps")).unwrap();
    std::fs::write(pair.path().join("apps/locus.json"), card.to_string()).unwrap();

    let all = locus::preview(pair.path(), id, "").unwrap();
    assert_eq!(all.images, 3);
    assert_eq!(all.folder, None);
    assert_eq!(all.thumbs, vec!["data:image/jpeg;base64,anBn".to_string()]);
    let sub = locus::preview(pair.path(), id, "Moodboard").unwrap();
    assert_eq!((sub.images, sub.folder.as_deref(), sub.thumbs.len()), (2, Some("Moodboard"), 0));
    // Bad folders and ids, unknown boards, and a card whose id.json disagrees.
    assert_eq!(locus::preview(pair.path(), id, "../x"), None);
    assert_eq!(locus::preview(pair.path(), id, ".locus"), None);
    assert_eq!(locus::preview(pair.path(), id, "Nope"), None);
    assert_eq!(locus::preview(pair.path(), "board_ffffffffffffffff", ""), None);
    assert_eq!(locus::preview(pair.path(), "bad id!", ""), None);
    std::fs::write(root.join(".locus/id.json"), "{\"id\":\"board_other0000000000\"}").unwrap();
    assert_eq!(locus::preview(pair.path(), id, ""), None);
}

#[test]
fn any_file_is_named_by_hash_but_only_documents_open() {
    use crate::store::{is_file_path, is_openable_file};
    let h = "a".repeat(64);
    assert!(is_file_path(&format!("files/{h}.pdf")));
    assert!(is_file_path(&format!("files/{h}.exe")));
    assert!(!is_file_path(&format!("files/{h}.EXE")));
    assert!(!is_file_path(&format!("files/{h}")));
    assert!(!is_file_path(&format!("files/{h}.a/b")));
    assert!(!is_file_path("files/abc.pdf"));
    assert!(is_openable_file(&format!("files/{h}.pdf")));
    assert!(!is_openable_file(&format!("files/{h}.exe")));
    assert!(!is_openable_file(&format!("files/{h}.app")));
    assert!(!is_openable_file(&format!("files/{h}.html")));
}

#[test]
fn readable_names_and_pages() {
    use crate::layout::{is_media, is_page};
    assert!(is_media("Images/2026-12/2026-12-16 Ann abcdef012345.png"));
    assert!(is_media("Files/2026-12/2026-12-16 Brief v2 abcdef012345.pdf"));
    assert!(!is_media("Images/2026-11/2026-12-16 Ann abcdef012345.png"));
    assert!(!is_media("Images/2026-12/2026-12-16 a:b abcdef012345.png"));
    assert!(!is_media("Images/2026-12/2026-12-16  abcdef012345.png"));
    assert!(!is_media("Other/2026-12/2026-12-16 Ann abcdef012345.png"));
    assert!(is_page("README.md"));
    assert!(is_page("Chat/general/2026/2026-12-16.md"));
    assert!(!is_page("Chat/general/2025/2026-12-16.md"));
    assert!(!is_page("Chat/../2026/2026-12-16.md"));
    let dir = tempfile::tempdir().unwrap();
    write_text(dir.path(), "Chat/general/2026/2026-12-16.md", "# hi").unwrap();
    assert_eq!(fs::read_to_string(dir.path().join("Chat/general/2026/2026-12-16.md")).unwrap(), "# hi");
}

#[test]
fn moves_own_history_into_atrium_data() {
    use crate::layout::migrate_own;
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let other = "ffffffffffff";
    fs::create_dir_all(root.join("workspace")).unwrap();
    fs::create_dir_all(root.join("channels/general")).unwrap();
    fs::create_dir_all(root.join("files")).unwrap();
    fs::write(root.join(format!("workspace/{DEV}.jsonl")), "w\n").unwrap();
    fs::write(root.join(format!("channels/general/2026-12-11.{DEV}.jsonl")), "a\n").unwrap();
    fs::write(root.join(format!("channels/general/2026-12-11.{other}.jsonl")), "b\n").unwrap();
    fs::write(root.join(format!("files/{}.png", "c".repeat(64))), "img").unwrap();
    // Half moved before: the new file already has a line.
    fs::create_dir_all(root.join("atrium-data/workspace")).unwrap();
    fs::write(root.join(format!("atrium-data/workspace/{DEV}.jsonl")), "w0\n").unwrap();
    assert_eq!(migrate_own(root, DEV), 3);
    assert_eq!(fs::read_to_string(root.join(format!("atrium-data/workspace/{DEV}.jsonl"))).unwrap(), "w0\nw\n");
    assert!(root.join(format!("atrium-data/channels/general/2026-12-11.{DEV}.jsonl")).is_file());
    assert!(root.join(format!("atrium-data/files/{}.png", "c".repeat(64))).is_file());
    // Another computer's history stays until that computer moves it.
    assert!(root.join(format!("channels/general/2026-12-11.{other}.jsonl")).is_file());
    assert!(!root.join("workspace").exists() && !root.join("files").exists());
    // Both places are read.
    assert_eq!(read_history(root).len(), 3);
}
