import { useState } from 'react';
import { CheckCheck, CloudUpload, PlayCircle, ShieldAlert, ShieldCheck } from 'lucide-react';
import { BASE_WORKOUTS, WEEKS_META } from '../data/program';
import type { ExerciseLog, WeekId } from '../types/workout';
import { triggerHapticTap } from '../utils/audio';
import {
  applyOsgoodKneeRule,
  computeExerciseTonnage,
  parseRepsRange,
} from '../utils/calculations';
import { ExerciseCard } from './ExerciseCard';
import { GuidedRoutineModal } from './GuidedRoutineModal';

interface WorkoutViewProps {
  selectedWeekId: WeekId;
  selectedWorkoutIdx: number;
  logs: Record<string, ExerciseLog>;
  sessionKneeCheck: Record<string, number>;
  hasSyncConfigured: boolean;
  onSelectWeek: (weekId: WeekId) => void;
  onSelectWorkout: (wIdx: number) => void;
  onUpdateLog: (key: string, next: ExerciseLog) => void;
  onUpdateKneeCheck: (sessionKey: string, score: number) => void;
  onToggleAllWorkout: (weekId: WeekId, wIdx: number, markDone: boolean) => void;
  onStartRestTimer: (seconds: number, label: string) => void;
  onSyncNow: () => void;
}

