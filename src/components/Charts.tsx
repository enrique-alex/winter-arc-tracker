import { useState } from 'react';
import { BASE_WORKOUTS } from '../data/program';
import type { BiometricEntry, ExerciseLog, WeeklyStat } from '../types/workout';
import { getLift1RMSeries, toNumeric } from '../utils/calculations';

export function TonnageChart({ weeklyStats }: { weeklyStats: WeeklyStat[] }) {
  const hasAnyTonnage = weeklyStats.some((w) => w.tonnage > 0);
  const maxTonnage = hasAnyTonnage
    ? Math.max(2000, ...weeklyStats.map((w) => w.tonnage))
    : 40000;
  const width = 560;
  const height = 190;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 22;
  const padBottom = 30;
  const chartH = height - padTop - padBottom;
  const barSlot = (width - padLeft - padRight) / weeklyStats.length;

  return (
    <div style={{ width: '100%' }}>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {/* Horizontal guide lines */}
        {[0, 0.5, 1].map((ratio, idx) => {
          const y = padTop + chartH * (1 - ratio);
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="rgba(148,163,184,0.14)"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                fill="#64748b"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {Math.round((maxTonnage * ratio) / 1000)}t
              </text>
            </g>
          );
        })}

        {weeklyStats.map((w, idx) => {
          const barW = Math.min(34, barSlot * 0.56);
          const cx = padLeft + idx * barSlot + barSlot / 2;
          const barH = w.tonnage > 0 ? Math.max(6, (w.tonnage / maxTonnage) * chartH) : 3;
          const y = padTop + chartH - barH;
          const fill = w.isDeload
            ? '#10b981'
            : w.isPeak
            ? '#f43f5e'
            : w.tonnage > 0
            ? '#f97316'
            : 'rgba(148,163,184,0.18)';

          return (
            <g key={w.id}>
              <rect x={cx - barW / 2} y={y} width={barW} height={barH} rx={6} fill={fill} />
              {w.tonnage > 0 && (
                <text
                  x={cx}
                  y={y - 6}
                  textAnchor="middle"
                  fill="#cbd5e1"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                >
                  {(w.tonnage / 1000).toFixed(1)}t
                </text>
              )}
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
              >
                {w.id}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const KEY_LIFTS = [
  { label: 'Développé incliné 30°', wIdx: 0, eIdx: 1 },
  { label: 'Tractions prise large', wIdx: 0, eIdx: 0 },
  { label: 'Romanian Deadlift', wIdx: 1, eIdx: 1 },
  { label: 'Hip Thrust lourd', wIdx: 1, eIdx: 2 },
  { label: 'Rowing T-Bar', wIdx: 2, eIdx: 0 },
  { label: 'Presse à cuisses', wIdx: 3, eIdx: 0 },
  { label: 'Élévations latérales poulie', wIdx: 1, eIdx: 0 },
];

export function Lift1RMChart({ logs }: { logs: Record<string, ExerciseLog> }) {
  const [selectedLiftIdx, setSelectedLiftIdx] = useState(0);
  const lift = KEY_LIFTS[selectedLiftIdx];
  const series = getLift1RMSeries(lift.wIdx, lift.eIdx, logs);
  const validValues = series.filter((s) => s.oneRM > 0).map((s) => s.oneRM);
  const minVal = validValues.length > 0 ? Math.floor(Math.min(...validValues) * 0.9) : 0;
  const maxVal = validValues.length > 0 ? Math.ceil(Math.max(...validValues) * 1.08) : 100;
  const span = Math.max(10, maxVal - minVal);

  const width = 560;
  const height = 180;
  const axisX = 32;
  const plotLeft = 58;
  const plotRight = width - 24;
  const padTop = 24;
  const padBottom = 30;
  const chartH = height - padTop - padBottom;
  const stepX = (plotRight - plotLeft) / (series.length - 1);

  const points = series
    .map((pt, idx) => {
      if (pt.oneRM <= 0) return null;
      const x = plotLeft + idx * stepX;
      const y = padTop + chartH - ((pt.oneRM - minVal) / span) * chartH;
      return { ...pt, x, y };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null);

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
  const best1RM = validValues.length > 0 ? Math.max(...validValues) : 0;
  const exName = BASE_WORKOUTS[lift.wIdx]?.exercises[lift.eIdx]?.name ?? lift.label;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <select
          value={selectedLiftIdx}
          onChange={(e) => setSelectedLiftIdx(Number(e.target.value))}
          className="field-input"
          style={{ width: 'auto', minHeight: 38, padding: '6px 10px', fontSize: 12.5, fontWeight: 700 }}
          aria-label="Choisir un exercice pour la courbe 1RM"
        >
          {KEY_LIFTS.map((l, idx) => (
            <option key={l.label} value={idx}>
              {l.label}
            </option>
          ))}
        </select>

        <span className="badge badge-emerald mono">
          {best1RM > 0 ? `Record 1RM est. : ${best1RM} kg` : 'Aucune donnée saisie'}
        </span>
      </div>

      <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 6 }}>{exName}</div>

      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {[0, 0.5, 1].map((r, i) => {
          const y = padTop + chartH * (1 - r);
          return (
            <g key={i}>
              <line x1={axisX + 6} y1={y} x2={plotRight + 8} y2={y} stroke="rgba(148,163,184,0.14)" strokeDasharray="3 3" />
              <text x={axisX} y={y + 3} textAnchor="end" fill="#64748b" fontSize="10" fontFamily="JetBrains Mono, monospace">
                {Math.round(minVal + span * r)}
              </text>
            </g>
          );
        })}

        {series.map((s, idx) => (
          <text
            key={s.weekId}
            x={plotLeft + idx * stepX}
            y={height - 8}
            textAnchor="middle"
            fill="#94a3b8"
            fontSize="10.5"
            fontFamily="JetBrains Mono, monospace"
          >
            {s.weekId}
          </text>
        ))}

        {points.length >= 2 && (
          <polyline fill="none" stroke="#10b981" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={polyline} />
        )}

        {points.map((p) => (
          <g key={p.weekId}>
            <circle cx={p.x} cy={p.y} r="5.5" fill="#10b981" stroke="#070b14" strokeWidth="2" />
            <text
              x={p.x}
              y={p.y - 11}
              textAnchor="middle"
              fill="#34d399"
              fontSize="11"
              fontWeight="800"
              fontFamily="JetBrains Mono, monospace"
            >
              {p.oneRM}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function BiometricsTrendChart({ biometrics }: { biometrics: BiometricEntry[] }) {
  const weights = biometrics.map((b) => toNumeric(b.weight)).filter((n) => n > 0);
  const waists = biometrics.map((b) => toNumeric(b.waist)).filter((n) => n > 0);

  if (weights.length === 0 && waists.length === 0) {
    return (
      <div style={{ padding: '20px 10px', textAlign: 'center', fontSize: 12.5, color: '#64748b' }}>
        Renseigne au moins un poids ou tour de taille ci-dessous pour afficher les courbes.
      </div>
    );
  }

  const width = 560;
  const plotLeft = 48;
  const plotRight = width - 26;
  const stepX = (plotRight - plotLeft) / (biometrics.length - 1);

  const renderTrack = (
    values: number[],
    getVal: (b: BiometricEntry) => number,
    color: string,
    labelColor: string,
    unit: string,
    dash?: string
  ) => {
    if (values.length === 0) return null;
    const minVal = Math.min(...values) - 0.6;
    const maxVal = Math.max(...values) + 0.6;
    const span = Math.max(1.5, maxVal - minVal);
    const trackH = 104;
    const top = 26;
    const bot = 22;
    const innerH = trackH - top - bot;

    const pts = biometrics
      .map((b, idx) => {
        const val = getVal(b);
        if (val <= 0) return null;
        return {
          id: b.weekId,
          val,
          x: plotLeft + idx * stepX,
          y: top + innerH - ((val - minVal) / span) * innerH,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);

    return (
      <svg viewBox={`0 0 ${width} ${trackH}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {[0, 1].map((r, i) => {
          const y = top + innerH * (1 - r);
          return (
            <line key={i} x1={plotLeft - 8} y1={y} x2={plotRight + 8} y2={y} stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
          );
        })}

        {biometrics.map((b, idx) => (
          <text
            key={b.weekId}
            x={plotLeft + idx * stepX}
            y={trackH - 4}
            textAnchor="middle"
            fill="#64748b"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
          >
            {b.weekId}
          </text>
        ))}

        {pts.length >= 2 && (
          <polyline
            fill="none"
            stroke={color}
            strokeWidth="3"
            strokeDasharray={dash}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
          />
        )}

        {pts.map((p) => (
          <g key={p.id}>
            <circle cx={p.x} cy={p.y} r="5" fill={color} stroke="#070b14" strokeWidth="2" />
            <text x={p.x} y={p.y - 10} textAnchor="middle" fill={labelColor} fontSize="11" fontWeight="800" className="mono">
              {p.val}{unit}
            </text>
          </g>
        ))}
      </svg>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {weights.length > 0 && (
        <div style={{ background: 'var(--bg-input)', borderRadius: 12, padding: '8px 10px', border: '1px solid var(--border-subtle)' }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: '#fb923c', marginBottom: 2 }}>
            ● Poids à jeun (kg)
          </div>
          {renderTrack(weights, (b) => toNumeric(b.weight), '#f97316', '#fb923c', 'kg')}
        </div>
      )}

      {waists.length > 0 && (
        <div style={{ background: 'var(--bg-input)', borderRadius: 12, padding: '8px 10px', border: '1px solid var(--border-subtle)' }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8', marginBottom: 2 }}>
            ● Tour de taille nombril (cm)
          </div>
          {renderTrack(waists, (b) => toNumeric(b.waist), '#38bdf8', '#7dd3fc', 'cm', '5 3')}
        </div>
      )}
    </div>
  );
}
