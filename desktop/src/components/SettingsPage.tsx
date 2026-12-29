import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { DATE_FORMATS, formatDate, type ClockSettings } from "../clockSettings";
import { setAutoUpdate, useAutoUpdate } from "../updateSettings";

type Props = {
  settings: ClockSettings;
  now: Date;
  onChange: (settings: ClockSettings) => void;
  onClose: () => void;
};

export function SettingsPage({ settings, now, onChange, onClose }: Props) {
  const dashboardAuto = useAutoUpdate("dashboard");
  const firmwareAuto = useAutoUpdate("firmware");
  const set = (change: Partial<ClockSettings>) => onChange({ ...settings, ...change });
  const [appVersion, setAppVersion] = useState("…");
  const [firmwareVersion, setFirmwareVersion] = useState("…");

  useEffect(() => {
    getVersion().then(setAppVersion).catch(() => setAppVersion("unknown"));
    invoke<string>("firmware_version").then((v) => setFirmwareVersion(`v${v}`)).catch(() => setFirmwareVersion("unknown"));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="settings" role="dialog" aria-label="Settings">
      <header className="topbar">
        <button className="icon-button glass shine" type="button" aria-label="Close settings" autoFocus onClick={onClose}>✕</button>
      </header>

      <div className="settings-body">
      <h1>Settings</h1>

      <section className="card">
      <h2>Clock</h2>

      <div className={`segmented${settings.hour12 ? "" : " second"}`} role="group" aria-label="Time format">
        <span className="thumb" />
        <button type="button" aria-pressed={settings.hour12} onClick={() => set({ hour12: true })}>12 h</button>
        <button type="button" aria-pressed={!settings.hour12} onClick={() => set({ hour12: false })}>24 h</button>
      </div>

      <button className="row" type="button" role="switch" aria-checked={settings.showDate}
        onClick={() => set({ showDate: !settings.showDate })}>
        Show date
        <span className="toggle" />
      </button>

      <div className={`formats${settings.showDate ? " open" : ""}`} inert={!settings.showDate}>
        <div role="radiogroup" aria-label="Date format">
          {DATE_FORMATS.map((format) => (
            <button key={format} className="row" type="button" role="radio"
              aria-checked={settings.dateFormat === format} onClick={() => set({ dateFormat: format })}>
              {formatDate(now, format)}
              <span className="check">✓</span>
            </button>
          ))}
        </div>
      </div>

      </section>

      <section className="card">
      <h2>Automatic updates</h2>
      <button className="row" type="button" role="switch" aria-checked={dashboardAuto}
        onClick={() => setAutoUpdate("dashboard", !dashboardAuto)}>
        Dashboard
        <span className="toggle" />
      </button>
      <button className="row" type="button" role="switch" aria-checked={firmwareAuto}
        onClick={() => setAutoUpdate("firmware", !firmwareAuto)}>
        Firmware
        <span className="toggle" />
      </button>
      </section>
      </div>

      <footer>
        <span>Dashboard {appVersion === "…" || appVersion === "unknown" ? appVersion : `v${appVersion}`}</span>
        <span>Firmware {firmwareVersion}</span>
      </footer>
    </div>
  );
}
