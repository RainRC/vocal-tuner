import { useEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import {
  AudioWaveform,
  Cable,
  History,
  Keyboard,
  Layers,
  Mic,
  MousePointer2,
  Play,
  RotateCw,
  SlidersHorizontal,
  Square,
} from "lucide-react";
import { isOverlayWindow } from "./window";
import "./App.css";

type InputDevice = {
  id: string;
  name: string;
};

type InputDevices = {
  devices: InputDevice[];
  default_device: string | null;
};

type CaptureInfo = {
  device: string;
  sample_rate: number;
  channels: number;
};

type MidiStatus = {
  connected: boolean;
  port: string | null;
  channel: number;
  velocity: number;
  bend_range: number;
};

type PitchEvent = {
  frequency: number | null;
  midi: number | null;
  note: string | null;
  cents: number | null;
  confidence: number;
  rms: number;
  sample_rate: number;
};

function App() {
  return isOverlayWindow ? <Overlay /> : <MainWindow />;
}

function MainWindow() {
  const [devices, setDevices] = useState<InputDevice[]>([]);
  const [device, setDevice] = useState("");
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pitch, setPitch] = useState<PitchEvent | null>(null);
  const [captureInfo, setCaptureInfo] = useState<CaptureInfo | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const [a4, setA4] = useState(440);
  const [a4Input, setA4Input] = useState("440.0");
  const [showOverlayHistory, setShowOverlayHistory] = useState(true);
  const [midiPorts, setMidiPorts] = useState<string[]>([]);
  const [midiPort, setMidiPort] = useState("");
  const [midiConnected, setMidiConnected] = useState(false);
  const [midiBusy, setMidiBusy] = useState(false);
  const [midiError, setMidiError] = useState<string | null>(null);

  useEffect(() => {
    let unlistenPitch: UnlistenFn | undefined;
    let unlistenError: UnlistenFn | undefined;
    let cancelled = false;

    const setup = async () => {
      try {
        const [deviceList, pitchListener, errorListener] = await Promise.all([
          invoke<InputDevices>("list_input_devices"),
          listen<PitchEvent>("pitch", (event) => {
            setPitch(event.payload);
            setHistory((previous) => {
              const value = event.payload.cents;
              return [...previous, value == null ? Number.NaN : value].slice(-160);
            });
          }),
          listen<string>("audio-error", (event) => setError(event.payload)),
        ]);

        if (cancelled) {
          pitchListener();
          errorListener();
          return;
        }

        unlistenPitch = pitchListener;
        unlistenError = errorListener;
        setDevices(deviceList.devices);

        const preferred =
          deviceList.default_device &&
          deviceList.devices.some((item) => item.id === deviceList.default_device)
            ? deviceList.default_device
            : deviceList.devices[0]?.id ?? "";
        setDevice(preferred);

        if (deviceList.devices.length === 0) {
          setError("No microphone was found.");
        }
      } catch (reason) {
        if (!cancelled) {
          setError(String(reason));
        }
      }
    };

    void setup();

    return () => {
      cancelled = true;
      unlistenPitch?.();
      unlistenError?.();
      void invoke("stop_capture").catch(() => {});
    };
  }, []);

  useEffect(() => {
    const saved = Number(localStorage.getItem("vocal-tuner-a4"));
    const hasSaved = Number.isFinite(saved) && saved >= 400 && saved <= 480;

    const load = async () => {
      try {
        const value = hasSaved ? saved : await invoke<number>("get_a4");
        if (hasSaved) {
          await invoke("set_a4", { a4: value });
        }
        setA4(value);
        setA4Input(value.toFixed(1));
      } catch (reason) {
        setError(String(reason));
      }
    };

    void load();
  }, []);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const [ports, status] = await Promise.all([
          invoke<string[]>("list_midi_outputs"),
          invoke<MidiStatus>("get_midi_status"),
        ]);
        if (cancelled) {
          return;
        }
        setMidiPorts(ports);
        const preferred =
          ports.find((name) => /loopmidi/i.test(name)) ?? ports[0] ?? "";
        setMidiPort(status.connected && status.port ? status.port : preferred);
        setMidiConnected(status.connected);
      } catch (reason) {
        if (!cancelled) {
          setMidiError(String(reason));
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("vocal-tuner-overlay-history");
    const hasSaved = saved === "true" || saved === "false";

    const load = async () => {
      try {
        const value = hasSaved
          ? saved === "true"
          : await invoke<boolean>("get_overlay_history");
        if (hasSaved) {
          await invoke("set_overlay_history", { visible: value });
        }
        setShowOverlayHistory(value);
      } catch (reason) {
        setError(String(reason));
      }
    };

    void load();
  }, []);

  async function toggleListening() {
    setBusy(true);
    setError(null);

    try {
      if (listening) {
        await invoke("stop_capture");
        setListening(false);
        setPitch(null);
        setCaptureInfo(null);
        setHistory([]);
      } else {
        const info = await invoke<CaptureInfo>("start_capture", {
          device: device || null,
        });
        setCaptureInfo(info);
        setHistory([]);
        setListening(true);
      }
    } catch (reason) {
      setError(String(reason));
      setListening(false);
    } finally {
      setBusy(false);
    }
  }

  async function runOverlayCommand(
    command: "toggle_overlay" | "toggle_overlay_click_through",
  ) {
    setError(null);
    try {
      await invoke(command);
    } catch (reason) {
      setError(String(reason));
    }
  }

  async function commitA4(nextValue?: number) {
    const raw = nextValue ?? Number(a4Input);
    if (!Number.isFinite(raw)) {
      setA4Input(a4.toFixed(1));
      return;
    }

    const value = Math.min(480, Math.max(400, raw));
    setA4Input(value.toFixed(1));
    try {
      await invoke("set_a4", { a4: value });
      setA4(value);
      localStorage.setItem("vocal-tuner-a4", String(value));
    } catch (reason) {
      setError(String(reason));
    }
  }

  async function updateOverlayHistory(visible: boolean) {
    setShowOverlayHistory(visible);
    try {
      await invoke("set_overlay_history", { visible });
      localStorage.setItem("vocal-tuner-overlay-history", String(visible));
    } catch (reason) {
      setShowOverlayHistory(!visible);
      setError(String(reason));
    }
  }

  async function refreshMidiPorts() {
    setMidiError(null);
    try {
      const ports = await invoke<string[]>("list_midi_outputs");
      setMidiPorts(ports);
      if (!ports.includes(midiPort)) {
        setMidiPort(ports.find((name) => /loopmidi/i.test(name)) ?? ports[0] ?? "");
      }
    } catch (reason) {
      setMidiError(String(reason));
    }
  }

  async function setMidiEnabled(enabled: boolean) {
    if (enabled) {
      if (!midiPort) {
        setMidiError("Select a MIDI output port.");
        return;
      }

      setMidiBusy(true);
      setMidiError(null);
      try {
        const status = await invoke<MidiStatus>("connect_midi", {
          port: midiPort,
          channel: 1,
          velocity: 100,
          bendRange: 2.0,
        });
        setMidiConnected(status.connected);
        setMidiPort(status.port ?? midiPort);
      } catch (reason) {
        setMidiConnected(false);
        setMidiError(String(reason));
      } finally {
        setMidiBusy(false);
      }
    } else {
      setMidiBusy(true);
      setMidiError(null);
      try {
        const status = await invoke<MidiStatus>("disconnect_midi");
        setMidiConnected(status.connected);
      } catch (reason) {
        setMidiError(String(reason));
      } finally {
        setMidiBusy(false);
      }
    }
  }

  const centsValue = pitch?.cents ?? null;
  const hasPitch = pitch?.note != null && centsValue != null;
  const inTune = centsValue != null && Math.abs(centsValue) <= 5;
  const note = pitch?.note ?? "—";
  const frequency = pitch?.frequency != null ? pitch.frequency.toFixed(2) : "—";
  const cents = centsValue != null ? formatCents(centsValue) : "—";
  const status = error
    ? error
    : listening
      ? hasPitch
        ? "Tracking voice"
        : "Listening for voice…"
      : "Microphone idle";
  const sampleRateLabel = captureInfo
    ? `${(captureInfo.sample_rate / 1000).toFixed(1)} kHz`
    : null;
  const needleRef = useAnimatedNeedle(centsValue, listening);

  return (
    <div className="app-window">
      <aside className="sidebar">
        <header className="sidebar-header">
          <div className="app-icon" aria-hidden="true">
            <AudioWaveform size={18} strokeWidth={1.8} />
          </div>
          <div>
            <div className="app-name">VocalTuner</div>
            <div className="app-subtitle">Pitch monitor</div>
          </div>
        </header>

        <div className="sidebar-section">
          <SectionTitle icon={<Mic size={12} />}>Input</SectionTitle>
          <label className="field">
            <span className="field-label">Microphone</span>
            <span className="select-wrap">
              <select
                value={device}
                onChange={(event) => setDevice(event.target.value)}
                disabled={listening || busy || devices.length === 0}
                aria-label="Input device"
              >
                {devices.length === 0 ? (
                  <option value="">No microphone found</option>
                ) : (
                  devices.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))
                )}
              </select>
            </span>
          </label>
          <button
            type="button"
            className="primary-button"
            onClick={toggleListening}
            disabled={busy || devices.length === 0}
          >
            {listening ? (
              <Square size={13} strokeWidth={2} />
            ) : (
              <Play size={13} strokeWidth={2} />
            )}
            {busy ? "Working…" : listening ? "Stop listening" : "Start listening"}
          </button>
        </div>

        <div className="sidebar-section">
          <SectionTitle icon={<SlidersHorizontal size={12} />}>Tuning</SectionTitle>
          <label className="field-inline">
            <span className="field-inline-label">A4 reference</span>
            <span className="number-field">
              <input
                type="number"
                min="400"
                max="480"
                step="0.1"
                value={a4Input}
                onChange={(event) => setA4Input(event.target.value)}
                onBlur={() => void commitA4()}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.currentTarget.blur();
                  }
                }}
                aria-label="A4 reference frequency"
              />
              <span>Hz</span>
            </span>
          </label>
          <label className="switch-row">
            <span>History in overlay</span>
            <input
              type="checkbox"
              checked={showOverlayHistory}
              onChange={(event) => void updateOverlayHistory(event.target.checked)}
            />
            <span className="switch" aria-hidden="true" />
          </label>
        </div>

        <div className="sidebar-section">
          <SectionTitle icon={<Layers size={12} />}>Overlay</SectionTitle>
          <button
            type="button"
            className="secondary-button"
            onClick={() => void runOverlayCommand("toggle_overlay")}
            title="Ctrl+Alt+O"
          >
            <Layers size={13} />
            Toggle overlay
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => void runOverlayCommand("toggle_overlay_click_through")}
            title="Ctrl+Alt+C"
          >
            <MousePointer2 size={13} />
            Click-through
          </button>
        </div>

        <div className="sidebar-section">
          <SectionTitle icon={<Cable size={12} />}>MIDI</SectionTitle>
          <label className="switch-row">
            <span>MIDI output</span>
            <input
              type="checkbox"
              checked={midiConnected}
              disabled={midiBusy || (!midiConnected && midiPorts.length === 0)}
              onChange={(event) => void setMidiEnabled(event.target.checked)}
            />
            <span className="switch" aria-hidden="true" />
          </label>
          <div className="field">
            <div className="field-row">
              <span className="field-label">Output port</span>
              <button
                type="button"
                className="icon-button"
                onClick={() => void refreshMidiPorts()}
                disabled={midiConnected || midiBusy}
                title="Refresh MIDI outputs"
                aria-label="Refresh MIDI outputs"
              >
                <RotateCw size={12} />
              </button>
            </div>
            <span className="select-wrap">
              <select
                value={midiPort}
                onChange={(event) => setMidiPort(event.target.value)}
                disabled={midiConnected || midiBusy || midiPorts.length === 0}
                aria-label="MIDI output port"
              >
                {midiPorts.length === 0 ? (
                  <option value="">No MIDI outputs</option>
                ) : (
                  midiPorts.map((port) => (
                    <option key={port} value={port}>
                      {port}
                    </option>
                  ))
                )}
              </select>
            </span>
          </div>
          <div className={`midi-hint${midiError ? " midi-hint--error" : ""}`}>
            {midiBusy
              ? midiConnected
                ? "Disconnecting…"
                : "Connecting…"
              : midiError ??
                (midiConnected
                  ? "Channel 1 · Velocity 100 · Bend ±2 st"
                  : midiPorts.length === 0
                    ? "Start loopMIDI, then refresh."
                    : "Connect to send Note + Pitch Bend.")}
          </div>
        </div>

        <footer className="sidebar-footer">
          <div className="shortcut-hint">
            <Keyboard size={12} />
            <span>Ctrl+Alt+O · Ctrl+Alt+C · Ctrl+Alt+M</span>
          </div>
          <div className="license">GPLv3</div>
        </footer>
      </aside>

      <main className="content">
        <header className="content-header">
          <div>
            <h1>Tuner</h1>
            <p className={`content-subtitle${error ? " content-subtitle--error" : ""}`}>
              {status}
              {listening && sampleRateLabel ? ` · ${sampleRateLabel}` : ""}
            </p>
          </div>
          <span className="status" aria-live="polite">
            <span
              className={`status-dot${
                error ? " status-dot--error" : listening ? " status-dot--live" : ""
              }`}
            />
            {listening ? "Live" : "Idle"}
          </span>
        </header>

        <section className="tuner-panel" aria-label="Tuner">
          <div className="note-line">
            <span
              className={`note${hasPitch ? "" : " note--idle"}`}
              aria-live="polite"
            >
              {note}
            </span>
          </div>
          <div className="frequency">
            <span className="frequency-value">{frequency}</span>
            <span className="frequency-unit">Hz</span>
          </div>
          <div className="cents-line">
            <span
              className={`cents${
                hasPitch
                  ? inTune
                    ? " cents--in-tune"
                    : ""
                  : " cents--idle"
              }`}
            >
              {cents}
            </span>
            <span className="cents-unit">cents</span>
          </div>

          <div className="meter" aria-hidden="true">
            <div className="meter-track">
              <span className="meter-center" />
              <span
                ref={needleRef}
                className={`meter-needle${hasPitch ? "" : " meter-needle--idle"}`}
              />
            </div>
            <div className="meter-labels">
              <span>−50</span>
              <span>0</span>
              <span>+50</span>
            </div>
          </div>
        </section>

        <section className="history-panel" aria-label="Pitch history">
          <div className="history-title">
            <History size={13} />
            <span>Pitch history</span>
          </div>
          <div className="history">
            <PitchCurve values={history} height={96} />
          </div>
        </section>
      </main>
    </div>
  );
}

