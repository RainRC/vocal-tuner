import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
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
    <main className="stage">
      <section className="card">
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-name">VocalTuner</span>
          </div>
          <span className={`badge${listening ? " badge--live" : ""}`}>
            {listening ? "Demo 3 · live mic" : "Demo 3 · mic idle"}
          </span>
        </header>

        <div className="controls">
          <label className="device-select">
            <span className="sr-only">Input device</span>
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
          </label>
          <button
            type="button"
            className={`start-button${listening ? " start-button--stop" : ""}`}
            onClick={toggleListening}
            disabled={busy || devices.length === 0}
          >
            {busy ? "Working…" : listening ? "Stop" : "Start listening"}
          </button>
        </div>

        <div className="overlay-actions">
          <button
            type="button"
            className="ghost-button"
            onClick={() => void runOverlayCommand("toggle_overlay")}
            title="Ctrl+Alt+O"
          >
            Overlay
          </button>
          <button
            type="button"
            className="ghost-button"
            onClick={() => void runOverlayCommand("toggle_overlay_click_through")}
            title="Ctrl+Alt+C"
          >
            Click-through
          </button>
        </div>

        <div className="settings-row">
          <label className="a4-setting">
            <span className="setting-label">A4</span>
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
            <span className="setting-unit">Hz</span>
          </label>
          <button
            type="button"
            className="ghost-button"
            onClick={() => void commitA4(440)}
          >
            Reset
          </button>
        </div>

        <div className="tuner">
          <div className="note-row">
            <span
              className={`note${hasPitch ? "" : " note--idle"}`}
              aria-live="polite"
            >
              {note}
            </span>
            <div className="frequency">
              <span className="frequency-value">{frequency}</span>
              <span className="frequency-unit">Hz</span>
            </div>
          </div>

          <div className="cents-row">
            <span
              className={`cents-value${
                hasPitch
                  ? inTune
                    ? " cents-value--in-tune"
                    : ""
                  : " cents-value--idle"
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
        </div>

        <PitchHistory values={history} />

        <footer className="footer">
          <span className={`footer-status${error ? " footer-status--error" : ""}`}>
            {status}
            {listening && sampleRateLabel ? ` · ${sampleRateLabel}` : ""}
          </span>
          <span className="license">GPLv3</span>
        </footer>
      </section>
    </main>
  );
}

function Overlay() {
  const [pitch, setPitch] = useState<PitchEvent | null>(null);

  useEffect(() => {
    let unlisten: UnlistenFn | undefined;
    let cancelled = false;

    const setup = async () => {
      try {
        const listener = await listen<PitchEvent>("pitch", (event) =>
          setPitch(event.payload),
        );
        if (cancelled) {
          listener();
        } else {
          unlisten = listener;
        }
      } catch {
        // The overlay is decorative; the main window reports audio errors.
      }
    };

    void setup();

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  const centsValue = pitch?.cents ?? null;
  const hasPitch = pitch?.note != null && centsValue != null;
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
            <span className="brand-mark" aria-hidden="true" />
            <span className="overlay-brand-name">VocalTuner</span>
          </div>
          <div className="overlay-cents-wrap">
            <span
              className={`overlay-cents${hasPitch ? "" : " overlay-cents--idle"}`}
            >
              {cents}
            </span>
            <span className="overlay-cents-unit">cents</span>
          </div>
        </header>

        <div className="overlay-main">
          <span
            className={`overlay-note${hasPitch ? "" : " overlay-note--idle"}`}
            aria-live="polite"
          >
            {note}
          </span>
          <span className="overlay-frequency">{frequency}</span>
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

function PitchHistory({ values }: { values: number[] }) {
  const width = 400;
  const height = 44;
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
    <div className="history" aria-hidden="true">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <line x1="0" y1={mid} x2={width} y2={mid} className="history-mid" />
        {path ? <path d={path} className="history-line" /> : null}
      </svg>
    </div>
  );
}

function useAnimatedNeedle(targetCents: number | null, active: boolean) {
  const ref = useRef<HTMLSpanElement>(null);
  const targetRef = useRef<number | null>(null);
  const displayedRef = useRef(50);

  useEffect(() => {
    targetRef.current = targetCents;
  }, [targetCents]);

  useEffect(() => {
    const needle = ref.current;
    if (!needle) {
      return;
    }

    if (!active) {
      displayedRef.current = 50;
      needle.style.left = "50%";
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
  }, [active]);

  return ref;
}

function formatCents(value: number) {
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}

export default App;
