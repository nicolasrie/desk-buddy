/** Simulation of the clock screen on the 128x64 OLED. */
export function DeskClock({ time }: { time: string }) {
  const [hours, minutes] = time.split(":");

  return (
    <div className="device">
      <svg className="clock" viewBox="0 0 128 64" role="img" aria-label={`Desk Buddy clock, ${time}`}>
        <g fill="currentColor" fontSize="40" fontWeight="700" textAnchor="middle">
          <text x="34" y="46">{hours}</text>
          <text className="colon" x="64" y="43">:</text>
          <text x="94" y="46">{minutes}</text>
        </g>
      </svg>
    </div>
  );
}
