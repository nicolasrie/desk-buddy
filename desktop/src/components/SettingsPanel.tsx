import { useEffect, useRef } from "react";
import { DATE_FORMATS, formatDate, type ClockSettings } from "../clockSettings";
import { setAutoUpdate, useAutoUpdate } from "../updateSettings";

type Props = {
  settings: ClockSettings;
  now: Date;
  onChange: (settings: ClockSettings) => void;
  onClose: () => void;
};

export function SettingsPanel({ settings, now, onChange, onClose }: Props) {
  const dashboardAuto = useAutoUpdate("dashboard");
  const firmwareAuto = useAutoUpdate("firmware");
  const panel = useRef<HTMLDivElement>(null);
  const set = (change: Partial<ClockSettings>) => onChange({ ...settings, ...change });

  // Close on Escape or a click outside. The gear button toggles by itself.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    function onDown(e: Event) {
      const target = e.target as Element;
      if (!panel.current?.contains(target) && !target.closest(".gear")) onClose();
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [onClose]);

  return (
    <div ref={panel} className="settings glass" role="dialog" aria-label="Settings">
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

      <h2 className="section">Automatic updates</h2>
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
    </div>
  );
}
