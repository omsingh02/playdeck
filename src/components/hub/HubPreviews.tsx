// Tiny SVG/CSS dioramas that preview the look of each game on the arcade hub.
// Pure presentation — no game logic, no state.

import { useEffect, useState } from "react";

type PreviewProps = { className?: string };

export function TicTacToePreview({ className }: PreviewProps) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <defs>
        <pattern id="ttt-chalk" width="3" height="3" patternUnits="userSpaceOnUse">
          <rect width="3" height="3" fill="#1e293b" />
          <circle cx="1" cy="1" r="0.4" fill="#334155" opacity="0.6" />
        </pattern>
      </defs>
      <rect width="100" height="100" fill="url(#ttt-chalk)" />
      <g stroke="#e0f2fe" strokeWidth="1.5" strokeLinecap="round" opacity="0.85">
        <line x1="33" y1="20" x2="33" y2="80" />
        <line x1="67" y1="20" x2="67" y2="80" />
        <line x1="20" y1="33" x2="80" y2="33" />
        <line x1="20" y1="67" x2="80" y2="67" />
      </g>
      <g stroke="#7dd3fc" strokeWidth="2.2" strokeLinecap="round" fill="none">
        <line x1="24" y1="24" x2="30" y2="30" />
        <line x1="30" y1="24" x2="24" y2="30" />
      </g>
      <circle cx="50" cy="50" r="6" stroke="#fda4af" strokeWidth="2.2" fill="none" />
      <g stroke="#7dd3fc" strokeWidth="2.2" strokeLinecap="round" fill="none">
        <line x1="74" y1="74" x2="80" y2="80" />
        <line x1="80" y1="74" x2="74" y2="80" />
      </g>
    </svg>
  );
}

export function ConnectFourPreview({ className }: PreviewProps) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <defs>
        <linearGradient id="c4-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7c2d12" />
          <stop offset="1" stopColor="#451a03" />
        </linearGradient>
      </defs>
      <rect x="10" y="20" width="80" height="70" rx="6" fill="url(#c4-wood)" />
      {[0, 1, 2, 3, 4, 5].map((c) =>
        [0, 1, 2, 3, 4].map((r) => (
          <circle
            key={`${r}-${c}`}
            cx={18 + c * 12.5}
            cy={28 + r * 12}
            r="4.8"
            fill="#0c0a09"
          />
        ))
      )}
      <circle cx="30.5" cy="76" r="4.8" fill="#ef4444" />
      <circle cx="43" cy="76" r="4.8" fill="#fbbf24" />
      <circle cx="55.5" cy="76" r="4.8" fill="#ef4444" />
      <circle cx="55.5" cy="64" r="4.8" fill="#fbbf24" />
    </svg>
  );
}

export function BattleshipPreview({ className }: PreviewProps) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <rect width="100" height="100" fill="#082f49" />
      <g stroke="#22d3ee" strokeWidth="0.4" opacity="0.45">
        {Array.from({ length: 11 }).map((_, i) => (
          <line key={`v${i}`} x1={10 + i * 8} y1={10} x2={10 + i * 8} y2={90} />
        ))}
        {Array.from({ length: 11 }).map((_, i) => (
          <line key={`h${i}`} x1={10} y1={10 + i * 8} x2={90} y2={10 + i * 8} />
        ))}
      </g>
      <rect x="26" y="34" width="32" height="6" rx="2" fill="#22d3ee" opacity="0.85" />
      <rect x="50" y="58" width="24" height="6" rx="2" fill="#22d3ee" opacity="0.85" />
      <circle cx="72" cy="32" r="3" fill="#fb923c">
        <animate attributeName="opacity" values="1;0.3;1" dur="1.6s" repeatCount="indefinite" />
      </circle>
      <circle cx="42" cy="70" r="3" fill="#fb923c" opacity="0.4" />
    </svg>
  );
}

