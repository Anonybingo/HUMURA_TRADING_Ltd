'use client';

import { useEffect, useRef } from 'react';

/**
 * The factory gate drawn like an engineering sheet: cold room, overhead rail, loading bay and the pass
 * scanner. Its layers drift a little with a mouse; it stays still on touch, Save-Data or reduced motion.
 */
export function GateDrawing({ label }: { label: string }) {
  const root = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = root.current;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } })
      .connection;
    if (!svg || connection?.saveData) return;
    if (!window.matchMedia('(pointer: fine) and (prefers-reduced-motion: no-preference)').matches)
      return;
    let frame = 0;
    const move = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        svg.style.setProperty('--px', ((event.clientX / window.innerWidth - 0.5) * 2).toFixed(3));
        svg.style.setProperty('--py', ((event.clientY / window.innerHeight - 0.5) * 2).toFixed(3));
      });
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
    };
  }, []);

  const layer = (depth: number) => ({
    transform: `translate(calc(var(--px, 0) * ${depth}px), calc(var(--py, 0) * ${depth * 0.6}px))`,
  });

  return (
    <svg
      ref={root}
      viewBox="0 0 480 360"
      role="img"
      aria-label={label}
      className="size-full text-chill-900"
      fill="none"
    >
      <g stroke="currentColor" strokeWidth="1" opacity="0.28" style={layer(3)}>
        {/* overhead rail with hooks */}
        <path d="M40 112h330" />
        {[70, 100, 130, 160, 190, 220].map((x) => (
          <path key={x} d={`M${x} 112v14a4 4 0 1 0 6 3`} />
        ))}
        {/* cold room */}
        <path d="M30 300V150l60-26 60 26v150" />
        <path d="M62 300V206h56v94M70 206v94M80 206v94M90 206v94M100 206v94M110 206v94" />
        {/* dimension lines */}
        <path d="M16 150v150M10 150h12M10 300h12M30 326h120M30 320v12M150 320v12" />
      </g>
      <g stroke="currentColor" strokeWidth="1.4" opacity="0.45" style={layer(7)}>
        {/* refrigerated truck at the bay */}
        <path d="M192 196h118v78H192zM202 196v-12h34v12M310 222h30l22 24v28h-52" />
        <path d="M318 230h20l12 14h-32z" />
        <circle cx="222" cy="284" r="13" />
        <circle cx="286" cy="284" r="13" />
        <circle cx="342" cy="284" r="13" />
      </g>
      <g stroke="currentColor" strokeWidth="1.6" opacity="0.6" style={layer(12)}>
        {/* gate barrier and pass scanner */}
        <path d="M392 300v-58h12v58M398 248l-78-42" />
        <path d="M432 300v-72M420 228h26v-36h-26z" />
        <path d="M425 200h16v14h-16z" strokeWidth="1" />
        <circle cx="433" cy="221" r="3" fill="#dc2626" stroke="none" className="animate-pulse" />
      </g>
      <g fill="currentColor" opacity="0.5" className="font-mono" fontSize="10">
        <text x="72" y="342">
          6.0 m
        </text>
        <text x="72" y="176">
          0–4 °C
        </text>
      </g>
      <path
        d="M0 300h480M0 300l-8 10M20 300l-8 10M40 300l-8 10M172 300l-8 10M192 300l-8 10M372 300l-8 10M392 300l-8 10M452 300l-8 10M472 300l-8 10"
        stroke="currentColor"
        opacity="0.35"
      />
    </svg>
  );
}
