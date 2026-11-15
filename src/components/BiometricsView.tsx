import { useState } from 'react';
import { CloudUpload, Droplets, HeartPulse, Ruler, Scale } from 'lucide-react';
import type { BiometricEntry } from '../types/workout';
import { triggerHapticTap } from '../utils/audio';
import { applyOsgoodKneeRule, toNumeric } from '../utils/calculations';
import { BiometricsTrendChart } from './Charts';

interface BiometricsViewProps {
  biometrics: BiometricEntry[];
  hasSyncConfigured: boolean;
  onUpdateEntry: (idx: number, patch: Partial<BiometricEntry>) => void;
  onSyncNow: () => void;
}

export function BiometricsView({
  biometrics,
  hasSyncConfigured,
  onUpdateEntry,
  onSyncNow,
}: BiometricsViewProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);

  const weights = biometrics.map((b) => toNumeric(b.weight)).filter((n) => n > 0);
  const waists = biometrics.map((b) => toNumeric(b.waist)).filter((n) => n > 0);
  const arms = biometrics.map((b) => toNumeric(b.arm)).filter((n) => n > 0);
  const knees = biometrics
    .filter((b) => b.kneePain !== '' && !Number.isNaN(Number(String(b.kneePain).replace(',', '.'))))
    .map((b) => toNumeric(b.kneePain));

  const weightDelta = weights.length >= 2 ? Math.round((weights[weights.length - 1] - weights[0]) * 10) / 10 : 0;
  const waistDelta = waists.length >= 2 ? Math.round((waists[waists.length - 1] - waists[0]) * 10) / 10 : 0;
  const avgArm = arms.length > 0 ? Math.round((arms.reduce((a, b) => a + b, 0) / arms.length) * 10) / 10 : 0;
  const avgKnee = knees.length > 0 ? Math.round((knees.reduce((a, b) => a + b, 0) / knees.length) * 10) / 10 : 0;

  const current = biometrics[selectedIdx] ?? biometrics[0];
  const prevWeight = selectedIdx > 0 ? toNumeric(biometrics[selectedIdx - 1]?.weight) : 0;
  const currWeight = toNumeric(current.weight);
  const weeklyWeightDiff =
    prevWeight > 0 && currWeight > 0 ? Math.round((currWeight - prevWeight) * 10) / 10 : null;

  const kneeRule =
    current.kneePain !== '' ? applyOsgoodKneeRule(toNumeric(current.kneePain)) : null;

  return (
    <div className="section-stack">
      {/* Biometric Summary KPIs */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Variation Poids</div>
          <div className="kpi-val" style={{ color: weightDelta <= 0 ? '#34d399' : '#fb923c' }}>
            {weightDelta > 0 ? `+${weightDelta}` : weightDelta} kg
          </div>
          <div className="kpi-sub">Cible : -0,4 à -0,5 kg/sem</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Tour de Taille</div>
          <div className="kpi-val" style={{ color: '#38bdf8' }}>
            {waistDelta > 0 ? `+${waistDelta}` : waistDelta} cm
          </div>
          <div className="kpi-sub">Nombril à jeun</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Bras Contracté</div>
          <div className="kpi-val">{avgArm > 0 ? `${avgArm} cm` : '—'}</div>
          <div className="kpi-sub">Maintien masse maigre</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Moy. Genou G</div>
          <div
            className="kpi-val"
            style={{ color: avgKnee >= 5 ? '#fb7185' : avgKnee >= 3 ? '#fbbf24' : '#34d399' }}
          >
            {knees.length > 0 ? `${avgKnee}/10` : '—'}
          </div>
          <div className="kpi-sub">Seuil Osgood ≤ 2/10</div>
        </div>
      </div>

      {/* Trend Chart */}
      <section className="card">
        <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Scale size={18} color="#fb923c" /> Courbe Poids & Tour de Taille (S17–S24)
        </h2>
        <BiometricsTrendChart biometrics={biometrics} />
      </section>

      {/* Week Selector */}
      <div className="pill-scroller">
        {biometrics.map((b, idx) => {
          const active = idx === selectedIdx;
          const filled = b.weight !== '' || b.waist !== '' || b.kneePain !== '';
          return (
            <button
              key={b.weekId}
              type="button"
              onClick={() => {
                triggerHapticTap();
                setSelectedIdx(idx);
              }}
              className={`week-pill ${active ? 'active' : ''}`}
            >
              <span className="week-pill-label" style={{ color: active ? '#fb923c' : '#f8fafc' }}>
                {b.weekId}
              </span>
              <span className="week-pill-meta" style={{ color: filled ? '#34d399' : undefined }}>
                {b.weight ? `${b.weight} kg` : 'À saisir'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Entry Form for Selected Week */}
      <section className="card section-stack">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900 }}>{current.weekLabel} — Bilan Dimanche</h3>
            <p style={{ margin: '2px 0 0', fontSize: 11.5, color: '#94a3b8' }}>
              À jeun le matin • Protéines 160–170 g/j • Carb Cycling
            </p>
          </div>
          {weeklyWeightDiff !== null && (
            <span className={`badge mono ${weeklyWeightDiff <= 0 ? 'badge-emerald' : 'badge-amber'}`}>
              Δ Semaine : {weeklyWeightDiff > 0 ? `+${weeklyWeightDiff}` : weeklyWeightDiff} kg
            </span>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10 }}>
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 4 }}>
              Date du relevé
            </label>
            <input
              type="date"
              value={current.date}
              onChange={(e) => onUpdateEntry(selectedIdx, { date: e.target.value })}
              className="field-input mono"
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#fb923c', marginBottom: 4 }}>
              Poids à jeun (kg)
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              placeholder="ex: 82.8"
              value={current.weight}
              onChange={(e) => onUpdateEntry(selectedIdx, { weight: e.target.value })}
              className="field-input mono"
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#38bdf8', marginBottom: 4 }}>
              Taille Nombril (cm)
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.5"
              placeholder="ex: 84.5"
              value={current.waist}
              onChange={(e) => onUpdateEntry(selectedIdx, { waist: e.target.value })}
              className="field-input mono"
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 4 }}>
              <Ruler size={12} /> Poitrine (cm)
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.5"
              placeholder="104"
              value={current.chest}
              onChange={(e) => onUpdateEntry(selectedIdx, { chest: e.target.value })}
              className="field-input mono"
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 4 }}>
              Bras (cm)
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              placeholder="39.2"
              value={current.arm}
              onChange={(e) => onUpdateEntry(selectedIdx, { arm: e.target.value })}
              className="field-input mono"
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 4 }}>
              Cuisse (cm)
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.5"
              placeholder="59.5"
              value={current.thigh}
              onChange={(e) => onUpdateEntry(selectedIdx, { thigh: e.target.value })}
              className="field-input mono"
            />
          </div>
        </div>

        {/* Knee & Lumbar Pain */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: '#cbd5e1', marginBottom: 4 }}>
              <HeartPulse size={13} color="#fb7185" /> Douleur Genou G (/10)
            </label>
            <select
              value={current.kneePain}
              onChange={(e) => onUpdateEntry(selectedIdx, { kneePain: e.target.value })}
              className="field-input mono"
            >
              <option value="">Sélectionner...</option>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => (
                <option key={v} value={String(v)}>
                  {v} / 10
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#cbd5e1', marginBottom: 4 }}>
              Douleur Lombaire (/10)
            </label>
            <select
              value={current.lumbarPain}
              onChange={(e) => onUpdateEntry(selectedIdx, { lumbarPain: e.target.value })}
              className="field-input mono"
            >
              <option value="">Sélectionner...</option>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => (
                <option key={v} value={String(v)}>
                  {v} / 10
                </option>
              ))}
            </select>
          </div>
        </div>

        {kneeRule && (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: 10,
              fontSize: 12,
              background:
                kneeRule.level === 'red'
                  ? 'var(--accent-rose-dim)'
                  : kneeRule.level === 'amber'
                  ? 'var(--accent-amber-dim)'
                  : 'var(--accent-emerald-dim)',
              color:
                kneeRule.level === 'red'
                  ? '#fda4af'
                  : kneeRule.level === 'amber'
                  ? '#fcd34d'
                  : '#6ee7b7',
            }}
          >
            <strong>{kneeRule.title} :</strong> {kneeRule.action}
          </div>
        )}

        {/* Nutrition & Creatine */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, alignItems: 'end' }}>
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 4 }}>
              Adhérence Nutrition (%)
            </label>
            <select
              value={current.nutritionAdherence}
              onChange={(e) => onUpdateEntry(selectedIdx, { nutritionAdherence: e.target.value })}
              className="field-input mono"
            >
              <option value="">—</option>
              {['100', '95', '90', '85', '80', '75', '70'].map((pct) => (
                <option key={pct} value={pct}>
                  {pct}%
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHapticTap();
              onUpdateEntry(selectedIdx, { creatineWater: !current.creatineWater });
            }}
            className="btn-secondary"
            style={{
              minHeight: 44,
              background: current.creatineWater ? 'var(--accent-emerald-dim)' : 'var(--bg-input)',
              borderColor: current.creatineWater ? 'rgba(16,185,129,0.5)' : 'var(--border-subtle)',
              color: current.creatineWater ? '#34d399' : '#94a3b8',
            }}
          >
            <Droplets size={16} />
            {current.creatineWater ? 'Créatine 5g + 3.5L : OUI' : 'Créatine + Eau : NON'}
          </button>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 4 }}>
            Observations Coach & Ressentis
          </label>
          <textarea
            rows={2}
            placeholder="Énergie, qualité sommeil, sensations genou, progression..."
            value={current.notes}
            onChange={(e) => onUpdateEntry(selectedIdx, { notes: e.target.value })}
            className="field-input"
            style={{ resize: 'vertical', minHeight: 68 }}
          />
        </div>

        {hasSyncConfigured && (
          <button
            type="button"
            onClick={() => {
              triggerHapticTap();
              onSyncNow();
            }}
            className="btn-primary"
          >
            <CloudUpload size={18} />
            Synchroniser Biométrie vers Google Sheet
          </button>
        )}
      </section>
    </div>
  );
}
