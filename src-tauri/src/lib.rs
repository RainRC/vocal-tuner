mod audio;
mod overlay;
mod pitch;

use audio::{AudioState, list_input_devices, start_capture, stop_capture};
use overlay::{OverlayState, toggle_overlay, toggle_overlay_click_through};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AudioState::default())
        .manage(OverlayState::default())
        .setup(|app| {
            overlay::setup_tray(app)?;
            overlay::setup_shortcuts(app)?;
            overlay::position_overlay(app);
            Ok(())
        })
        .on_window_event(|window, event| {
            overlay::handle_window_event(window, event);
        })
        .invoke_handler(tauri::generate_handler![
            list_input_devices,
            start_capture,
            stop_capture,
            toggle_overlay,
            toggle_overlay_click_through
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
