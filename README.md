# VocalTuner

[![build](https://github.com/RainRC/vocal-tuner/actions/workflows/build.yml/badge.svg)](https://github.com/RainRC/vocal-tuner/actions/workflows/build.yml)

Real-time vocal pitch monitor for Windows 11: microphone → pitch detection →
note and cents overlay, with MIDI output to a DAW planned.

**Status:** Demo 5 — MIDI output to a virtual port (loopMIDI), with Note On/Off
and Pitch Bend derived from the detected pitch and cents deviation.

**Demo 0 installer:** [v0.1.0-demo0](https://github.com/RainRC/vocal-tuner/releases/tag/v0.1.0-demo0)

**Demo 1 installer:** [v0.2.1-demo1](https://github.com/RainRC/vocal-tuner/releases/tag/v0.2.1-demo1)

**Demo 2 installer:** [v0.3.0-demo2](https://github.com/RainRC/vocal-tuner/releases/tag/v0.3.0-demo2)

**Demo 3 installer:** [v0.4.0-demo3](https://github.com/RainRC/vocal-tuner/releases/tag/v0.4.0-demo3)

**Demo 4 installer:** [v0.5.0-demo4](https://github.com/RainRC/vocal-tuner/releases/tag/v0.5.0-demo4)

**Demo 5 installer:** [v0.6.0-demo5](https://github.com/RainRC/vocal-tuner/releases/tag/v0.6.0-demo5)

## Demo 5 features

- MIDI output section in the sidebar:
  - enable/disable MIDI output
  - select a MIDI output port (loopMIDI or any WinMM MIDI output)
  - refresh port list
- Sends MIDI Note On / Note Off and 14-bit Pitch Bend
  - channel 1, velocity 100, pitch bend range ±2 semitones (current defaults)
  - note off on silence, capture stop, and disconnect
- Uses the same A4 calibration and median-smoothed pitch as the UI
- MIDI is best-effort; send errors are ignored and never stop pitch analysis
- Pure MIDI mapping helpers have unit tests (9 Rust tests total)

### FL Studio setup

1. Install [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html) and
   create a port (for example `loopMIDI Port`).
2. In VocalTuner, open the **MIDI** section, enable **MIDI output**, select the
   loopMIDI port, and wait for the connected hint.
3. In FL Studio, open **Options → MIDI Settings**, enable the same loopMIDI
   port as an input, and assign it to the target instrument/channel.
4. Set the instrument's pitch bend range to **±2 semitones** to match the
   current VocalTuner default.

MIDI output uses the Windows WinMM MIDI API through `midir`. It does not require
Windows MIDI Services.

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
5. Demo 4 — native-style redesign, system appearance, overlay pitch history (done)
6. Demo 5 — MIDI output via loopMIDI to FL Studio (current)
7. Later — configurable MIDI channel/velocity/bend range and a dedicated settings window

## License

Copyright (C) 2027 VocalTuner contributors.

[GPL-3.0-only](LICENSE).
