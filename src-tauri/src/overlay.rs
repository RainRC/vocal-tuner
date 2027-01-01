use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    AppHandle, Manager, PhysicalPosition, WebviewWindow,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};

pub struct OverlayState {
    click_through: AtomicBool,
}

impl Default for OverlayState {
    fn default() -> Self {
        Self {
            click_through: AtomicBool::new(false),
        }
    }
}

fn overlay_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.get_webview_window("overlay")
        .ok_or_else(|| "Overlay window is unavailable".to_string())
}

fn apply_click_through(app: &AppHandle, enabled: bool) -> Result<(), String> {
    let overlay = overlay_window(app)?;
    overlay
        .set_ignore_cursor_events(enabled)
        .map_err(|error| error.to_string())?;
    app.state::<OverlayState>()
        .click_through
        .store(enabled, Ordering::Relaxed);
    Ok(())
}

fn toggle_overlay_window(app: &AppHandle) -> Result<bool, String> {
    let overlay = overlay_window(app)?;
    let visible = overlay.is_visible().map_err(|error| error.to_string())?;

    if visible {
        overlay.hide().map_err(|error| error.to_string())?;
    } else {
        overlay.show().map_err(|error| error.to_string())?;
    }

    Ok(!visible)
}

fn toggle_click_through_state(app: &AppHandle) -> Result<bool, String> {
    let next = !app
        .state::<OverlayState>()
        .click_through
        .load(Ordering::Relaxed);
    apply_click_through(app, next)?;
    Ok(next)
}

fn show_main_window_impl(app: &AppHandle) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.unminimize();
        let _ = main.show();
        let _ = main.set_focus();
    }
}

#[tauri::command]
pub fn toggle_overlay(app: AppHandle) -> Result<bool, String> {
    toggle_overlay_window(&app)
}

#[tauri::command]
pub fn toggle_overlay_click_through(app: AppHandle) -> Result<bool, String> {
    toggle_click_through_state(&app)
}

pub fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let toggle_overlay_item =
        MenuItem::with_id(app, "toggle_overlay", "Toggle overlay", true, None::<&str>)?;
    let click_item = MenuItem::with_id(
        app,
        "toggle_click_through",
        "Toggle click-through",
        true,
        None::<&str>,
    )?;
    let main_item = MenuItem::with_id(app, "show_main", "Show main window", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[&toggle_overlay_item, &click_item, &main_item, &quit_item],
    )?;

    TrayIconBuilder::with_id("main-tray")
        .icon(app.default_window_icon().unwrap().clone())
        .tooltip("VocalTuner")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle_overlay" => {
                let _ = toggle_overlay_window(app);
            }
            "toggle_click_through" => {
                let _ = toggle_click_through_state(app);
            }
            "show_main" => show_main_window_impl(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window_impl(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}

pub fn setup_shortcuts(app: &tauri::App) -> tauri::Result<()> {
    #[cfg(desktop)]
    {
        use tauri_plugin_global_shortcut::{
            Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState,
        };

        let overlay_shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyO);
        let click_shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyC);
        let main_shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyM);

        let overlay_handler = overlay_shortcut.clone();
        let click_handler = click_shortcut.clone();
        let main_handler = main_shortcut.clone();

        app.handle().plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }

                    if shortcut == &overlay_handler {
                        let _ = toggle_overlay_window(app);
                    } else if shortcut == &click_handler {
                        let _ = toggle_click_through_state(app);
                    } else if shortcut == &main_handler {
                        show_main_window_impl(app);
                    }
                })
                .build(),
        )?;

        if let Err(error) = app.global_shortcut().register(overlay_shortcut) {
            eprintln!("failed to register Ctrl+Alt+O: {error}");
        }
        if let Err(error) = app.global_shortcut().register(click_shortcut) {
            eprintln!("failed to register Ctrl+Alt+C: {error}");
        }
        if let Err(error) = app.global_shortcut().register(main_shortcut) {
            eprintln!("failed to register Ctrl+Alt+M: {error}");
        }
    }

    Ok(())
}

pub fn position_overlay(app: &tauri::App) {
    if let Some(overlay) = app.get_webview_window("overlay") {
        let _ = overlay.set_background_color(Some(tauri::window::Color(0, 0, 0, 0)));
        if let Ok(Some(monitor)) = overlay.current_monitor() {
            let monitor_size = monitor.size();
            let monitor_position = monitor.position();
            let overlay_size = overlay.outer_size().ok();
            let width = overlay_size.map(|size| size.width as i32).unwrap_or(380);
            let margin = 24;
            let x = monitor_position.x + monitor_size.width as i32 - width - margin;
            let y = monitor_position.y + margin;
            let _ = overlay.set_position(PhysicalPosition::new(x, y));
        }
    }
}

pub fn handle_window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    if window.label() == "main" {
        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = window.hide();
        }
    }
}
