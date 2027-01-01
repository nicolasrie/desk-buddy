import { useEffect, useState } from "react";

export type Mood = "happy" | "normal";

const BLINK_EVERY_MS = 15000;
const BLINK_MS = 160;
const HAPPY_MS = 2000;
const LOOKS = [[0, 0], [-10, 0], [0, 0], [10, -3], [0, 0], [6, 4]];

/** Placeholder simulation of the 0.96" 128x64 OLED. Later, drive it with serial data. */
export function DeskFace({ sad = false, searching = false, shaken = false }: { sad?: boolean; searching?: boolean; shaken?: boolean }) {
  const [mood, setMood] = useState<Mood>("happy");
  const [blink, setBlink] = useState(false);
  const [look, setLook] = useState(0);

  useEffect(() => {
    let blinkEnd: number | undefined;
    const happy = window.setTimeout(() => setMood("normal"), HAPPY_MS);
    const blinker = window.setInterval(() => {
      setBlink(true);
      blinkEnd = window.setTimeout(() => setBlink(false), BLINK_MS);
    }, BLINK_EVERY_MS);
    const gaze = window.setInterval(() => setLook((i) => (i + 1) % LOOKS.length), 2800);
    return () => {
      clearTimeout(happy);
      clearTimeout(blinkEnd);
      clearInterval(blinker);
      clearInterval(gaze);
    };
  }, []);

  const [x, y] = searching ? [0, 0] : sad ? [0, 4] : mood === "happy" ? [0, 0] : LOOKS[look];
  const height = blink ? 3 : 34;

  return (
    <div className="device">
      <svg viewBox="0 0 128 64" role="img" aria-label={`Desk Buddy face, ${searching ? "searching" : sad ? "sad" : mood}`}>
        <g className={searching ? "eyes searching" : shaken ? "eyes shaken" : "eyes"} style={{ transform: `translate(${x}px, ${y}px)` }}>
          {[24, 74].map((left, i) =>
            searching ? (
              <rect key={left} className="eye" x={left} y={32 - height / 2}
                width="30" height={height} rx={Math.min(9, height / 2)} fill="currentColor" />
            ) : sad ? (
              <path key={left} fill="currentColor" d={i === 0
                ? "M24 40 Q24 34 31 32 L47 25 Q54 22 54 30 V40 Q54 48 46 48 H32 Q24 48 24 40 Z"
                : "M104 40 Q104 34 97 32 L81 25 Q74 22 74 30 V40 Q74 48 82 48 H96 Q104 48 104 40 Z"} />
            ) : mood === "happy" ? (
              <path key={left} d={`M${left + 2} 40 Q${left + 15} 16 ${left + 28} 40`}
                fill="none" stroke="currentColor" strokeWidth="8" strokeLinecap="round" />
            ) : (
              <rect key={left} className="eye" x={left} y={32 - height / 2}
                width="30" height={height} rx={Math.min(9, height / 2)} fill="currentColor" />
            ),
          )}
        </g>
      </svg>
    </div>
  );
}