const FLAMES = [
  "M64 6 C70 22 88 28 86 44 C84 54 75 58 64 58 C53 58 42 54 42 44 C42 34 50 30 52 20 C56 26 58 28 60 28 C64 22 62 14 64 6 Z",
  "M50 26 C52 36 62 40 60 50 C58 58 40 60 36 50 C33 42 40 38 42 32 C45 38 47 38 47 36 Z",
  "M80 22 C80 34 94 40 92 50 C90 58 72 60 68 50 C66 42 74 38 75 30 C77 34 78 34 79 33 Z",
];

/** Simulation of the campfire on the 128x64 OLED. */
export function DeskFire() {
  return (
    <div className="device">
      <svg viewBox="0 0 128 64" role="img" aria-label="Desk Buddy fire">
        <g fill="currentColor">
          {FLAMES.map((d) => (
            <path key={d} className="flame" d={d} />
          ))}
          <path className="core" fill="#000" d="M64 34 C66 42 74 44 72 51 C70 57 58 57 56 51 C54 45 62 42 64 34 Z" />
          {[[52, 0], [66, 0.7], [76, 1.3]].map(([x, delay]) => (
            <circle key={x} className="spark" cx={x} cy="24" r="1.500" style={{ animationDelay: `-${delay}s` }} />
          ))}
        </g>
        <path d="M36 56 L92 63 M36 63 L92 56" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </svg>
    </div>
  );
}
