use tauri::{
    menu::{AboutMetadataBuilder, Menu, MenuItem, MenuItemBuilder, PredefinedMenuItem, Submenu},
    AppHandle, Emitter,
};

fn item(app: &AppHandle, id: &str, label: &str, accel: Option<&str>) -> tauri::Result<MenuItem<tauri::Wry>> {
    let mut b = MenuItemBuilder::with_id(id, label);
    if let Some(a) = accel {
        b = b.accelerator(a);
    }
    b.build(app)
}

pub fn build(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let about = AboutMetadataBuilder::new()
        .name(Some("Atrium"))
        .version(Some(env!("CARGO_PKG_VERSION")))
        .comments(Some("A calm place for a team to talk"))
        .build();
    let app_menu = Submenu::with_items(
        app,
        "Atrium",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("About Atrium"), Some(about))?,
            &PredefinedMenuItem::separator(app)?,
            &item(app, "atrium:check-updates", "Check for Updates…", None)?,
            &item(app, "atrium:settings", "Settings…", Some("CmdOrCtrl+,"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, None)?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, None)?,
        ],
    )?;
    let file_menu = Submenu::with_items(
        app,
        "File",
        true,
        &[
            &item(app, "atrium:new-channel", "New Channel…", Some("CmdOrCtrl+Shift+N"))?,
            &item(app, "atrium:new-dm", "New Direct Message…", Some("CmdOrCtrl+N"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::close_window(app, None)?,
        ],
    )?;
    let edit_menu = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &item(app, "atrium:search", "Search…", Some("CmdOrCtrl+F"))?,
        ],
    )?;
    let view_menu = Submenu::with_items(app, "View", true, &[
            &item(app, "atrium:jump", "Jump To…", Some("CmdOrCtrl+K"))?,
            &item(app, "atrium:catch-up", "Catch Up", Some("CmdOrCtrl+Shift+K"))?,
            &item(app, "atrium:saved", "Saved", Some("CmdOrCtrl+Shift+S"))?,
            &PredefinedMenuItem::fullscreen(app, None)?,
        ])?;
    let window_menu = Submenu::with_items(app, "Window", true, &[&PredefinedMenuItem::minimize(app, None)?, &PredefinedMenuItem::maximize(app, None)?])?;
    Menu::with_items(app, &[&app_menu, &file_menu, &edit_menu, &view_menu, &window_menu])
}

/// Menu commands go to the web side as "menu" events, without the prefix.
pub fn forward(app: &AppHandle, id: &str) {
    if let Some(cmd) = id.strip_prefix("atrium:") {
        crate::show_main(app); // it may be closed (hidden) on a Mac
        let _ = app.emit("menu", cmd.to_string());
    }
}
