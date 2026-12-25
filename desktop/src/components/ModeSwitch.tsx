import type { CSSProperties } from "react";

export type Mode = "face" | "clock";

/** Sliding Face / Clock switch in the shape of a dashboard tile. */
export function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  const clock = mode === "clock";

  return (
    <button
      className={`tile shine mode-switch${clock ? " clock-on" : ""}`}
      type="button"
      role="switch"
      aria-checked={clock}
      aria-label="Clock mode"
      style={{ "--i": 0 } as CSSProperties}
      onClick={() => onChange(clock ? "face" : "clock")}
    >
      <span className="thumb" />
      <span className="option">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <rect x="3" y="7" width="7" height="10" rx="3" />
          <rect x="14" y="7" width="7" height="10" rx="3" />
        </svg>
        Face
      </span>
      <span className="option">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5V12l3 2" />
        </svg>
        Clock
      </span>
    </button>
  );
}
