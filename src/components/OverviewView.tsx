import { useState } from 'react';
import { Activity, ArrowRight, Award, BarChart3, ShieldAlert } from 'lucide-react';
import { PROTOCOL_CARDS, WEEKS_META } from '../data/program';
import type { BiometricEntry, ExerciseLog, WeekId } from '../types/workout';
import { triggerHapticTap } from '../utils/audio';
import { computeGlobalStats, computeMuscleVolumeForWeek } from '../utils/calculations';
import { Lift1RMChart, TonnageChart } from './Charts';

interface OverviewViewProps {
  selectedWeekId: WeekId;
  logs: Record<string, ExerciseLog>;
  biometrics: BiometricEntry[];
  onOpenWeek: (weekId: WeekId) => void;
}

export function OverviewView({ selectedWeekId, logs, biometrics, onOpenWeek }: OverviewViewProps) {
  const [volumeWeek, setVolumeWeek] = useState<WeekId>(selectedWeekId);
  const stats = computeGlobalStats(logs, biometrics);
  const muscleVolume = computeMuscleVolumeForWeek(volumeWeek, logs);

  return (
    <div className="section-stack">
      {/* Global KPIs */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Complétion Phase 3</div>
          <div className="kpi-val" style={{ color: '#fb923c' }}>
            {stats.globalCompletionPct.toFixed(1)}%
          </div>
          <div className="kpi-sub">
            {stats.completedExercises} / {stats.totalExercises} exos validés
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Séries Validées</div>
          <div className="kpi-val" style={{ color: '#34d399' }}>
            {stats.totalSetsCompleted}
          </div>
          <div className="kpi-sub">sur {stats.totalSetsPlanned} prévues</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Tonnage Cumulé</div>
          <div className="kpi-val" style={{ color: '#38bdf8' }}>
            {(stats.totalTonnage / 1000).toFixed(1)}t
          </div>
          <div className="kpi-sub">{stats.totalTonnage.toLocaleString('fr-FR')} kg soulevés</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Abdos & Séances</div>
          <div className="kpi-val">
            {stats.muscuSessionsCompleted}
            <span style={{ fontSize: 14, color: '#64748b' }}>/32</span>
          </div>
          <div className="kpi-sub">
            {stats.abBlocksCompleted}/{stats.abBlocksPlanned} blocs +ABDO
          </div>
        </div>
      </div>

      {/* Tonnage Chart */}
      <section className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <BarChart3 size={18} color="#fb923c" /> Volume Tonnage Hebdomadaire (S17–S24)
          </h2>
          <span className="badge badge-sky">S24 Deload</span>
        </div>
        <TonnageChart weeklyStats={stats.weeklyStats} />
      </section>

      {/* 1RM Progression Chart */}
      <section className="card">
        <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Award size={18} color="#10b981" /> Force Réelle & 1RM Estimé (Epley)
        </h2>
        <Lift1RMChart logs={logs} />
      </section>

      {/* Weekly Muscle Volume Breakdown */}
      <section className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={18} color="#38bdf8" /> Séries Effectives par Muscle
          </h2>
          <select
            value={volumeWeek}
            onChange={(e) => setVolumeWeek(e.target.value as WeekId)}
            className="field-input"
            style={{ width: 'auto', minHeight: 36, padding: '4px 10px', fontSize: 12, fontWeight: 700 }}
          >
            {WEEKS_META.map((w) => (
              <option key={w.id} value={w.id}>
                {w.tabLabel}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))', gap: 10 }}>
          {muscleVolume.map((mv) => {
            const pct = mv.plannedSets > 0 ? Math.round((mv.completedSets / mv.plannedSets) * 100) : 0;
            return (
              <div
                key={mv.category}
                style={{
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  padding: '10px 12px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
                  <span>{mv.category}</span>
                  <span className="mono" style={{ color: pct === 100 ? '#34d399' : '#fb923c' }}>
                    {mv.completedSets}/{mv.plannedSets}
                  </span>
                </div>
                <div
                  style={{
                    height: 6,
                    borderRadius: 99,
                    background: 'rgba(148,163,184,0.14)',
                    marginTop: 8,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${pct}%`,
                      background: pct === 100 ? '#10b981' : '#f97316',
                      borderRadius: 99,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Weekly Progression Matrix */}
      <section className="card">
        <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800 }}>
          Matrice de Progression (S17 à S24)
        </h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {stats.weeklyStats.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => {
                triggerHapticTap();
                onOpenWeek(w.id);
              }}
              style={{
                width: '100%',
                textAlign: 'left',
                padding: '12px 14px',
                borderRadius: 14,
                background: 'var(--bg-input)',
                border: `1px solid ${w.completionPct === 100 ? 'rgba(16,185,129,0.4)' : 'var(--border-subtle)'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13.5, fontWeight: 800, color: '#f8fafc' }}>{w.tabLabel}</span>
                  <span className="badge badge-neutral">RPE {w.rpeTarget}</span>
                  {w.isPeak && <span className="badge badge-rose">Pic</span>}
                  {w.isDeload && <span className="badge badge-emerald">Deload</span>}
                </div>
                <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 4 }}>
                  {w.setsDone}/{w.setsTotal} séries • {w.tonnage.toLocaleString('fr-FR')} kg • {w.cardioPlan}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                <div style={{ textAlign: 'right' }} className="mono">
                  <div style={{ fontSize: 14, fontWeight: 900, color: w.completionPct === 100 ? '#34d399' : '#fb923c' }}>
                    {w.completionPct}%
                  </div>
                  <div style={{ fontSize: 10, color: '#64748b' }}>{w.muscuDone}/4 séances</div>
                </div>
                <ArrowRight size={16} color="#64748b" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Protocol Cards */}
      <section className="section-stack">
        <h2 style={{ margin: '4px 0 0', fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldAlert size={18} color="#fb923c" /> Protocoles Winter Arc
        </h2>
        {PROTOCOL_CARDS.map((card) => (
          <article key={card.id} className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span className={`badge badge-${card.accent}`}>{card.badge}</span>
              <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 800 }}>{card.title}</h3>
            </div>
            <p style={{ margin: '0 0 10px', fontSize: 12.5, color: '#cbd5e1', lineHeight: 1.5 }}>{card.summary}</p>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: '#94a3b8', lineHeight: 1.6 }}>
              {card.bullets.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
          </article>
        ))}
      </section>
    </div>
  );
}