function Overlay() {
  const [pitch, setPitch] = useState<PitchEvent | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const [showHistory, setShowHistory] = useState(true);

  useEffect(() => {
    let unlistenPitch: UnlistenFn | undefined;
    let unlistenHistory: UnlistenFn | undefined;
    let cancelled = false;

    const setup = async () => {
      try {
        const [pitchListener, historyListener, visible] = await Promise.all([
          listen<PitchEvent>("pitch", (event) => {
            setPitch(event.payload);
            setHistory((previous) => {
              const value = event.payload.cents;
              return [...previous, value == null ? Number.NaN : value].slice(-160);
            });
          }),
          listen<boolean>("overlay-history-changed", (event) =>
            setShowHistory(event.payload),
          ),
          invoke<boolean>("get_overlay_history"),
        ]);

        if (cancelled) {
          pitchListener();
          historyListener();
          return;
        }

        unlistenPitch = pitchListener;
        unlistenHistory = historyListener;
        setShowHistory(visible);
      } catch {
        // The overlay is decorative; the main window reports audio errors.
      }
    };

    void setup();

    return () => {
      cancelled = true;
      unlistenPitch?.();
      unlistenHistory?.();
    };
  }, []);

  const centsValue = pitch?.cents ?? null;
  const hasPitch = pitch?.note != null && centsValue != null;
  const inTune = centsValue != null && Math.abs(centsValue) <= 5;
  const note = pitch?.note ?? "—";
  const cents = centsValue != null ? formatCents(centsValue) : "—";
  const frequency =
    pitch?.frequency != null ? `${pitch.frequency.toFixed(2)} Hz` : "— Hz";
  const needleRef = useAnimatedNeedle(centsValue, hasPitch);

  return (
    <main className="overlay-stage">
      <section className="overlay-card">
        <header className="overlay-top" data-tauri-drag-region>
          <div className="overlay-brand" data-tauri-drag-region>
            <span className="brand-mark" aria-hidden="true">
              <AudioWaveform size={12} strokeWidth={2} />
            </span>
            <span className="overlay-brand-name">VocalTuner</span>
          </div>
          <div className="overlay-readout">
            <div className="overlay-cents-wrap">
              <span
                className={`overlay-cents${
                  hasPitch
                    ? inTune
                      ? " overlay-cents--in-tune"
                      : ""
                    : " overlay-cents--idle"
                }`}
              >
                {cents}
              </span>
              <span className="overlay-cents-unit">cents</span>
            </div>
            <span className="overlay-frequency">{frequency}</span>
          </div>
        </header>

        <div className="overlay-plot">
          {showHistory ? (
            <PitchCurve values={history} height={112} className="overlay-curve" />
          ) : null}
          <span
            className={`overlay-note${hasPitch ? "" : " overlay-note--idle"}`}
            aria-live="polite"
          >
            {note}
          </span>
        </div>

        <div className="overlay-meter" aria-hidden="true">
          <div className="overlay-meter-track">
            <span className="overlay-meter-center" />
            <span
              ref={needleRef}
              className={`overlay-meter-needle${
                hasPitch ? "" : " overlay-meter-needle--idle"
              }`}
            />
          </div>
        </div>
      </section>
    </main>
  );
}

