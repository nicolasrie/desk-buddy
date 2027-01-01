import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type UIEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Updater } from "./components/Updater";
import { FirmwareUpdater } from "./components/FirmwareUpdater";
import { DeskFace } from "./components/DeskFace";
import { DeskClock } from "./components/DeskClock";
import { DeskFish } from "./components/DeskFish";
import { DeskFire } from "./components/DeskFire";
import { MODES, ModeSwitch, type Mode } from "./components/ModeSwitch";
import { SettingsPage } from "./components/SettingsPage";
import { useTime } from "./useTime";
import { formatClock, useClockSettings } from "./clockSettings";
import { useSmoothScroll } from "./useSmoothScroll";
import "./App.css";

const REPO_URL = "https://github.com/nicolasrie/desk-buddy";

const PLACEHOLDERS = ["Action two", "Action three", "Action four", "Action five", "Action six"];

const SEARCH_MS = 60_000;
const RETRY_MS = 2_000;
const SHAKE_POLL_MS = 200;
const SHAKE_MS = 800; // same length as the animation on the device

function App() {
  const [lifted, setLifted] = useState(false);

  const [status, setStatus] = useState<"searching" | "connected" | "notfound">("searching");
  const [round, setRound] = useState(0); // bumped by "Try again"
  const connected = status === "connected";
  const scroller = useRef<HTMLDivElement>(null);
  useSmoothScroll(scroller, connected);

  const [mode, setMode] = useState<Mode>(() => MODES.find((m) => m === localStorage.getItem("mode")) ?? "face");
  const now = useTime();
  const [settings, setSettings] = useClockSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const clock = formatClock(now, settings);
  const clockLine = `${clock.time}|${clock.period}|${clock.date}`;

  useEffect(() => localStorage.setItem("mode", mode), [mode]);

  // Mirror the mode to the device. Repeats every second, so a rebooted board catches up.
  useEffect(() => {
    if (!connected) return;
    const line = mode === "clock" ? `CLOCK ${clockLine}` : mode.toUpperCase();
    invoke("set_display", { line }).catch(console.error);
  }, [connected, mode, clockLine, now]);

  // Asks the device about shaking while the face is shown.
  const [shaken, setShaken] = useState(false);
  useEffect(() => {
    if (!connected || mode !== "face") return;
    let timer: number | undefined;
    let shakeEnd: number | undefined;
    let active = true;
    async function poll() {
      const hit = await invoke<boolean>("poll_shake").catch(() => false);
      if (!active) return;
      if (hit) {
        setShaken(true);
        shakeEnd = window.setTimeout(() => setShaken(false), SHAKE_MS);
      }
      timer = window.setTimeout(poll, SHAKE_POLL_MS);
    }
    poll();
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(shakeEnd);
      setShaken(false);
    };
  }, [connected, mode]);

  // Check 2 s after each answer. Give up after 1 minute without a Deskbuddy.
  useEffect(() => {
    let timer: number | undefined;
    let active = true;
    let deadline = Date.now() + SEARCH_MS;
    async function check() {
      const found = await invoke<boolean>("find_buddy").catch(() => false);
      if (!active) return;
      if (found) {
        deadline = Date.now() + SEARCH_MS; // a lost connection gets a full minute again
        setStatus("connected");
      } else {
        setLifted(false);
        setSettingsOpen(false);
        if (Date.now() >= deadline) {
          setStatus("notfound");
          return;
        }
        setStatus("searching");
      }
      timer = window.setTimeout(check, RETRY_MS);
    }
    check();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [round]);

  function retry() {
    setStatus("searching");
    setRound((n) => n + 1);
  }

  // Moves the glass highlight to the pointer.
  function handlePointer(e: PointerEvent) {
    const el = (e.target as Element).closest<HTMLElement>(".shine");
    if (!el) return;
    const box = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - box.left}px`);
    el.style.setProperty("--my", `${e.clientY - box.top}px`);
  }

  // The sheet only scrolls its own content once it covers half of the face.
  function handleScroll(e: UIEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    const el = e.currentTarget;
    const range = el.scrollHeight - el.clientHeight;
    el.style.setProperty("--p", String(range > 0 ? el.scrollTop / range : 0));
    setLifted(el.scrollTop >= range - 2);
  }

  if (!connected) {
    return (
      <main className="dashboard offline" onPointerMove={handlePointer}>
        <header className="topbar floating">
          <Updater />
        </header>
        <div className="offline-face">
          <DeskFace key="offline" sad={status === "notfound"} searching={status === "searching"} />
        </div>
        <h1 role="status">
          {status === "searching" ? "Looking for your Deskbuddy…" : "No Deskbuddy could be found."}
        </h1>
        <p className="hint">
          {status === "searching" ? "This can take up to a minute." : "Connect it with a USB cable, then try again."}
        </p>
        {status === "notfound" && (
          <button className="retry glass shine" type="button" onClick={retry}>
            Try again
          </button>
        )}
      </main>
    );
  }

  return (
    <main className="dashboard" onPointerMove={handlePointer}>
      <header className="topbar" inert={settingsOpen}>
        <Updater />
        <FirmwareUpdater />
        {/* hidden by CSS while an update is shown */}
        <span className="pill connected" role="status">
          <span className="dot" />
          Connected
        </span>
        <button className="icon-button gear glass shine" type="button" aria-label="Settings"
          aria-expanded={settingsOpen} onClick={() => setSettingsOpen((open) => !open)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </header>

      <div ref={scroller} className="scroller" inert={settingsOpen} onScroll={handleScroll}>
        <section className="stage">
          {mode === "clock" ? <DeskClock {...clock} /> : mode === "fish" ? <DeskFish /> : mode === "fire" ? <DeskFire /> : <DeskFace shaken={shaken} />}
        </section>

        <section className={`sheet${lifted ? " lifted" : ""}`} aria-label="Controls">
          <div className="grid">
            <ModeSwitch mode={mode} onChange={setMode} />
            {PLACEHOLDERS.map((label, i) => (
              <button key={label} className="tile shine" type="button" style={{ "--i": i + 1 } as CSSProperties}>
                <strong>{label}</strong>
                <span>Coming soon</span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <button className="github glass shine" type="button" inert={settingsOpen} onClick={() => openUrl(REPO_URL).catch(console.error)}>
        <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
        </svg>
        GitHub
      </button>

      {settingsOpen && (
        <SettingsPage settings={settings} now={now} onChange={setSettings} onClose={closeSettings} />
      )}
    </main>
  );
}

export default App;