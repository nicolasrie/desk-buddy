/** Simulation of the fish tank on the 128x64 OLED. */
export function DeskFish() {
  return (
    <div className="device">
      <svg viewBox="0 0 128 64" role="img" aria-label="Desk Buddy fish tank">
        <g className="swim">
          <g className="turn" fill="currentColor">
            <ellipse cx="0" cy="30" rx="13" ry="8" />
            <path d="M-10 30 L-22 22 V38 Z" />
            <circle cx="7" cy="27" r="1.800" fill="#000" />
          </g>
        </g>
        <g fill="none" stroke="currentColor" strokeWidth="1">
          {[[22, 2, 0], [30, 3, 1.300], [96, 2, 0.600], [104, 1.500, 2.100], [62, 2.500, 2.800]].map(([x, r, delay]) => (
            <circle key={x} className="bubble" cx={x} cy="60" r={r} style={{ animationDelay: `-${delay}s` }} />
          ))}
          <path className="weed" d="M10 62 q-5 -7 0 -13 t0 -12" strokeWidth="2" />
          <path className="weed" d="M117 62 q5 -6 0 -11 t0 -10" strokeWidth="2" />
          <path d="M0 63 H128" />
        </g>
      </svg>
    </div>
  );
}
