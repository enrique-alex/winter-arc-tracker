import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Info,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { ExerciseLog, ExerciseTemplate, SetEntry, WeekId } from '../types/workout';
import { triggerHapticTap } from '../utils/audio';
import {
  aggregateHybridSets,
  applyOsgoodKneeRule,
  buildDefaultSetLogs,
  computeEpley1RM,
  computeExerciseTonnage,
  computeProgressiveOverloadSuggestion,
  parseRepsRange,
  sanitizeDecimalInput,
  sanitizeIntegerInput,
  toNumeric,
} from '../utils/calculations';

interface ExerciseCardProps {
  weekId: WeekId;
  workoutIdx: number;
  exerciseIdx: number;
  exercise: ExerciseTemplate;
  log: ExerciseLog;
  allLogs: Record<string, ExerciseLog>;
  kneeScore: number;
  onUpdateLog: (next: ExerciseLog) => void;
  onStartRestTimer: (seconds: number, label: string) => void;
}

const RPE_OPTIONS = ['7', '7.5', '8', '8.5', '9', '9.5', '10'];

export function ExerciseCard({
  weekId,
  workoutIdx,
  exerciseIdx,
  exercise,
  log,
  allLogs,
  kneeScore,
  onUpdateLog,
  onStartRestTimer,
}: ExerciseCardProps) {
  const [showNotes, setShowNotes] = useState(false);

  const parsedReps = parseRepsRange(exercise.reps);
  const overload = computeProgressiveOverloadSuggestion(weekId, workoutIdx, exerciseIdx, exercise, allLogs);
  const osgood = exercise.isKneeSensitive ? applyOsgoodKneeRule(kneeScore) : null;

  const effectiveTargetWeight =
    osgood && osgood.weightFactor > 0 && log.targetWeight > 0
      ? Math.round(log.targetWeight * osgood.weightFactor * 2) / 2
      : log.targetWeight;

  const weightStep = exercise.weightStep > 0 ? exercise.weightStep : 2.5;
  const tonnage = computeExerciseTonnage(log);
  const currentWeightNum = toNumeric(log.actualWeight);
  const currentRepsNum = toNumeric(log.actualReps);
  const estimated1RM =
    !parsedReps.isTimed && currentWeightNum > 0 && currentRepsNum > 0
      ? computeEpley1RM(currentWeightNum, currentRepsNum)
      : 0;

  const adjustWeight = (delta: number) => {
    triggerHapticTap();
    const base = log.actualWeight !== '' ? toNumeric(log.actualWeight) : effectiveTargetWeight;
    const next = Math.max(0, Math.round((base + delta) * 4) / 4);
    onUpdateLog({
      ...log,
      actualWeight: String(next),
      status: log.done ? 'FAIT' : 'EN COURS',
      sheetNote: undefined,
      updatedAt: new Date().toISOString(),
    });
  };

  const adjustReps = (delta: number) => {
    triggerHapticTap();
    const base = log.actualReps !== '' ? toNumeric(log.actualReps) : parsedReps.max;
    const next = Math.max(1, Math.round(base + delta));
    onUpdateLog({
      ...log,
      actualReps: String(next),
      status: log.done ? 'FAIT' : 'EN COURS',
      sheetNote: undefined,
      updatedAt: new Date().toISOString(),
    });
  };

  const toggleDone = () => {
    triggerHapticTap();
    const nextDone = !log.done;

    const fallbackWeight =
      log.actualWeight !== ''
        ? log.actualWeight
        : effectiveTargetWeight > 0
        ? String(effectiveTargetWeight)
        : '';
    const fallbackReps = log.actualReps !== '' ? log.actualReps : String(parsedReps.max);

    let nextSetLogs: SetEntry[];
    if (!log.usePerSet) {
      nextSetLogs = buildDefaultSetLogs(log.sets, fallbackWeight, nextDone ? fallbackReps : log.actualReps).map((s) => ({
        ...s,
        done: nextDone,
      }));
    } else {
      nextSetLogs = log.setLogs.map((s) => ({
        ...s,
        weight: s.weight !== '' ? s.weight : fallbackWeight,
        reps: s.reps !== '' ? s.reps : fallbackReps,
        done: nextDone,
      }));
    }

    let nextActualWeight = fallbackWeight;
    let nextActualReps = fallbackReps;
    let nextSheetNote = log.sheetNote;

    if (log.usePerSet) {
      let best1RM = 0;
      nextSetLogs.forEach((s) => {
        const rm = computeEpley1RM(toNumeric(s.weight), toNumeric(s.reps));
        if (rm > best1RM) best1RM = rm;
      });
      const agg = aggregateHybridSets(nextSetLogs, log.sets, best1RM);
      if (agg.actualWeight !== '') nextActualWeight = agg.actualWeight;
      if (agg.actualReps !== '') nextActualReps = agg.actualReps;
      nextSheetNote = agg.sheetNote;
    }

    onUpdateLog({
      ...log,
      actualWeight: nextActualWeight,
      actualReps: nextActualReps,
      done: nextDone,
      status: nextDone ? 'FAIT' : 'À FAIRE',
      setLogs: nextSetLogs,
      sheetNote: nextSheetNote,
      updatedAt: new Date().toISOString(),
    });

    if (nextDone) {
      onStartRestTimer(exercise.restSeconds, `${exercise.name} (${exercise.rest})`);
    }
  };

  const togglePerSetMode = () => {
    triggerHapticTap();
    const nextPerSet = !log.usePerSet;
    const rapidWeight =
      log.actualWeight !== ''
        ? log.actualWeight
        : effectiveTargetWeight > 0
        ? String(effectiveTargetWeight)
        : '';
    const rapidReps = log.actualReps !== '' ? log.actualReps : String(parsedReps.max);

    let nextSets = log.setLogs;
    if (!nextSets || nextSets.length !== log.sets) {
      nextSets = buildDefaultSetLogs(log.sets, rapidWeight, rapidReps);
    } else if (nextPerSet) {
      const hasCustomSets = nextSets.some((s) => s.done || toNumeric(s.reps) > 0);
      nextSets = nextSets.map((s) =>
        hasCustomSets
          ? {
              ...s,
              weight: s.weight !== '' ? s.weight : rapidWeight,
              reps: s.reps !== '' ? s.reps : rapidReps,
            }
          : {
              ...s,
              weight: rapidWeight,
              reps: rapidReps,
            }
      );
    }
    onUpdateLog({
      ...log,
      usePerSet: nextPerSet,
      setLogs: nextSets,
    });
  };

  const updateSingleSet = (idx: number, patch: Partial<{ weight: string; reps: string; done: boolean }>) => {
    const nextSets = log.setLogs.map((s, i) => {
      if (i !== idx) return s;
      const updated = { ...s, ...patch };
      if (patch.done === true && updated.reps === '') {
        updated.reps = log.actualReps || String(parsedReps.max);
      }
      if (patch.done === true && updated.weight === '' && (log.actualWeight !== '' || effectiveTargetWeight > 0)) {
        updated.weight = log.actualWeight !== '' ? log.actualWeight : String(effectiveTargetWeight);
      }
      return updated;
    });
    const allSetsDone = nextSets.every((s) => s.done);
    const anySetDone = nextSets.some((s) => s.done);

    const active = nextSets.filter((s) => s.done || toNumeric(s.reps) > 0);
    let nextW = log.actualWeight;
    let nextR = log.actualReps;
    let nextNote = log.sheetNote;

    if (active.length > 0) {
      const totReps = active.reduce((a, s) => a + toNumeric(s.reps), 0);
      const totTon = active.reduce((a, s) => a + toNumeric(s.weight) * toNumeric(s.reps), 0);
      const hasExplicitZeroWeight = active.some((s) => s.weight === '0');
      if (totReps > 0) {
        nextR = String(Math.round((totReps / log.sets) * 10) / 10);
        if (totTon > 0) {
          nextW = String(Math.round((totTon / totReps) * 10) / 10);
        } else if (hasExplicitZeroWeight) {
          nextW = '0';
        }
      }
      let best1RM = 0;
      nextSets.forEach((s) => {
        const rm = computeEpley1RM(toNumeric(s.weight), toNumeric(s.reps));
        if (rm > best1RM) best1RM = rm;
      });
      nextNote = aggregateHybridSets(nextSets, log.sets, best1RM).sheetNote;
    } else {
      nextW = '';
      nextR = '';
      nextNote = '';
    }

    onUpdateLog({
      ...log,
      setLogs: nextSets,
      actualWeight: nextW,
      actualReps: nextR,
      done: allSetsDone,
      status: allSetsDone ? 'FAIT' : anySetDone || active.length > 0 ? 'EN COURS' : 'À FAIRE',
      sheetNote: nextNote,
      updatedAt: new Date().toISOString(),
    });

    if (patch.done === true) {
      triggerHapticTap();
      onStartRestTimer(exercise.restSeconds, `${exercise.name} • Série ${idx + 1}/${log.sets}`);
    }
  };

  return (
    <article
      className={`exercise-card ${log.done ? 'is-done' : ''} ${exercise.isAbAddOn ? 'is-ab' : ''} ${
        osgood?.disableQuads ? 'is-knee-blocked' : ''
      }`}
    >
      {/* Top Row: Badges + Order + Rest Timer quick launch */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span className={`badge ${exercise.isAbAddOn ? 'badge-amber' : 'badge-neutral'}`}>
            {exercise.isAbAddOn ? '+ABDO AJOUTÉ' : `EXO ${exerciseIdx + 1}`}
          </span>
          <span className="badge badge-sky">{exercise.muscleCategory}</span>
          {exercise.isKneeSensitive && (
            <span className="badge badge-emerald">Osgood-Proof</span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {exercise.isIsometric && exercise.isometricSeconds && (
            <button
              type="button"
              onClick={() => {
                triggerHapticTap();
                onStartRestTimer(exercise.isometricSeconds!, `Isométrie ${exercise.name}`);
              }}
              className="badge badge-orange"
              style={{ border: '1px solid rgba(249,115,22,0.4)', cursor: 'pointer' }}
            >
              <Flame size={11} /> Chrono {exercise.isometricSeconds}s
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              triggerHapticTap();
              onStartRestTimer(exercise.restSeconds, `Repos • ${exercise.name}`);
            }}
            className="badge badge-neutral"
            style={{ cursor: 'pointer' }}
            title="Lancer le chronomètre de repos"
          >
            <Clock size={11} /> {exercise.rest}
          </button>
        </div>
      </div>

      {/* Exercise Title & Target */}
      <div style={{ marginTop: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, lineHeight: 1.3, color: '#f8fafc' }}>
            {exercise.name}
          </h3>
          <button
            type="button"
            onClick={() => setShowNotes((s) => !s)}
            aria-label="Voir les conseils coach"
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: 'var(--bg-elevated)',
              color: showNotes ? '#fb923c' : '#94a3b8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Info size={16} />
          </button>
        </div>

        <div
          style={{
            marginTop: 6,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            fontSize: 12,
            color: '#cbd5e1',
          }}
        >
          <span className="mono" style={{ fontWeight: 700, color: '#fb923c' }}>
            {log.sets} × {exercise.reps}
          </span>
          <span style={{ color: '#475569' }}>•</span>
          <span>{exercise.technique}</span>
          {effectiveTargetWeight > 0 && (
            <>
              <span style={{ color: '#475569' }}>•</span>
              <span className="mono" style={{ color: '#38bdf8', fontWeight: 700 }}>
                Cible : {effectiveTargetWeight} kg
              </span>
            </>
          )}
        </div>
      </div>

      {/* Coach Notes Drawer */}
      {showNotes && (
        <div
          style={{
            marginTop: 10,
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--bg-input)',
            border: '1px solid var(--border-subtle)',
            fontSize: 12,
            color: '#cbd5e1',
            lineHeight: 1.5,
          }}
        >
          <strong style={{ color: '#fb923c' }}>Muscle ciblé :</strong> {exercise.muscle}
          <br />
          <strong style={{ color: '#38bdf8' }}>Consigne Coach :</strong> {exercise.notes}
        </div>
      )}

      {/* Osgood Safety Alert */}
      {osgood && osgood.level !== 'green' && (
        <div
          style={{
            marginTop: 10,
            padding: '8px 10px',
            borderRadius: 10,
            background: osgood.level === 'red' ? 'var(--accent-rose-dim)' : 'var(--accent-amber-dim)',
            border: `1px solid ${osgood.level === 'red' ? 'rgba(244,63,94,0.4)' : 'rgba(245,158,11,0.4)'}`,
            fontSize: 11.5,
            color: osgood.level === 'red' ? '#fda4af' : '#fcd34d',
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8,
          }}
        >
          <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{osgood.action}</span>
        </div>
      )}

      {/* Progressive Overload Hint Strip */}
      <div
        style={{
          marginTop: 10,
          padding: '8px 10px',
          borderRadius: 10,
          background: 'rgba(15, 23, 42, 0.7)',
          border: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: '#cbd5e1' }}>
          <Sparkles size={14} color={overload.type === 'increase_weight' ? '#34d399' : '#fb923c'} />
          <span style={{ fontWeight: 700, color: overload.type === 'increase_weight' ? '#34d399' : '#f8fafc' }}>
            {overload.badgeText}
          </span>
          {overload.prevSummary && (
            <span style={{ color: '#94a3b8' }}>({overload.prevSummary})</span>
          )}
        </div>

        {(estimated1RM > 0 || tonnage > 0) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }} className="mono">
            {tonnage > 0 && (
              <span style={{ fontSize: 11, color: '#38bdf8', fontWeight: 700 }}>
                {tonnage.toLocaleString('fr-FR')} kg
              </span>
            )}
            {estimated1RM > 0 && (
              <span
                style={{
                  fontSize: 10.5,
                  color: '#34d399',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                }}
              >
                <TrendingUp size={11} /> 1RM ~{estimated1RM}kg
              </span>
            )}
          </div>
        )}
      </div>

      {/* Mode Switch: Global Fast vs Per-Set Hybrid */}
      <div style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {log.usePerSet ? 'Saisie détaillée par série' : 'Saisie rapide globale'}
        </span>
        <button
          type="button"
          onClick={togglePerSetMode}
          style={{
            fontSize: 11.5,
            fontWeight: 700,
            color: '#38bdf8',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '4px 8px',
            borderRadius: 8,
            background: 'var(--accent-sky-dim)',
          }}
        >
          {log.usePerSet ? (
            <>
              Mode rapide <ChevronUp size={14} />
            </>
          ) : (
            <>
              Détail série par série <ChevronDown size={14} />
            </>
          )}
        </button>
      </div>

      {/* Hybrid Logging UI */}
      {!log.usePerSet ? (
        <div className="stepper-grid">
          {/* Weight Stepper */}
          <div className="stepper-box">
            <div className="stepper-label">
              <span>Charge Réelle (kg)</span>
              {effectiveTargetWeight > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHapticTap();
                    onUpdateLog({
                      ...log,
                      actualWeight: String(effectiveTargetWeight),
                      status: log.done ? 'FAIT' : 'EN COURS',
                      sheetNote: undefined,
                      updatedAt: new Date().toISOString(),
                    });
                  }}
                  style={{ fontSize: 10, color: '#fb923c', fontWeight: 800 }}
                >
                  Copier {effectiveTargetWeight}kg
                </button>
              )}
            </div>
            <div className="stepper-row">
              <button
                type="button"
                className="step-btn"
                onClick={() => adjustWeight(-weightStep)}
                aria-label={`Diminuer charge de ${weightStep} kg`}
              >
                −
              </button>
              <input
                type="text"
                inputMode="decimal"
                placeholder={effectiveTargetWeight > 0 ? String(effectiveTargetWeight) : '0'}
                value={log.actualWeight}
                onChange={(e) =>
                  onUpdateLog({
                    ...log,
                    actualWeight: sanitizeDecimalInput(e.target.value),
                    status: log.done ? 'FAIT' : 'EN COURS',
                    sheetNote: undefined,
                    updatedAt: new Date().toISOString(),
                  })
                }
                className="step-input"
              />
              <button
                type="button"
                className="step-btn"
                onClick={() => adjustWeight(weightStep)}
                aria-label={`Augmenter charge de ${weightStep} kg`}
              >
                +
              </button>
            </div>
          </div>

          {/* Reps / Seconds Stepper */}
          <div className="stepper-box">
            <div className="stepper-label">
              <span>{parsedReps.isTimed ? 'Temps tenu (sec)' : 'Reps / série'}</span>
              <button
                type="button"
                onClick={() => {
                  triggerHapticTap();
                  onUpdateLog({
                    ...log,
                    actualReps: String(parsedReps.max),
                    status: log.done ? 'FAIT' : 'EN COURS',
                    sheetNote: undefined,
                    updatedAt: new Date().toISOString(),
                  });
                }}
                style={{ fontSize: 10, color: '#38bdf8', fontWeight: 800 }}
              >
                Cible {parsedReps.max}
              </button>
            </div>
            <div className="stepper-row">
              <button
                type="button"
                className="step-btn"
                onClick={() => adjustReps(parsedReps.isTimed ? -5 : -1)}
                aria-label="Diminuer répétitions"
              >
                −
              </button>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder={String(parsedReps.max)}
                value={log.actualReps}
                onChange={(e) =>
                  onUpdateLog({
                    ...log,
                    actualReps: sanitizeIntegerInput(e.target.value),
                    status: log.done ? 'FAIT' : 'EN COURS',
                    sheetNote: undefined,
                    updatedAt: new Date().toISOString(),
                  })
                }
                className="step-input"
              />
              <button
                type="button"
                className="step-btn"
                onClick={() => adjustReps(parsedReps.isTimed ? 5 : 1)}
                aria-label="Augmenter répétitions"
              >
                +
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="perset-panel">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '44px 1fr 1fr 48px',
              gap: 8,
              fontSize: 10,
              fontWeight: 800,
              color: '#64748b',
              textTransform: 'uppercase',
              textAlign: 'center',
            }}
          >
            <span>Série</span>
            <span>Charge (kg)</span>
            <span>{parsedReps.isTimed ? 'Sec' : 'Reps'}</span>
            <span>Fait</span>
          </div>
          {log.setLogs.map((s, idx) => (
            <div key={s.setIndex} className="perset-row">
              <span className="mono" style={{ textAlign: 'center', fontSize: 13, fontWeight: 800, color: '#94a3b8' }}>
                S{s.setIndex}
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={s.weight}
                placeholder={effectiveTargetWeight > 0 ? String(effectiveTargetWeight) : '0'}
                onChange={(e) => updateSingleSet(idx, { weight: sanitizeDecimalInput(e.target.value) })}
                className="perset-input"
              />
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={s.reps}
                placeholder={String(parsedReps.max)}
                onChange={(e) => updateSingleSet(idx, { reps: sanitizeIntegerInput(e.target.value) })}
                className="perset-input"
              />
              <button
                type="button"
                onClick={() => updateSingleSet(idx, { done: !s.done })}
                className={`perset-check ${s.done ? 'checked' : ''}`}
                aria-label={`Valider série ${s.setIndex}`}
              >
                <Check size={18} strokeWidth={3} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* RPE Selector */}
      <div style={{ marginTop: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          RPE Ressenti (Effort perçu)
        </div>
        <div className="rpe-row">
          {RPE_OPTIONS.map((rpe) => {
            const active = log.actualRpe === rpe;
            return (
              <button
                key={rpe}
                type="button"
                onClick={() => {
                  triggerHapticTap();
                  onUpdateLog({
                    ...log,
                    actualRpe: active ? '' : rpe,
                    updatedAt: new Date().toISOString(),
                  });
                }}
                className={`rpe-pill ${active ? 'active' : ''}`}
              >
                {rpe}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Validate Button */}
      <div style={{ marginTop: 14 }}>
        <button
          type="button"
          onClick={toggleDone}
          className={`btn-validate ${log.done ? 'done' : ''}`}
        >
          <Check size={18} strokeWidth={3} />
          {log.done ? 'EXERCICE VALIDÉ (FAIT)' : `VALIDER & LANCER REPOS (${exercise.rest})`}
        </button>
      </div>
    </article>
  );
}