function SectionTitle({
  icon,
  children,
}: {
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="section-title">
      {icon}
      <span>{children}</span>
    </div>
  );
}

function PitchCurve({
  values,
  height,
  className,
}: {
  values: number[];
  height: number;
  className?: string;
}) {
  const width = 400;
  const mid = height / 2;
  const points = values.map((value, index) => {
    if (!Number.isFinite(value)) {
      return null;
    }
    const x = values.length <= 1 ? width : (index / (values.length - 1)) * width;
    const y = mid - (Math.max(-50, Math.min(50, value)) / 50) * (mid - 5);
    return { x, y };
  });

  let path = "";
  let penDown = false;
  for (const point of points) {
    if (!point) {
      penDown = false;
      continue;
    }
    path += `${penDown ? "L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)} `;
    penDown = true;
  }

  return (
    <svg
      className={`pitch-curve${className ? ` ${className}` : ""}`}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <line x1="0" y1={mid} x2={width} y2={mid} className="pitch-curve-mid" />
      {path ? <path d={path} className="pitch-curve-line" /> : null}
    </svg>
  );
}

function useAnimatedNeedle(targetCents: number | null, active: boolean) {
  const ref = useRef<HTMLSpanElement>(null);
  const targetRef = useRef<number | null>(null);
  const displayedRef = useRef(50);
  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    targetRef.current = targetCents;
    if (!reducedMotion) {
      return;
    }

    const needle = ref.current;
    if (!needle) {
      return;
    }

    const position =
      targetCents == null ? 50 : 50 + Math.max(-50, Math.min(50, targetCents));
    displayedRef.current = position;
    needle.style.left = `${position}%`;
  }, [targetCents, reducedMotion]);

  useEffect(() => {
    const needle = ref.current;
    if (!needle) {
      return;
    }

    if (!active || reducedMotion) {
      if (!active) {
        displayedRef.current = 50;
        needle.style.left = "50%";
      }
      return;
    }

    let frame = 0;
    let last = performance.now();

    const animate = (now: number) => {
      const elapsed = Math.min(64, now - last);
      last = now;
      const target = targetRef.current;
      const targetPosition =
        target == null ? 50 : 50 + Math.max(-50, Math.min(50, target));
      const alpha = 1 - Math.exp(-elapsed / 45);
      displayedRef.current += (targetPosition - displayedRef.current) * alpha;
      needle.style.left = `${displayedRef.current}%`;
      frame = requestAnimationFrame(animate);
    };

    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [active, reducedMotion]);

  return ref;
}

function formatCents(value: number) {
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}

export default App;
