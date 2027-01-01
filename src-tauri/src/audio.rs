use crate::midi::MidiState;
use crate::pitch::{build_event, detect_pitch};
use crate::settings::{A4Handle, A4State};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, Sample, SizedSample};
use ringbuf::traits::{Consumer, Producer, Split};
use ringbuf::{HeapCons, HeapProd, HeapRb};
use serde::Serialize;
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};

pub struct AudioState {
    capture: Mutex<Option<Capture>>,
}

impl Default for AudioState {
    fn default() -> Self {
        Self {
            capture: Mutex::new(None),
        }
    }
}

struct Capture {
    stream: cpal::Stream,
    stop: Arc<AtomicBool>,
}

#[derive(Serialize)]
pub struct InputDeviceInfo {
    pub id: String,
    pub name: String,
}

#[derive(Serialize)]
pub struct InputDevices {
    pub devices: Vec<InputDeviceInfo>,
    pub default_device: Option<String>,
}

#[derive(Serialize)]
pub struct CaptureInfo {
    pub device: String,
    pub sample_rate: u32,
    pub channels: u16,
}

#[tauri::command]
pub fn list_input_devices() -> Result<InputDevices, String> {
    let host = cpal::default_host();
    let mut devices = Vec::new();

    for device in host.input_devices().map_err(|error| error.to_string())? {
        let Ok(id) = device.id() else {
            continue;
        };
        devices.push(InputDeviceInfo {
            id: id.to_string(),
            name: device.to_string(),
        });
    }

    devices.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    devices.dedup_by(|a, b| a.id == b.id);

    let default_device = host
        .default_input_device()
        .and_then(|device| device.id().ok())
        .map(|id| id.to_string());

    Ok(InputDevices {
        devices,
        default_device,
    })
}

#[tauri::command]
pub fn start_capture(
    app: AppHandle,
    state: State<'_, AudioState>,
    device: Option<String>,
) -> Result<CaptureInfo, String> {
    {
        let mut guard = state
            .capture
            .lock()
            .map_err(|_| "Audio state is unavailable".to_string())?;
        if let Some(capture) = guard.take() {
            capture.stop.store(true, Ordering::Relaxed);
            drop(capture.stream);
        }
    }

    let _ = app.emit("pitch", build_event(None, 0.0, 0.0, 0, 440.0));
    if let Some(midi) = app.try_state::<MidiState>() {
        midi.send_pitch(None, None);
    }

    let host = cpal::default_host();
    let device = match device {
        Some(id) => {
            let parsed: cpal::DeviceId =
                id.parse().map_err(|error: cpal::Error| error.to_string())?;
            host.device_by_id(&parsed)
                .ok_or_else(|| "The selected input device is no longer available".to_string())?
        }
        None => host
            .default_input_device()
            .ok_or_else(|| "No input device is available".to_string())?,
    };

    let device_name = device.to_string();
    let supported = device
        .default_input_config()
        .map_err(|error| error.to_string())?;
    let sample_format = supported.sample_format();
    let channels = supported.channels() as usize;
    let sample_rate = supported.sample_rate();
    let config: cpal::StreamConfig = supported.into();

    if channels == 0 {
        return Err("The input device reported zero channels".to_string());
    }

    let capacity = (sample_rate as usize * 2).next_power_of_two().max(8192);
    let ring = HeapRb::<f32>::new(capacity);
    let (producer, consumer) = ring.split();

    let stream = match sample_format {
        cpal::SampleFormat::F32 => {
            build_input_stream::<f32>(&device, config, channels, producer, app.clone())
        }
        cpal::SampleFormat::I16 => {
            build_input_stream::<i16>(&device, config, channels, producer, app.clone())
        }
        cpal::SampleFormat::U16 => {
            build_input_stream::<u16>(&device, config, channels, producer, app.clone())
        }
        cpal::SampleFormat::I32 => {
            build_input_stream::<i32>(&device, config, channels, producer, app.clone())
        }
        cpal::SampleFormat::U32 => {
            build_input_stream::<u32>(&device, config, channels, producer, app.clone())
        }
        cpal::SampleFormat::F64 => {
            build_input_stream::<f64>(&device, config, channels, producer, app.clone())
        }
        cpal::SampleFormat::I8 => {
            build_input_stream::<i8>(&device, config, channels, producer, app.clone())
        }
        cpal::SampleFormat::U8 => {
            build_input_stream::<u8>(&device, config, channels, producer, app.clone())
        }
        other => Err(format!("Unsupported input sample format: {other:?}")),
    }?;

    stream.play().map_err(|error| error.to_string())?;

    let stop = Arc::new(AtomicBool::new(false));
    let stop_thread = stop.clone();
    let app_thread = app.clone();
    let a4 = app.state::<A4State>().handle();
    std::thread::Builder::new()
        .name("pitch-analysis".to_string())
        .spawn(move || analysis_loop(consumer, sample_rate, stop_thread, app_thread, a4))
        .map_err(|error| error.to_string())?;

    let mut guard = state
        .capture
        .lock()
        .map_err(|_| "Audio state is unavailable".to_string())?;
    *guard = Some(Capture { stream, stop });

    Ok(CaptureInfo {
        device: device_name,
        sample_rate,
        channels: channels as u16,
    })
}

