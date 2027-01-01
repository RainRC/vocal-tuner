mod audio;
mod overlay;
mod pitch;
mod settings;

use audio::{AudioState, list_input_devices, start_capture, stop_capture};
use overlay::{OverlayState, toggle_overlay, toggle_overlay_click_through};
use settings::{
    A4State, OverlayHistoryState, get_a4, get_overlay_history, set_a4, set_overlay_history,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AudioState::default())
        .manage(OverlayState::default())
        .manage(A4State::default())
        .manage(OverlayHistoryState::default())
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
            toggle_overlay_click_through,
            get_a4,
            set_a4,
            get_overlay_history,
            set_overlay_history
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
