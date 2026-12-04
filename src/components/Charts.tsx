import React from 'react';

interface SvgRingProps {
  val: number;
  target: number;
  label: string;
  unit?: string;
  minVal?: number;
  maxVal?: number;
}

export const SvgRing: React.FC<SvgRingProps> = ({
  val,
  target,
  label,
  unit = '',
  minVal = 0,
  maxVal = 0,
}) => {
  const v = Math.round(val);
  const pct = Math.min(1, target > 0 ? v / target : 0);
  const R = 27;
  const C = 2 * Math.PI * R;
  const dash = pct * C;
  const overMax = maxVal > 0 && v > maxVal;

  let strokeCol = '#7dd3fc';
  let markerLine: { x1: number; y1: number; x2: number; y2: number } | null = null;

  if (overMax) {
    strokeCol = '#f87171';
  } else if (minVal > 0) {
    strokeCol = v < minVal ? '#7dd3fc' : v < target ? '#bef264' : '#4ade80';
    const ang = Math.min(1, minVal / (target || 1)) * 2 * Math.PI - Math.PI / 2;
    markerLine = {
      x1: 33 + (R - 5) * Math.cos(ang),
      y1: 33 + (R - 5) * Math.sin(ang),
      x2: 33 + (R + 5) * Math.cos(ang),
      y2: 33 + (R + 5) * Math.sin(ang),
    };
  } else {
    strokeCol = v >= target ? '#4ade80' : '#7dd3fc';
  }

  return (
    <div className="flex flex-col items-center text-center">
      <svg width="68" height="68" viewBox="0 0 66 66" aria-label={`${label}: ${v}/${target}${unit}`}>
        <circle cx="33" cy="33" r={R} fill="none" stroke="var(--surface-2)" strokeWidth="6.5" />
        <circle
          cx="33"
          cy="33"
          r={R}
          fill="none"
          stroke={strokeCol}
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeDasharray={`${dash.toFixed(1)} ${C.toFixed(1)}`}
          transform="rotate(-90 33 33)"
        />
        {markerLine && (
          <line
            x1={markerLine.x1.toFixed(1)}
            y1={markerLine.y1.toFixed(1)}
            x2={markerLine.x2.toFixed(1)}
            y2={markerLine.y2.toFixed(1)}
            stroke="var(--text)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        )}
        <text
          x="33"
          y="36"
          textAnchor="middle"
          fill="var(--text)"
          fontSize="10.5"
          fontWeight="800"
          className="tabular-nums"
        >
          {Math.round((v / (target || 1)) * 100)}%
        </text>
      </svg>
      <div className="mt-0.5 text-xs font-bold">{label}</div>
      <div className="text-[11px] text-[var(--muted)] tabular-nums">
        {v}/{target}
        {unit}
      </div>
      {overMax ? (
        <div className="text-[10px] font-bold text-[#f87171] tabular-nums">
          +{v - maxVal}
          {unit} (&gt;{maxVal})
        </div>
      ) : minVal > 0 ? (
        <div
          className="text-[10px] tabular-nums"
          style={{ color: v >= minVal ? '#bef264' : 'var(--muted)' }}
        >
          Min {minVal}
          {unit}
        </div>
      ) : null}
    </div>
  );
};

interface SvgBarChartProps {
  labels: string[];
  val1: number[];
  val2?: number[] | null;
  col1: string | ((idx: number) => string);
  col2?: string;
  unit?: string;
}

export const SvgBarChart: React.FC<SvgBarChartProps> = ({
  labels,
  val1,
  val2 = null,
  col1,
  col2 = 'rgba(255,255,255,0.2)',
  unit = '',
}) => {
  if (!labels.length) {
    return <div className="text-sm text-[var(--muted)]">Aucune donnée</div>;
  }
  const W = 540;
  const H = 200;
  const padL = 40;
  const padB = 34;
  const padT = 14;
  const padR = 10;
  const allVals = [...val1, ...(val2 || []), 0];
  const maxV = Math.max(...allVals, 1);
  const minV = Math.min(...allVals, 0);
  const range = maxV - minV || 1;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const zeroY = padT + (maxV / range) * plotH;
  const bw = plotW / labels.length;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible">
      <line
        x1={padL}
        y1={zeroY.toFixed(1)}
        x2={W - padR}
        y2={zeroY.toFixed(1)}
        stroke="var(--border)"
        strokeWidth="1"
      />
      <text x={padL - 4} y={padT + 8} textAnchor="end" fill="var(--muted)" fontSize="9.5">
        {Math.round(maxV)}
        {unit}
      </text>
      {minV < 0 && (
        <text x={padL - 4} y={H - padB} textAnchor="end" fill="var(--muted)" fontSize="9.5">
          {Math.round(minV)}
          {unit}
        </text>
      )}
      {labels.map((lbl, i) => {
        const x = padL + i * bw;
        const w = val2 ? Math.max(6, bw * 0.34) : Math.max(8, bw * 0.56);
        const off = val2 ? bw * 0.14 : bw * 0.22;
        const v1 = val1[i] ?? 0;
        const y1 = padT + ((maxV - v1) / range) * plotH;
        const h1 = Math.max(2, Math.abs(zeroY - y1));
        const fill1 = typeof col1 === 'function' ? col1(i) : col1;
        const sLbl = lbl.length > 8 ? `${lbl.slice(0, 7)}…` : lbl;

        const v2 = val2 ? (val2[i] ?? 0) : 0;
        const y2 = padT + ((maxV - v2) / range) * plotH;
        const h2 = Math.max(2, Math.abs(zeroY - y2));

        return (
          <g key={`${lbl}-${i}`}>
            <rect
              x={(x + off).toFixed(1)}
              y={Math.min(y1, zeroY).toFixed(1)}
              width={w.toFixed(1)}
              height={h1.toFixed(1)}
              rx="4"
              fill={fill1}
            />
            {val2 && (
              <rect
                x={(x + off + w + 2).toFixed(1)}
                y={Math.min(y2, zeroY).toFixed(1)}
                width={w.toFixed(1)}
                height={h2.toFixed(1)}
                rx="4"
                fill={col2}
              />
            )}
            <text
              x={(x + bw / 2).toFixed(1)}
              y={H - 8}
              textAnchor="middle"
              fill="var(--muted)"
              fontSize="9.5"
              fontWeight="700"
            >
              {sLbl}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

interface DonutItem {
  label: string;
  value: number;
  color: string;
  display?: string;
}

export const SvgDonut: React.FC<{ items: DonutItem[] }> = ({ items }) => {
  const total = items.reduce((s, x) => s + Math.max(0, x.value), 0);
  if (!total) {
    return <div className="text-sm text-[var(--muted)]">Aucune donnée</div>;
  }

  let cum = 0;
  const R = 40;
  const C = 2 * Math.PI * R;

  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg width="112" height="112" viewBox="0 0 110 110" className="shrink-0">
        {items
          .filter((x) => x.value > 0)
          .map((it) => {
            const pct = it.value / total;
            const len = pct * C;
            const off = -cum * C;
            cum += pct;
            return (
              <circle
                key={it.label}
                cx="55"
                cy="55"
                r={R}
                fill="none"
                stroke={it.color}
                strokeWidth="14"
                strokeDasharray={`${len.toFixed(2)} ${C.toFixed(2)}`}
                strokeDashoffset={off.toFixed(2)}
                transform="rotate(-90 55 55)"
              />
            );
          })}
      </svg>
      <div className="min-w-[150px] flex-1 space-y-1.5">
        {items.map((x) => (
          <div key={x.label} className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2">
              <span
                className="inline-block h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: x.color }}
              />
              <span>{x.label}</span>
            </span>
            <strong className="tabular-nums">{x.display ?? Math.round(x.value)}</strong>
          </div>
        ))}
      </div>
    </div>
  );
};

interface LinePoint {
  lbl: string;
  v: number;
}

export const SvgLineChart: React.FC<{ points: LinePoint[]; unit?: string }> = ({
  points,
  unit = '',
}) => {
  if (points.length < 2) {
    return (
      <div className="text-sm text-[var(--muted)]">
        Ajoute au moins 2 mesures pour voir la courbe.
      </div>
    );
  }
  const W = 480;
  const H = 150;
  const padL = 42;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const vals = points.map((p) => p.v);
  const minV = Math.min(...vals) - 1;
  const maxV = Math.max(...vals) + 1;
  const range = maxV - minV || 1;
  const coords = points.map((p, i) => ({
    x: padL + (i / (points.length - 1)) * (W - padL - padR),
    y: padT + ((maxV - p.v) / range) * (H - padT - padB),
    ...p,
  }));
  const path = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible">
      <text x={padL - 5} y={padT + 8} textAnchor="end" fill="var(--muted)" fontSize="9.5">
        {maxV.toFixed(1)}
        {unit}
      </text>
      <text x={padL - 5} y={H - padB} textAnchor="end" fill="var(--muted)" fontSize="9.5">
        {minV.toFixed(1)}
        {unit}
      </text>
      <path d={path} fill="none" stroke="var(--pastel-sky)" strokeWidth="2.5" strokeLinecap="round" />
      {coords.map((c, i) => (
        <g key={`${c.lbl}-${i}`}>
          <circle cx={c.x.toFixed(1)} cy={c.y.toFixed(1)} r="4" fill="var(--accent)" />
          <text
            x={c.x.toFixed(1)}
            y={H - 6}
            textAnchor="middle"
            fill="var(--muted)"
            fontSize="9"
          >
            {c.lbl}
          </text>
        </g>
      ))}
    </svg>
  );
};