#[tauri::command]
pub fn stop_capture(app: AppHandle, state: State<'_, AudioState>) -> Result<(), String> {
    let mut guard = state
        .capture
        .lock()
        .map_err(|_| "Audio state is unavailable".to_string())?;

    if let Some(capture) = guard.take() {
        capture.stop.store(true, Ordering::Relaxed);
        drop(capture.stream);
    }

    let _ = app.emit("pitch", build_event(None, 0.0, 0.0, 0, 440.0));
    if let Some(midi) = app.try_state::<MidiState>() {
        midi.send_pitch(None, None);
    }

    Ok(())
}

fn build_input_stream<T>(
    device: &cpal::Device,
    config: cpal::StreamConfig,
    channels: usize,
    mut producer: HeapProd<f32>,
    app: AppHandle,
) -> Result<cpal::Stream, String>
where
    T: SizedSample + Send + 'static,
    f32: FromSample<T>,
{
    let error_app = app.clone();
    let error_callback = move |error: cpal::Error| {
        eprintln!("audio stream error: {error}");
        let kind = error.kind();
        if !matches!(
            kind,
            cpal::ErrorKind::Xrun | cpal::ErrorKind::RealtimeDenied
        ) {
            let _ = error_app.emit("audio-error", error.to_string());
        }
    };

    device
        .build_input_stream(
            config,
            move |data: &[T], _: &cpal::InputCallbackInfo| {
                for frame in data.chunks(channels) {
                    let mut sum = 0.0f32;
                    for &sample in frame {
                        sum += f32::from_sample(sample);
                    }
                    let _ = producer.try_push(sum / channels as f32);
                }
            },
            error_callback,
            None,
        )
        .map_err(|error| error.to_string())
}

fn analysis_loop(
    mut consumer: HeapCons<f32>,
    sample_rate: u32,
    stop: Arc<AtomicBool>,
    app: AppHandle,
    a4: A4Handle,
) {
    let window = ((sample_rate as f32 * 0.043).round() as usize).clamp(1024, 2048);
    let hop = (window / 4).max(128);

    let mut buffer: Vec<f32> = Vec::with_capacity(window * 2);
    let mut recent: VecDeque<f32> = VecDeque::with_capacity(5);
    let mut last_emit: Option<Instant> = None;

    while !stop.load(Ordering::Relaxed) {
        let mut received = false;
        while let Some(sample) = consumer.try_pop() {
            buffer.push(sample);
            received = true;
        }

        if buffer.len() > window * 4 {
            let drain = buffer.len() - window;
            buffer.drain(..drain);
        }

        while buffer.len() >= window {
            let frame = &buffer[buffer.len() - window..];
            let result = detect_pitch(frame, sample_rate);

            if let Some(frequency) = result.frequency {
                recent.push_back(frequency);
                if recent.len() > 5 {
                    recent.pop_front();
                }
            } else {
                recent.clear();
            }

            let smoothed = median(&recent);
            let should_emit = last_emit
                .map(|last| last.elapsed() >= Duration::from_millis(16))
                .unwrap_or(true);

            if should_emit {
                let event = build_event(
                    smoothed,
                    result.confidence,
                    result.rms,
                    sample_rate,
                    a4.get(),
                );
                if let Some(midi) = app.try_state::<MidiState>() {
                    midi.send_pitch(event.midi, event.cents);
                }
                let _ = app.emit("pitch", event);
                last_emit = Some(Instant::now());
            }

            buffer.drain(..hop.min(buffer.len()));
        }

        if !received {
            std::thread::sleep(Duration::from_millis(2));
        }
    }
}

fn median(values: &VecDeque<f32>) -> Option<f32> {
    if values.is_empty() {
        return None;
    }

    let mut sorted: Vec<f32> = values.iter().copied().collect();
    sorted.sort_by(|a, b| a.total_cmp(b));
    Some(sorted[sorted.len() / 2])
}
