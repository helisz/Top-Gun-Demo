import React from 'react';

interface CockpitHudSvgProps {
  pitchDeg: number;
  rollDeg: number;
  headingDeg: number;
  locked: boolean;
  lockProgress: number;
}

const PITCH_MARKS = [-40, -30, -20, -15, -10, -5, 0, 5, 10, 15, 20, 30, 40];
const PX_PER_DEG = 5.2;

function cardinalLabel(deg: number): string {
  const n = ((Math.round(deg) % 360) + 360) % 360;
  if (n === 0) return 'N';
  if (n === 90) return 'E';
  if (n === 180) return 'S';
  if (n === 270) return 'W';
  return String(n).padStart(3, '0');
}

export const CockpitHudSvg: React.FC<CockpitHudSvgProps> = ({
  pitchDeg,
  rollDeg,
  headingDeg,
  locked,
  lockProgress,
}) => {
  const strokeColor = locked ? '#ff4d4f' : '#5ef2b6';
  const dimStroke = locked ? 'rgba(255, 77, 79, 0.55)' : 'rgba(94, 242, 182, 0.55)';

  // Build heading tape ticks centered around current headingDeg (-30..+30 deg)
  const baseDeg = Math.floor(headingDeg / 5) * 5;
  const headingTicks: number[] = [];
  for (let offset = -35; offset <= 35; offset += 5) {
    headingTicks.push(baseDeg + offset);
  }

  return (
    <svg
      className="cockpit-hud-svg"
      viewBox="-220 -180 440 360"
      aria-hidden="true"
    >
      <defs>
        <clipPath id="pitch-clip">
          <rect x="-140" y="-110" width="280" height="220" />
        </clipPath>
        <clipPath id="hdg-clip">
          <rect x="-120" y="-170" width="240" height="36" />
        </clipPath>
      </defs>

      {/* Top dynamic heading tape */}
      <g clipPath="url(#hdg-clip)">
        <line x1="-115" y1="-142" x2="115" y2="-142" stroke={dimStroke} strokeWidth="1" />
        {headingTicks.map((deg) => {
          const delta = deg - headingDeg;
          const x = delta * 3.4;
          const isMajor = deg % 15 === 0;
          return (
            <g key={deg} transform={`translate(${x.toFixed(1)}, 0)`}>
              <line
                x1="0"
                y1="-142"
                x2="0"
                y2={isMajor ? '-150' : '-146'}
                stroke={strokeColor}
                strokeWidth={isMajor ? '1.3' : '0.9'}
              />
              {isMajor && (
                <text
                  x="0"
                  y="-154"
                  fill={strokeColor}
                  fontSize="9"
                  fontFamily="var(--font-mono)"
                  textAnchor="middle"
                >
                  {cardinalLabel(deg)}
                </text>
              )}
            </g>
          );
        })}
      </g>
      {/* Fixed heading caret */}
      <polygon points="0,-141 -4,-134 4,-134" fill={strokeColor} />

      {/* Dynamic pitch ladder & artificial horizon */}
      <g clipPath="url(#pitch-clip)">
        <g transform={`rotate(${(-rollDeg).toFixed(2)}) translate(0, ${(pitchDeg * PX_PER_DEG).toFixed(2)})`}>
          {PITCH_MARKS.map((mark) => {
            const y = -mark * PX_PER_DEG;
            if (mark === 0) {
              return (
                <g key={mark} transform={`translate(0, ${y})`}>
                  <line x1="-125" y1="0" x2="-26" y2="0" stroke={strokeColor} strokeWidth="1.6" />
                  <line x1="26" y1="0" x2="125" y2="0" stroke={strokeColor} strokeWidth="1.6" />
                  <line x1="-125" y1="0" x2="-125" y2="5" stroke={strokeColor} strokeWidth="1.4" />
                  <line x1="125" y1="0" x2="125" y2="5" stroke={strokeColor} strokeWidth="1.4" />
                </g>
              );
            }

            const isNeg = mark < 0;
            const halfW = Math.abs(mark) % 10 === 0 ? 54 : 34;
            const tickDir = isNeg ? -5 : 5;
            const dash = isNeg ? '5 4' : undefined;

            return (
              <g key={mark} transform={`translate(0, ${y})`}>
                <line
                  x1={-halfW}
                  y1="0"
                  x2="-18"
                  y2="0"
                  stroke={dimStroke}
                  strokeWidth="1.15"
                  strokeDasharray={dash}
                />
                <line
                  x1="18"
                  y1="0"
                  x2={halfW}
                  y2="0"
                  stroke={dimStroke}
                  strokeWidth="1.15"
                  strokeDasharray={dash}
                />
                <line x1={-halfW} y1="0" x2={-halfW} y2={tickDir} stroke={dimStroke} strokeWidth="1.15" />
                <line x1={halfW} y1="0" x2={halfW} y2={tickDir} stroke={dimStroke} strokeWidth="1.15" />
                {Math.abs(mark) % 10 === 0 && (
                  <>
                    <text
                      x={-halfW - 4}
                      y="3"
                      fill={dimStroke}
                      fontSize="8.5"
                      fontFamily="var(--font-mono)"
                      textAnchor="end"
                    >
                      {mark}
                    </text>
                    <text
                      x={halfW + 4}
                      y="3"
                      fill={dimStroke}
                      fontSize="8.5"
                      fontFamily="var(--font-mono)"
                      textAnchor="start"
                    >
                      {mark}
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </g>
      </g>

      {/* Fixed central boresight / FPV symbol */}
      <g stroke={strokeColor} strokeWidth="1.5" fill="none">
        <circle cx="0" cy="0" r="6" />
        <line x1="-18" y1="0" x2="-6" y2="0" />
        <line x1="6" y1="0" x2="18" y2="0" />
        <line x1="0" y1="-6" x2="0" y2="-12" />
      </g>

      {/* Lock state readout */}
      {lockProgress > 0 && (
        <text
          x="0"
          y="28"
          fill={locked ? '#ff4d4f' : '#fde047'}
          fontSize="9.5"
          fontWeight="700"
          fontFamily="var(--font-display)"
          textAnchor="middle"
          letterSpacing="1"
        >
          {locked ? 'LOCK // SHOOT' : `LOCK ${Math.round(lockProgress * 100)}%`}
        </text>
      )}
    </svg>
  );
};
