# VocalTuner

[![build](https://github.com/RainRC/vocal-tuner/actions/workflows/build.yml/badge.svg)](https://github.com/RainRC/vocal-tuner/actions/workflows/build.yml)

Real-time vocal pitch monitor for Windows 11: microphone → pitch detection →
note and cents overlay, with MIDI output to a DAW planned.

**Status:** Demo 1 — live microphone capture and YIN pitch detection. The
global overlay, tray icon, and MIDI output are not implemented yet.

**Demo 0 installer:** [v0.1.0-demo0](https://github.com/RainRC/vocal-tuner/releases/tag/v0.1.0-demo0)

**Demo 1 installer:** [v0.2.0-demo1](https://github.com/RainRC/vocal-tuner/releases/tag/v0.2.0-demo1)

## Demo 1 features

- Enumerate input devices and pick the microphone
- Start/stop WASAPI capture via `cpal`
- YIN pitch detection (60–1200 Hz)
- Live note name, frequency, and cents display
- 5-frame median smoothing, 60 Hz pitch events
- Needle interpolation via `requestAnimationFrame` (up to the display refresh rate)
- Sample-rate-aware analysis window (1024 samples at 8 kHz, 2048 at 44.1–96 kHz)
- Windows 11 x64, Tauri 2 + React

Not yet: global always-on-top overlay, MIDI output, A4 calibration, note
segmentation, pitch history.

## Tech stack

- Tauri 2 (Rust + WebView2)
- React 19 + TypeScript + Vite
- Target: Windows 11 x64

## Development

Prerequisites: Node 20+, Rust stable, MSVC Build Tools, WebView2 runtime.

```powershell
npm install
npm run tauri dev
```

Run the pitch tests:

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

## Build

```powershell
npm run tauri build
```

GitHub Actions builds the Windows installer on every push and pull request.
See the **Actions** tab for downloadable artifacts.

## Roadmap

1. Demo 0 — Tauri shell and cloud build pipeline (done)
2. Demo 1 — microphone capture, YIN pitch detection, note + cents display (current)
3. Demo 2 — transparent always-on-top overlay, tray icon, global hotkeys
4. Demo 3 — smoothing, calibration, pitch history, settings
5. Later — virtual MIDI output (loopMIDI / Windows MIDI Services) to FL Studio

## License

Copyright (C) 2027 VocalTuner contributors.

[GPL-3.0-only](LICENSE).
