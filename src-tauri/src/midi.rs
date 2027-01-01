use midir::{MidiOutput, MidiOutputConnection};
use serde::Serialize;
use std::sync::Mutex;
use tauri::State;

const PITCH_BEND_CENTER: u16 = 8192;

#[derive(Clone, Serialize)]
pub struct MidiStatus {
    pub connected: bool,
    pub port: Option<String>,
    pub channel: u8,
    pub velocity: u8,
    pub bend_range: f32,
}

pub struct MidiState {
    inner: Mutex<MidiInner>,
}

struct MidiInner {
    connection: Option<MidiOutputConnection>,
    port: Option<String>,
    channel: u8,
    velocity: u8,
    bend_range: f32,
    last_note: Option<u8>,
    last_bend: u16,
}

impl Default for MidiState {
    fn default() -> Self {
        Self {
            inner: Mutex::new(MidiInner::default()),
        }
    }
}

impl Default for MidiInner {
    fn default() -> Self {
        Self {
            connection: None,
            port: None,
            channel: 1,
            velocity: 100,
            bend_range: 2.0,
            last_note: None,
            last_bend: PITCH_BEND_CENTER,
        }
    }
}

impl MidiState {
    /// Called from the pitch-analysis thread. MIDI is best-effort; send errors
    /// are ignored and never stop pitch analysis.
    pub fn send_pitch(&self, note: Option<f32>, cents: Option<f32>) {
        let Ok(mut inner) = self.inner.lock() else {
            return;
        };
        inner.send_pitch(note, cents);
    }
}

impl MidiInner {
    fn status(&self) -> MidiStatus {
        MidiStatus {
            connected: self.connection.is_some(),
            port: self.port.clone(),
            channel: self.channel,
            velocity: self.velocity,
            bend_range: self.bend_range,
        }
    }

    fn disconnect(&mut self) {
        if self.connection.is_some() {
            if let Some(note) = self.last_note.take() {
                self.send_note_off(note);
            }
            self.send_pitch_bend(PITCH_BEND_CENTER);
            self.last_bend = PITCH_BEND_CENTER;
        }
        self.connection = None;
        self.port = None;
        self.last_note = None;
    }

    fn send_raw(&mut self, message: &[u8]) -> bool {
        self.connection
            .as_mut()
            .map(|connection| connection.send(message).is_ok())
            .unwrap_or(false)
    }

    fn send_note_on(&mut self, note: u8) {
        let message = note_on_message(self.channel, note, self.velocity);
        let _ = self.send_raw(&message);
    }

    fn send_note_off(&mut self, note: u8) {
        let message = note_off_message(self.channel, note);
        let _ = self.send_raw(&message);
    }

    fn send_pitch_bend(&mut self, value: u16) {
        let message = pitch_bend_message(self.channel, value);
        let _ = self.send_raw(&message);
    }

    fn send_pitch(&mut self, note: Option<f32>, cents: Option<f32>) {
        if self.connection.is_none() {
            return;
        }

        let note = note.and_then(note_to_midi);
        match note {
            Some(note) => {
                if self.last_note != Some(note) {
                    if let Some(previous) = self.last_note.take() {
                        self.send_note_off(previous);
                    }

                    let bend = cents_to_bend(cents.unwrap_or(0.0), self.bend_range);
                    self.send_pitch_bend(bend);
                    self.last_bend = bend;
                    self.send_note_on(note);
                    self.last_note = Some(note);
                } else if let Some(cents) = cents {
                    let bend = cents_to_bend(cents, self.bend_range);
                    if bend != self.last_bend {
                        self.send_pitch_bend(bend);
                        self.last_bend = bend;
                    }
                }
            }
            None => {
                if let Some(previous) = self.last_note.take() {
                    self.send_note_off(previous);
                }
                if self.last_bend != PITCH_BEND_CENTER {
                    self.send_pitch_bend(PITCH_BEND_CENTER);
                    self.last_bend = PITCH_BEND_CENTER;
                }
            }
        }
    }
}

impl Drop for MidiInner {
    fn drop(&mut self) {
        if let Some(note) = self.last_note.take() {
            self.send_note_off(note);
        }
        self.send_pitch_bend(PITCH_BEND_CENTER);
    }
}

#[tauri::command]
pub fn list_midi_outputs() -> Result<Vec<String>, String> {
    let output = MidiOutput::new("VocalTuner").map_err(|error| error.to_string())?;
    let mut names: Vec<String> = output
        .ports()
        .iter()
        .filter_map(|port| output.port_name(port).ok())
        .collect();
    names.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));
    names.dedup();
    Ok(names)
}