export function ReversiPreview({ className }: PreviewProps) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <defs>
        <radialGradient id="felt" cx="50%" cy="50%" r="65%">
          <stop offset="0" stopColor="#15803d" />
          <stop offset="1" stopColor="#052e16" />
        </radialGradient>
      </defs>
      <rect width="100" height="100" fill="url(#felt)" />
      <g stroke="#14532d" strokeWidth="0.6" opacity="0.6">
        {Array.from({ length: 7 }).map((_, i) => (
          <line key={`v${i}`} x1={12.5 + i * 12.5} y1={12} x2={12.5 + i * 12.5} y2={88} />
        ))}
        {Array.from({ length: 7 }).map((_, i) => (
          <line key={`h${i}`} x1={12} y1={12.5 + i * 12.5} x2={88} y2={12.5 + i * 12.5} />
        ))}
      </g>
      <circle cx="44" cy="44" r="5" fill="#0f172a" stroke="#1e293b" />
      <circle cx="56" cy="44" r="5" fill="#f8fafc" stroke="#cbd5e1" />
      <circle cx="44" cy="56" r="5" fill="#f8fafc" stroke="#cbd5e1" />
      <circle cx="56" cy="56" r="5" fill="#0f172a" stroke="#1e293b" />
      <circle cx="68" cy="56" r="5" fill="#0f172a" stroke="#1e293b" opacity="0.9" />
    </svg>
  );
}

export function CheckersPreview({ className }: PreviewProps) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <rect width="100" height="100" fill="#451a03" />
      {Array.from({ length: 8 }).map((_, r) =>
        Array.from({ length: 8 }).map((_, c) => (
          <rect
            key={`${r}-${c}`}
            x={10 + c * 10}
            y={10 + r * 10}
            width="10"
            height="10"
            fill={(r + c) % 2 === 0 ? "#fef3c7" : "#92400e"}
          />
        ))
      )}
      <circle cx="25" cy="75" r="4" fill="#dc2626" />
      <circle cx="45" cy="75" r="4" fill="#dc2626" />
      <circle cx="65" cy="35" r="4" fill="#f5f5f4" />
      <circle cx="35" cy="55" r="4" fill="#f5f5f4" />
      <circle cx="55" cy="25" r="4" fill="#dc2626" />
    </svg>
  );
}

export function DotsAndBoxesPreview({ className }: PreviewProps) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <rect width="100" height="100" fill="#fef9c3" />
      <g stroke="#bfdbfe" strokeWidth="0.6">
        {Array.from({ length: 6 }).map((_, i) => (
          <line key={`v${i}`} x1={15 + i * 14} y1={10} x2={15 + i * 14} y2={90} />
        ))}
        {Array.from({ length: 6 }).map((_, i) => (
          <line key={`h${i}`} x1={10} y1={15 + i * 14} x2={90} y2={15 + i * 14} />
        ))}
      </g>
      <g fill="#1e293b">
        {Array.from({ length: 5 }).map((_, r) =>
          Array.from({ length: 5 }).map((_, c) => (
            <circle key={`d${r}-${c}`} cx={15 + c * 14} cy={15 + r * 14} r="1.4" />
          ))
        )}
      </g>
      <g stroke="#1d4ed8" strokeWidth="2.4" strokeLinecap="round">
        <line x1="15" y1="29" x2="29" y2="29" />
        <line x1="29" y1="29" x2="29" y2="43" />
        <line x1="29" y1="43" x2="15" y2="43" />
        <line x1="15" y1="43" x2="15" y2="29" />
      </g>
      <text x="22" y="40" fontSize="9" fill="#1d4ed8" textAnchor="middle" fontFamily="Patrick Hand, cursive">A</text>
      <g stroke="#dc2626" strokeWidth="2.4" strokeLinecap="round">
        <line x1="57" y1="57" x2="71" y2="57" />
        <line x1="57" y1="71" x2="71" y2="71" />
        <line x1="57" y1="57" x2="57" y2="71" />
      </g>
    </svg>
  );
}

export function MinesweeperPreview({ className }: PreviewProps) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <rect width="100" height="100" fill="#a8a29e" />
      <rect x="6" y="6" width="88" height="14" fill="#d6d3d1" stroke="#525252" strokeWidth="0.5" />
      <text x="14" y="16" fontSize="9" fill="#dc2626" fontFamily="VT323, monospace">012</text>
      <text x="84" y="16" fontSize="9" fill="#dc2626" fontFamily="VT323, monospace" textAnchor="end">037</text>
      <circle cx="50" cy="13" r="5" fill="#fde047" stroke="#000" strokeWidth="0.4" />
      <circle cx="48" cy="12" r="0.6" fill="#000" />
      <circle cx="52" cy="12" r="0.6" fill="#000" />
      <path d="M47 15 Q50 17 53 15" stroke="#000" strokeWidth="0.5" fill="none" />
      {Array.from({ length: 8 }).map((_, r) =>
        Array.from({ length: 8 }).map((_, c) => {
          const revealed = (r + c) % 3 === 0;
          const x = 8 + c * 11;
          const y = 26 + r * 8.5;
          return (
            <g key={`${r}-${c}`}>
              <rect x={x} y={y} width="10" height="7.5" fill={revealed ? "#d6d3d1" : "#a8a29e"} stroke="#525252" strokeWidth="0.3" />
              {revealed && (r + c) % 4 === 0 && (
                <text x={x + 5} y={y + 6} fontSize="5" fill="#1d4ed8" textAnchor="middle" fontFamily="VT323, monospace">2</text>
              )}
            </g>
          );
        })
      )}
    </svg>
  );
}

