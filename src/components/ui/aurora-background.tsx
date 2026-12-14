// Fond de la direction G · Aurore : vagues superposées aux bords lumineux.
// Purement décoratif, fixé derrière tout le contenu.

const WAVES = [
  { d: "M-100 600 C 200 500, 380 280, 700 200 C 1000 120, 1250 40, 1560 240", fill: "#0e0a16", glow: "#a78bfa", edge: "#c4b5fd", glowWidth: 12, glowOpacity: 0.35, edgeOpacity: 0.8 },
  { d: "M-100 760 C 250 640, 600 700, 820 520 C 1000 380, 1150 220, 1560 380", fill: "#09070e", glow: "#c084fc", edge: "#e9d5ff", glowWidth: 14, glowOpacity: 0.4, edgeOpacity: 0.75 },
  { d: "M520 1160 C 640 900, 900 760, 1200 740 C 1380 730, 1480 770, 1560 800", fill: "#130a1a", glow: "#d946ef", edge: "#f0abfc", glowWidth: 16, glowOpacity: 0.45, edgeOpacity: 0.85 },
];

export function AuroraBackground() {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 h-full w-full"
      viewBox="0 0 1440 1100"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <filter id="cf-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
        <filter id="cf-haze" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="90" />
        </filter>
      </defs>
      <rect width="1440" height="1100" fill="#07050b" />
      <circle cx="1180" cy="560" r="260" fill="#6d28d9" opacity="0.28" filter="url(#cf-haze)" />
      <circle cx="120" cy="120" r="220" fill="#701a75" opacity="0.25" filter="url(#cf-haze)" />
      {WAVES.map((w) => (
        <g key={w.d}>
          <path d={`${w.d} L1560 1160 L-100 1160 Z`} fill={w.fill} />
          <path d={w.d} fill="none" stroke={w.glow} strokeWidth={w.glowWidth} opacity={w.glowOpacity} filter="url(#cf-glow)" />
          <path d={w.d} fill="none" stroke={w.edge} strokeWidth={1.5} opacity={w.edgeOpacity} />
        </g>
      ))}
      <path
        d="M-100 1000 C 200 900, 450 980, 700 900 C 820 860, 900 820, 980 780"
        fill="none"
        stroke="#818cf8"
        strokeWidth={10}
        opacity={0.3}
        filter="url(#cf-glow)"
      />
    </svg>
  );
}
