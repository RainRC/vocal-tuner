# VocalTuner

[![build](https://github.com/RainRC/vocal-tuner/actions/workflows/build.yml/badge.svg)](https://github.com/RainRC/vocal-tuner/actions/workflows/build.yml)

Real-time vocal pitch monitor for Windows 11: microphone → pitch detection →
note and cents overlay, with MIDI output to a DAW planned.

**Status:** Demo 0 — build pipeline check. The app currently shows a static
tuner UI; microphone capture and YIN pitch detection come in Demo 1. MIDI
output is intentionally deferred.

**Demo 0 installer:** [v0.1.0-demo0](https://github.com/RainRC/vocal-tuner/releases/tag/v0.1.0-demo0)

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

## Build

```powershell
npm run tauri build
```

GitHub Actions builds the Windows installer on every push and pull request.
See the **Actions** tab for downloadable artifacts.

## Roadmap

1. Demo 0 — Tauri shell and cloud build pipeline (current)
2. Demo 1 — microphone capture, YIN pitch detection, note + cents display
3. Demo 2 — transparent always-on-top overlay, tray icon, global hotkeys
4. Demo 3 — smoothing, calibration, pitch history, settings
5. Later — virtual MIDI output (loopMIDI / Windows MIDI Services) to FL Studio

## License

Copyright (C) 2027 VocalTuner contributors.

[GPL-3.0-only](LICENSE).
