use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use tauri::{AppHandle, Emitter, State};

pub struct A4State {
    a4: Arc<AtomicU32>,
}

impl Default for A4State {
    fn default() -> Self {
        Self {
            a4: Arc::new(AtomicU32::new(440.0f32.to_bits())),
        }
    }
}

impl A4State {
    pub fn handle(&self) -> A4Handle {
        A4Handle {
            a4: self.a4.clone(),
        }
    }
}

#[derive(Clone)]
pub struct A4Handle {
    a4: Arc<AtomicU32>,
}

impl A4Handle {
    pub fn get(&self) -> f32 {
        f32::from_bits(self.a4.load(Ordering::Relaxed))
    }
}

#[tauri::command]
pub fn get_a4(state: State<'_, A4State>) -> f32 {
    f32::from_bits(state.a4.load(Ordering::Relaxed))
}

#[tauri::command]
pub fn set_a4(app: AppHandle, state: State<'_, A4State>, a4: f32) -> Result<f32, String> {
    if !(400.0..=480.0).contains(&a4) {
        return Err("A4 must be between 400 and 480 Hz".to_string());
    }

    state.a4.store(a4.to_bits(), Ordering::Relaxed);
    let _ = app.emit("a4-changed", a4);
    Ok(a4)
}

pub struct OverlayHistoryState {
    visible: AtomicBool,
}

impl Default for OverlayHistoryState {
    fn default() -> Self {
        Self {
            visible: AtomicBool::new(true),
        }
    }
}

#[tauri::command]
pub fn get_overlay_history(state: State<'_, OverlayHistoryState>) -> bool {
    state.visible.load(Ordering::Relaxed)
}

#[tauri::command]
pub fn set_overlay_history(
    app: AppHandle,
    state: State<'_, OverlayHistoryState>,
    visible: bool,
) -> Result<bool, String> {
    state.visible.store(visible, Ordering::Relaxed);
    let _ = app.emit("overlay-history-changed", visible);
    Ok(visible)
}