export function SnakePreview({ className }: PreviewProps) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <rect width="100" height="100" fill="#9bbe5b" />
      <rect x="6" y="6" width="88" height="88" fill="#a3c465" stroke="#6b8e23" strokeWidth="0.6" />
      {[
        [3, 6], [4, 6], [5, 6], [6, 6], [6, 5], [6, 4], [7, 4],
      ].map(([c, r], i) => (
        <rect
          key={i}
          x={6 + c * 9}
          y={6 + r * 9}
          width="8"
          height="8"
          fill="#1a2e05"
        />
      ))}
      <rect x={6 + 2 * 9} y={6 + 3 * 9} width="8" height="8" fill="#365314" />
      <text x="50" y="92" fontSize="5" fill="#1a2e05" textAnchor="middle" fontFamily="Press Start 2P, monospace">07</text>
    </svg>
  );
}

export function SimonPreview({ className }: PreviewProps) {
  const [lit, setLit] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setLit((l) => (l + 1) % 4), 600);
    return () => clearInterval(t);
  }, []);
  const colors = ["#dc2626", "#facc15", "#2563eb", "#16a34a"];
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <rect width="100" height="100" fill="#0a0a0a" />
      <g>
        {[0, 1, 2, 3].map((i) => {
          const angle = i * 90;
          const c = colors[i];
          return (
            <path
              key={i}
              d={describeQuadrant(50, 50, 38, angle)}
              fill={c}
              opacity={lit === i ? 1 : 0.45}
              style={{ transition: "opacity 0.25s" }}
            />
          );
        })}
      </g>
      <circle cx="50" cy="50" r="14" fill="#1c1917" stroke="#52525b" />
      <circle cx="50" cy="50" r="3" fill={colors[lit]} />
    </svg>
  );
}

function describeQuadrant(cx: number, cy: number, r: number, startDeg: number) {
  const start = (startDeg * Math.PI) / 180;
  const end = ((startDeg + 90) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(start);
  const y1 = cy + r * Math.sin(start);
  const x2 = cx + r * Math.cos(end);
  const y2 = cy + r * Math.sin(end);
  return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2} Z`;
}

export function WhackAMolePreview({ className }: PreviewProps) {
  const [popped, setPopped] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setPopped((p) => (p + 1) % 9), 450);
    return () => clearInterval(t);
  }, []);
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <rect width="100" height="100" fill="#78350f" />
      <rect x="0" y="0" width="100" height="14" fill="#dc2626" />
      <rect x="0" y="0" width="100" height="14" fill="url(#tent)" opacity="0.3" />
      <defs>
        <pattern id="tent" width="10" height="14" patternUnits="userSpaceOnUse">
          <rect x="0" y="0" width="5" height="14" fill="#fef3c7" />
        </pattern>
      </defs>
      {Array.from({ length: 9 }).map((_, i) => {
        const r = Math.floor(i / 3);
        const c = i % 3;
        const x = 18 + c * 25;
        const y = 30 + r * 22;
        const isUp = popped === i;
        return (
          <g key={i}>
            <ellipse cx={x} cy={y + 8} rx="11" ry="4" fill="#451a03" />
            {isUp && (
              <g>
                <circle cx={x} cy={y - 2} r="7" fill="#a16207" />
                <circle cx={x - 2} cy={y - 3} r="1" fill="#000" />
                <circle cx={x + 2} cy={y - 3} r="1" fill="#000" />
                <circle cx={x} cy={y} r="1" fill="#000" />
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export const PREVIEW_BY_ID = {
  tictactoe: TicTacToePreview,
  connectfour: ConnectFourPreview,
  battleship: BattleshipPreview,
  reversi: ReversiPreview,
  checkers: CheckersPreview,
  dotsandboxes: DotsAndBoxesPreview,
  minesweeper: MinesweeperPreview,
  snake: SnakePreview,
  simon: SimonPreview,
  whackamole: WhackAMolePreview,
} as const;
