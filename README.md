# VocalTuner

[![build](https://github.com/RainRC/vocal-tuner/actions/workflows/build.yml/badge.svg)](https://github.com/RainRC/vocal-tuner/actions/workflows/build.yml)

Real-time vocal pitch monitor for Windows 11: microphone → pitch detection →
note and cents overlay, with MIDI output to a DAW planned.

**Status:** Demo 4 — native-style sidebar layout, system appearance, overlay
pitch history curve, and a restrained Apple-inspired visual system. MIDI
output is still deferred.

**Demo 0 installer:** [v0.1.0-demo0](https://github.com/RainRC/vocal-tuner/releases/tag/v0.1.0-demo0)

**Demo 1 installer:** [v0.2.1-demo1](https://github.com/RainRC/vocal-tuner/releases/tag/v0.2.1-demo1)

**Demo 2 installer:** [v0.3.0-demo2](https://github.com/RainRC/vocal-tuner/releases/tag/v0.3.0-demo2)

**Demo 3 installer:** [v0.4.0-demo3](https://github.com/RainRC/vocal-tuner/releases/tag/v0.4.0-demo3)

**Demo 4 installer:** [v0.5.0-demo4](https://github.com/RainRC/vocal-tuner/releases/tag/v0.5.0-demo4)

## Demo 4 features

- Main window rebuilt as a native-style sidebar + detail layout; no floating
  rounded card on a background
- System appearance support (dark and light) with neutral surfaces and one
  interactive accent color
- Lucide icon set, system font stack, macOS-style switches, fields, and buttons
- Overlay pitch history curve:
  - centered on y = 0, passing behind the note character
  - horizontally aligned with the cents meter
  - visibility controlled from the main window ("History in overlay")
- Reduced-motion support for the needle animation
- Resizable main window with native title bar; overlay remains a transparent
  always-on-top panel

## Demo 3 features

- A4 reference calibration (400–480 Hz, default 440 Hz), persisted locally
- Pitch history strip in the main window
- Overlay transparency fix: removed `noRedirectionBitmap`, set the WebView2
  background to fully transparent, and removed the clipped outer shadow
- Continuous-curvature corners via CSS `corner-shape: squircle` (WebView2 159+)
- Main window height adjusted for the settings and history panels

## Demo 2 features

- Transparent, always-on-top, taskbar-free overlay window
- Overlay shows note, cents, frequency, and an animated needle
- Main window stays available for device selection and capture control
- System tray icon with toggle overlay / click-through / show main / quit
- Global hotkeys:
  - `Ctrl+Alt+O` — toggle overlay
  - `Ctrl+Alt+C` — toggle click-through
  - `Ctrl+Alt+M` — show/focus the main window
- Close-to-tray behavior: closing the main window hides it instead of quitting
- Overlay is draggable by its top bar; click-through is toggled from the tray,
  the main window, or the global hotkey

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
2. Demo 1 — microphone capture, YIN pitch detection, note + cents display (done)
3. Demo 2 — transparent always-on-top overlay, tray icon, global hotkeys (done)
4. Demo 3 — A4 calibration, pitch history, overlay visual fixes (done)
5. Demo 4 — native-style redesign, system appearance, overlay pitch history (current)
6. Demo 5 — virtual MIDI output (loopMIDI / Windows MIDI Services) to FL Studio

## License

Copyright (C) 2027 VocalTuner contributors.

[GPL-3.0-only](LICENSE).