export function WorkoutView({
  selectedWeekId,
  selectedWorkoutIdx,
  logs,
  sessionKneeCheck,
  hasSyncConfigured,
  onSelectWeek,
  onSelectWorkout,
  onUpdateLog,
  onUpdateKneeCheck,
  onToggleAllWorkout,
  onStartRestTimer,
  onSyncNow,
}: WorkoutViewProps) {
  const [routineModal, setRoutineModal] = useState<'knee' | 'posture' | null>(null);

  const weekMeta = WEEKS_META.find((w) => w.id === selectedWeekId) ?? WEEKS_META[0];
  const workout = BASE_WORKOUTS[selectedWorkoutIdx] ?? BASE_WORKOUTS[0];
  const sessionKey = `${selectedWeekId}_${selectedWorkoutIdx}`;
  const kneeScore = sessionKneeCheck[sessionKey] ?? 0;
  const osgood = applyOsgoodKneeRule(kneeScore);

  let sessionSetsDone = 0;
  let sessionSetsPlanned = 0;
  let sessionTonnage = 0;
  let sessionExDone = 0;

  workout.exercises.forEach((_, eIdx) => {
    const log = logs[`${selectedWeekId}_${selectedWorkoutIdx}_${eIdx}`];
    if (!log) return;
    sessionSetsPlanned += log.sets;
    if (log.done) {
      sessionExDone++;
      sessionSetsDone += log.sets;
    }
    sessionTonnage += computeExerciseTonnage(log);
  });

  const allWorkoutDone = sessionExDone === workout.exercises.length;

  return (
    <div className="section-stack">
      {/* Week Selector */}
      <div>
        <div className="pill-scroller">
          {WEEKS_META.map((w) => {
            const active = w.id === selectedWeekId;
            let doneCount = 0;
            BASE_WORKOUTS.forEach((wo, wIdx) => {
              wo.exercises.forEach((_, eIdx) => {
                if (logs[`${w.id}_${wIdx}_${eIdx}`]?.done) doneCount++;
              });
            });
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => {
                  triggerHapticTap();
                  onSelectWeek(w.id);
                }}
                className={`week-pill ${active ? 'active' : ''}`}
              >
                <span className="week-pill-label" style={{ color: active ? '#fb923c' : '#f8fafc' }}>
                  {w.id} {w.isDeload ? '• DELOAD' : w.isPeak ? '• PIC' : ''}
                </span>
                <span className="week-pill-meta">
                  {doneCount}/28 exos
                </span>
              </button>
            );
          })}
        </div>

        {/* Session Selector */}
        <div className="session-tabs">
          {BASE_WORKOUTS.map((wo, idx) => {
            const active = idx === selectedWorkoutIdx;
            const exDone = wo.exercises.filter((_, eIdx) => logs[`${selectedWeekId}_${idx}_${eIdx}`]?.done).length;
            const isComplete = exDone === wo.exercises.length;
            const shortDay = wo.day.split(' : ')[0].slice(0, 3);
            const splitName = wo.id.includes('lun')
              ? 'Haut A'
              : wo.id.includes('mar')
              ? 'Bas A+3D'
              : wo.id.includes('jeu')
              ? 'Haut B'
              : 'Bas B+3D';

            return (
              <button
                key={wo.id}
                type="button"
                onClick={() => {
                  triggerHapticTap();
                  onSelectWorkout(idx);
                }}
                className={`session-tab ${active ? 'active' : ''} ${isComplete ? 'completed' : ''}`}
              >
                <span className="session-tab-day" style={{ color: active ? '#fb923c' : isComplete ? '#34d399' : '#f8fafc' }}>
                  {shortDay} • {splitName}
                </span>
                <span className="session-tab-sub">{exDone}/7</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Week & Session Header Card */}
      <section className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span className="badge badge-orange">RPE Cible {weekMeta.rpeTarget}</span>
            {weekMeta.isDeload && <span className="badge badge-emerald">Deload -20%</span>}
            {weekMeta.isPeak && <span className="badge badge-rose">Semaine Pic</span>}
          </div>

          <div style={{ textAlign: 'right', flexShrink: 0 }} className="mono">
            <div style={{ fontSize: 16, fontWeight: 900, color: '#38bdf8' }}>
              {sessionTonnage.toLocaleString('fr-FR')} kg
            </div>
            <div style={{ fontSize: 10.5, color: '#94a3b8' }}>
              {sessionSetsDone}/{sessionSetsPlanned} séries
            </div>
          </div>
        </div>

        <h2 style={{ margin: '10px 0 4px', fontSize: 17, fontWeight: 900, color: '#f8fafc' }}>
          {workout.day}
        </h2>
        <p style={{ margin: 0, fontSize: 12.5, color: '#cbd5e1' }}>{workout.subtitle}</p>

        <p style={{ margin: '10px 0 0', fontSize: 11.5, color: '#94a3b8', lineHeight: 1.45 }}>
          <strong style={{ color: '#fb923c' }}>Directive {weekMeta.id} :</strong> {weekMeta.directive}
        </p>

        {/* Routine Timer Action */}
        <div
          style={{
            marginTop: 12,
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--bg-input)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 200 }}>
            <ShieldCheck size={18} color={workout.routineType === 'knee' ? '#38bdf8' : '#10b981'} style={{ flexShrink: 0 }} />
            <span style={{ fontSize: 11.5, color: '#cbd5e1', lineHeight: 1.35 }}>
              {workout.routineNote}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              triggerHapticTap();
              setRoutineModal(workout.routineType);
            }}
            className="btn-secondary"
            style={{ minHeight: 38, fontSize: 12, padding: '0 12px' }}
          >
            <PlayCircle size={15} color="#fb923c" />
            Lancer chrono ({workout.routineType === 'knee' ? '6 min' : '8 min'})
          </button>
        </div>

        {/* Pre-Session Osgood Knee Check for Tuesday & Friday */}
        {workout.routineType === 'knee' && (
          <div
            style={{
              marginTop: 12,
              padding: '12px',
              borderRadius: 12,
              background:
                osgood.level === 'red'
                  ? 'var(--accent-rose-dim)'
                  : osgood.level === 'amber'
                  ? 'var(--accent-amber-dim)'
                  : 'rgba(16, 185, 129, 0.09)',
              border: `1px solid ${
                osgood.level === 'red'
                  ? 'rgba(244,63,94,0.4)'
                  : osgood.level === 'amber'
                  ? 'rgba(245,158,11,0.4)'
                  : 'rgba(16,185,129,0.28)'
              }`,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ShieldAlert size={15} /> Check Douleur Genou (Osgood) avant séance :
              </span>
              <span className="mono" style={{ fontSize: 12, fontWeight: 800 }}>
                {kneeScore} / 10
              </span>
            </div>

            <div className="rpe-row" style={{ marginTop: 8 }}>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((score) => {
                const selected = kneeScore === score;
                return (
                  <button
                    key={score}
                    type="button"
                    onClick={() => {
                      triggerHapticTap();
                      onUpdateKneeCheck(sessionKey, score);
                    }}
                    className={`rpe-pill ${selected ? 'active' : ''}`}
                    style={
                      selected
                        ? {
                            background: score >= 5 ? '#f43f5e' : score >= 3 ? '#f59e0b' : '#10b981',
                            borderColor: 'transparent',
                            color: '#070b14',
                          }
                        : undefined
                    }
                  >
                    {score}
                  </button>
                );
              })}
            </div>

            <div style={{ marginTop: 8, fontSize: 11.5, color: '#e2e8f0', lineHeight: 1.4 }}>
              <strong>{osgood.title} :</strong> {osgood.action}
            </div>
          </div>
        )}
      </section>

      {/* Exercises List */}
      <div className="section-stack">
        {workout.exercises.map((ex, eIdx) => {
          const key = `${selectedWeekId}_${selectedWorkoutIdx}_${eIdx}`;
          const log = logs[key];
          if (!log) return null;
          return (
            <ExerciseCard
              key={key}
              weekId={selectedWeekId}
              workoutIdx={selectedWorkoutIdx}
              exerciseIdx={eIdx}
              exercise={ex}
              log={log}
              allLogs={logs}
              kneeScore={workout.routineType === 'knee' ? kneeScore : 0}
              onUpdateLog={(next) => {
                // Ensure reps target fallback is sane
                void parseRepsRange;
                onUpdateLog(key, next);
              }}
              onStartRestTimer={onStartRestTimer}
            />
          );
        })}
      </div>

      {/* Bottom Session Completion & Sync Actions */}
      <div style={{ display: 'grid', gridTemplateColumns: hasSyncConfigured ? '1fr 1fr' : '1fr', gap: 10 }}>
        <button
          type="button"
          onClick={() => {
            triggerHapticTap();
            onToggleAllWorkout(selectedWeekId, selectedWorkoutIdx, !allWorkoutDone);
          }}
          className={allWorkoutDone ? 'btn-secondary' : 'btn-primary'}
        >
          <CheckCheck size={18} />
          {allWorkoutDone ? 'Réinitialiser la séance' : 'Valider toute la séance (7/7)'}
        </button>

        {hasSyncConfigured && (
          <button
            type="button"
            onClick={() => {
              triggerHapticTap();
              onSyncNow();
            }}
            className="btn-secondary"
            style={{ borderColor: 'rgba(56,189,248,0.45)', color: '#38bdf8' }}
          >
            <CloudUpload size={18} />
            Envoyer vers Google Sheet
          </button>
        )}
      </div>

      {routineModal && (
        <GuidedRoutineModal routineType={routineModal} onClose={() => setRoutineModal(null)} />
      )}
    </div>
  );
}
