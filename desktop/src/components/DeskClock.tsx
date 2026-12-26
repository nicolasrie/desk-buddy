type Props = { time: string; period: string; date: string };

/** Simulation of the clock screen on the 128x64 OLED. */
export function DeskClock({ time, period, date }: Props) {
  const [hours, minutes] = time.split(":");
  const y = date ? 40 : 46;

  return (
    <div className="device">
      <svg className="clock" viewBox="0 0 128 64" role="img" aria-label={`Desk Buddy clock, ${time} ${period} ${date}`}>
        <g fill="currentColor" fontWeight="700" textAnchor="middle">
          <text x="64" y={y} fontSize="40">
            {hours}<tspan className="colon">:</tspan>{minutes}
          </text>
          <text x="112" y="8" fontSize="8">{period}</text>
          <text x="64" y="57" fontSize="10">{date}</text>
        </g>
      </svg>
    </div>
  );
}
