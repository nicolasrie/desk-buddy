import type { CSSProperties } from "react";

export const MODES = ["face", "clock", "fish", "fire"] as const;
export type Mode = (typeof MODES)[number];

const LABELS: Record<Mode, string> = { face: "Face", clock: "Clock", fish: "Fish", fire: "Fire" };

const ICONS: Record<Mode, React.ReactNode> = {
  face: (
    <g fill="currentColor" stroke="none">
      <rect x="3" y="7" width="7" height="10" rx="3" />
      <rect x="14" y="7" width="7" height="10" rx="3" />
    </g>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  fish: (
    <>
      <path d="M8 12c2-4 5-5.500 8-5.500s4.500 2.500 5.500 5.500c-1 3-2.500 5.500-5.500 5.500s-6-1.500-8-5.500z" />
      <path d="M8 12 2.500 8v8z" />
    </>
  ),
  fire: <path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3.500 2.500-5 0 2 1 3 2 3 1.500-2.500.500-6 1.500-9z" />,
};

/** Sliding screen selector, two options per row. */
export function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  const index = MODES.indexOf(mode);

  return (
    <div className="tile shine mode-switch" role="radiogroup" aria-label="Screen"
      style={{ "--i": 0, "--col": index % 2, "--row": Math.floor(index / 2) } as CSSProperties}>
      <span className="thumb" />
      {MODES.map((option) => (
        <button key={option} className="option" type="button" role="radio"
          aria-checked={mode === option} onClick={() => onChange(option)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {ICONS[option]}
          </svg>
          {LABELS[option]}
        </button>
      ))}
    </div>
  );
}
