/**
 * Static CAD-style schematic of the processing line. Crisp, tiny and animation-free: it is also the
 * poster for low-end phones, Save-Data and reduced motion once the 3D scene arrives (Phase 2).
 */
type Labels = { intake: string; rail: string; chill: string; dispatch: string };

function Dimension({ x, width, label }: { x: number; width: number; label: string }) {
  return (
    <g stroke="#64748b" strokeWidth="1">
      <path d={`M${x} 314v16M${x + width} 314v16M${x} 322h${width}`} />
      <text
        x={x + width / 2}
        y={364}
        textAnchor="middle"
        fill="#0f172a"
        stroke="none"
        fontSize="15"
        className="blueprint-label font-mono"
      >
        {label}
      </text>
    </g>
  );
}

export function ColdChainBlueprint({ labels, title }: { labels: Labels; title: string }) {
  return (
    <svg viewBox="0 0 960 376" role="img" aria-label={title} className="h-auto w-full">
      {/* floor */}
      <path d="M20 300h920" stroke="#0f172a" strokeWidth="2" />
      {/* overhead rail with trolleys */}
      <path d="M150 52h500M168 52v-22M410 52v-22M632 52v-22" stroke="#334155" strokeWidth="3" />
      {[215, 305, 395, 485].map((x) => (
        <g key={x} stroke="#334155" strokeWidth="2" fill="none">
          <circle cx={x} cy="52" r="7" fill="#f8fafc" />
          <path d={`M${x} 59v34`} />
          <rect x={x - 22} y="93" width="44" height="66" rx="8" fill="#e2e8f0" />
        </g>
      ))}
      {/* intake bay */}
      <g stroke="#0f172a" strokeWidth="2" fill="#ffffff">
        <path d="M32 300V150l68-42 68 42v150" />
        <rect x="70" y="206" width="60" height="94" fill="#f1f5f9" />
        <path d="M46 248h24M62 240l8 8-8 8" fill="none" />
      </g>
      {/* conveyor */}
      <g stroke="#0f172a" strokeWidth="2" fill="#ffffff">
        <rect x="190" y="232" width="320" height="22" rx="11" />
        {[204, 244, 284, 324, 364, 404, 444, 496].map((x) => (
          <circle key={x} cx={x} cy="243" r="7" />
        ))}
        <path d="M214 254v46M486 254v46" />
        <rect x="236" y="204" width="54" height="28" fill="#e2e8f0" />
        <rect x="340" y="212" width="42" height="20" fill="#e2e8f0" />
      </g>
      {/* laser inspection line */}
      <path d="M430 110v122" stroke="#dc2626" strokeWidth="2.5" strokeDasharray="6 5" />
      <circle cx="430" cy="110" r="6" fill="#dc2626" />
      {/* chill room */}
      <g stroke="#0c4a6e" strokeWidth="2">
        <rect x="534" y="112" width="178" height="188" fill="#e0f2fe" fillOpacity="0.75" />
        <path d="M623 140v52M601 153l44 26M645 153l-44 26" fill="none" />
        <text
          x="623"
          y="234"
          textAnchor="middle"
          fontSize="20"
          fill="#0c4a6e"
          stroke="none"
          className="blueprint-label font-mono"
        >
          0–4 °C
        </text>
      </g>
      {/* refrigerated truck */}
      <g stroke="#0f172a" strokeWidth="2" fill="#ffffff">
        <rect x="736" y="160" width="132" height="112" />
        <path d="M868 196h38l26 34v42h-64z" />
        <path d="M878 204h24l18 24h-42z" fill="#e0f2fe" />
        <rect x="750" y="174" width="34" height="18" fill="#dc2626" stroke="none" />
        <circle cx="772" cy="284" r="16" fill="#334155" />
        <circle cx="902" cy="284" r="16" fill="#334155" />
      </g>
      <Dimension x={32} width={136} label={labels.intake} />
      <Dimension x={190} width={320} label={labels.rail} />
      <Dimension x={534} width={178} label={labels.chill} />
      <Dimension x={736} width={196} label={labels.dispatch} />
    </svg>
  );
}