#[tauri::command]
pub fn connect_midi(
    state: State<'_, MidiState>,
    port: String,
    channel: u8,
    velocity: u8,
    bend_range: f32,
) -> Result<MidiStatus, String> {
    let mut inner = state
        .inner
        .lock()
        .map_err(|_| "MIDI state is unavailable".to_string())?;
    inner.disconnect();

    let output = MidiOutput::new("VocalTuner").map_err(|error| error.to_string())?;
    let ports = output.ports();
    let selected = ports
        .iter()
        .find(|candidate| output.port_name(candidate).ok().as_deref() == Some(port.as_str()))
        .cloned()
        .ok_or_else(|| format!("MIDI output '{port}' was not found"))?;

    let connection = output
        .connect(&selected, "VocalTuner")
        .map_err(|error| error.to_string())?;

    inner.connection = Some(connection);
    inner.port = Some(port);
    inner.channel = channel.clamp(1, 16);
    inner.velocity = velocity.clamp(1, 127);
    inner.bend_range = if bend_range.is_finite() {
        bend_range.clamp(1.0, 12.0)
    } else {
        2.0
    };
    inner.last_note = None;
    inner.last_bend = PITCH_BEND_CENTER;
    inner.send_pitch_bend(PITCH_BEND_CENTER);

    Ok(inner.status())
}

#[tauri::command]
pub fn disconnect_midi(state: State<'_, MidiState>) -> Result<MidiStatus, String> {
    let mut inner = state
        .inner
        .lock()
        .map_err(|_| "MIDI state is unavailable".to_string())?;
    inner.disconnect();
    Ok(inner.status())
}

#[tauri::command]
pub fn get_midi_status(state: State<'_, MidiState>) -> MidiStatus {
    state
        .inner
        .lock()
        .map(|inner| inner.status())
        .unwrap_or(MidiStatus {
            connected: false,
            port: None,
            channel: 1,
            velocity: 100,
            bend_range: 2.0,
        })
}

fn note_to_midi(note: f32) -> Option<u8> {
    if !note.is_finite() {
        return None;
    }
    let rounded = note.round() as i32;
    if (0..=127).contains(&rounded) {
        Some(rounded as u8)
    } else {
        None
    }
}

fn cents_to_bend(cents: f32, bend_range_semitones: f32) -> u16 {
    if !cents.is_finite() {
        return PITCH_BEND_CENTER;
    }
    let range_cents = (bend_range_semitones * 100.0).max(1.0);
    let normalized = (cents / range_cents).clamp(-1.0, 1.0);
    let value = PITCH_BEND_CENTER as f32 + normalized * 8192.0;
    value.round().clamp(0.0, 16383.0) as u16
}

fn note_on_message(channel: u8, note: u8, velocity: u8) -> [u8; 3] {
    [0x90 | (channel - 1), note, velocity]
}

fn note_off_message(channel: u8, note: u8) -> [u8; 3] {
    [0x80 | (channel - 1), note, 0]
}

fn pitch_bend_message(channel: u8, value: u16) -> [u8; 3] {
    [
        0xe0 | (channel - 1),
        (value & 0x7f) as u8,
        ((value >> 7) & 0x7f) as u8,
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn notes_are_rounded_and_clamped() {
        assert_eq!(note_to_midi(64.0), Some(64));
        assert_eq!(note_to_midi(64.4), Some(64));
        assert_eq!(note_to_midi(127.4), Some(127));
        assert_eq!(note_to_midi(127.6), None);
        assert_eq!(note_to_midi(-0.6), None);
        assert_eq!(note_to_midi(f32::NAN), None);
    }

    #[test]
    fn pitch_bend_maps_cents_to_14_bit() {
        assert_eq!(cents_to_bend(0.0, 2.0), PITCH_BEND_CENTER);
        assert_eq!(cents_to_bend(100.0, 2.0), 12288);
        assert_eq!(cents_to_bend(-50.0, 2.0), 6144);
        assert_eq!(cents_to_bend(300.0, 2.0), 16383);
        assert_eq!(cents_to_bend(-300.0, 2.0), 0);
        assert_eq!(cents_to_bend(f32::NAN, 2.0), PITCH_BEND_CENTER);
    }

    #[test]
    fn midi_messages_use_the_selected_channel() {
        assert_eq!(note_on_message(1, 64, 100), [0x90, 64, 100]);
        assert_eq!(note_off_message(1, 64), [0x80, 64, 0]);
        assert_eq!(pitch_bend_message(1, PITCH_BEND_CENTER), [0xe0, 0, 64]);
        assert_eq!(note_on_message(16, 60, 1), [0x9f, 60, 1]);
        assert_eq!(pitch_bend_message(16, 16383), [0xef, 127, 127]);
    }
}
