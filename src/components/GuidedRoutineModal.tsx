import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronRight, Pause, Play, ShieldCheck, X } from 'lucide-react';
import { playTimerFinishedChime, triggerHapticTap } from '../utils/audio';

interface RoutineStep {
  title: string;
  detail: string;
  durationSeconds: number;
}

const KNEE_WARMUP_STEPS: RoutineStep[] = [
  {
    title: 'Chaise au mur 60° — Série 1/3',
    detail: 'Dos plaqué au mur, angle genoux à ~60°, tibias verticaux. Effet analgésique sur le tendon rotulien.',
    durationSeconds: 40,
  },
  {
    title: 'Repos court — Relâchement',
    detail: 'Marche 20 secondes et détends les quadriceps.',
    durationSeconds: 20,
  },
  {
    title: 'Chaise au mur 60° — Série 2/3',
    detail: 'Maintien statique fluide, respiration abdominale calme.',
    durationSeconds: 40,
  },
  {
    title: 'Repos court — Relâchement',
    detail: 'Prépare la dernière isométrie.',
    durationSeconds: 20,
  },
  {
    title: 'Chaise au mur 60° — Série 3/3',
    detail: 'Dernier bloc analgésique : le genou doit se sentir chaud et lubrifié.',
    durationSeconds: 40,
  },
  {
    title: 'Élévations tibiales contre le mur (2×20)',
    detail: 'Fesses contre le mur, lève les pointes de pieds vers les tibias pour activer le tibial antérieur.',
    durationSeconds: 60,
  },
  {
    title: 'Mobilité cheville au mur (2×10/côté)',
    detail: 'Genou vers le mur en gardant le talon collé au sol.',
    durationSeconds: 60,
  },
];

const POSTURE_ROUTINE_STEPS: RoutineStep[] = [
  {
    title: 'Étirement actif Psoas — Côté Gauche',
    detail: 'Fente au sol, fessier contracté + rétroversion du bassin (rentre les fesses) pour libérer le psoas.',
    durationSeconds: 30,
  },
  {
    title: 'Étirement actif Psoas — Côté Droit',
    detail: 'Fessier contracté + buste droit, sans cambrer les lombaires.',
    durationSeconds: 30,
  },
  {
    title: 'Étirement Psoas — 2e passage (Gauche + Droit)',
    detail: '30s par côté : respire profondément par le nez.',
    durationSeconds: 60,
  },
  {
    title: 'Dead Bug / Bird-Dog Contrôlé (2×12)',
    detail: 'Bas du dos plaqué au sol en permanence, mouvement lent des bras/jambes opposés.',
    durationSeconds: 90,
  },
  {
    title: 'Pont Fessier / Planche Active (2×15 ou 2×45s)',
    detail: 'Active les fessiers et verrouille le gainage profond en fin de séance Haut.',
    durationSeconds: 90,
  },
];

interface GuidedRoutineModalProps {
  routineType: 'knee' | 'posture';
  onClose: () => void;
}

export function GuidedRoutineModal({ routineType, onClose }: GuidedRoutineModalProps) {
  const steps = routineType === 'knee' ? KNEE_WARMUP_STEPS : POSTURE_ROUTINE_STEPS;
  const [stepIdx, setStepIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(steps[0].durationSeconds);
  const [running, setRunning] = useState(true);
  const [completed, setCompleted] = useState(false);
  const [targetEndMs, setTargetEndMs] = useState<number | null>(() => Date.now() + steps[0].durationSeconds * 1000);

  const currentStep = steps[stepIdx];

  useEffect(() => {
    if (!running || completed || !targetEndMs) return;
    const syncTick = () => {
      const left = Math.max(0, Math.ceil((targetEndMs - Date.now()) / 1000));
      if (left <= 0) {
        playTimerFinishedChime();
        if (stepIdx < steps.length - 1) {
          const next = stepIdx + 1;
          const nextDur = steps[next].durationSeconds;
          setStepIdx(next);
          setSecondsLeft(nextDur);
          setTargetEndMs(Date.now() + nextDur * 1000);
        } else {
          setSecondsLeft(0);
          setCompleted(true);
          setRunning(false);
          setTargetEndMs(null);
        }
      } else {
        setSecondsLeft(left);
      }
    };
    const id = window.setInterval(syncTick, 300);
    window.addEventListener('visibilitychange', syncTick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('visibilitychange', syncTick);
    };
  }, [running, completed, stepIdx, steps, targetEndMs]);

  const handleToggleRun = () => {
    triggerHapticTap();
    if (running) {
      setRunning(false);
      setTargetEndMs(null);
    } else {
      setRunning(true);
      setTargetEndMs(Date.now() + secondsLeft * 1000);
    }
  };

  const handleNext = () => {
    triggerHapticTap();
    if (stepIdx < steps.length - 1) {
      const next = stepIdx + 1;
      const nextDur = steps[next].durationSeconds;
      setStepIdx(next);
      setSecondsLeft(nextDur);
      setTargetEndMs(running ? Date.now() + nextDur * 1000 : null);
    } else {
      setCompleted(true);
      setRunning(false);
      setTargetEndMs(null);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Timer Routine Guidée">
      <div className="modal-sheet">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={20} color={routineType === 'knee' ? '#38bdf8' : '#10b981'} />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
              {routineType === 'knee' ? 'Échauffement Genou (6 min)' : 'Routine Posturale (8 min)'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--bg-elevated)', color: '#cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 4, marginBottom: 16 }}>
          {steps.map((_, idx) => (
            <div
              key={idx}
              style={{
                flex: 1,
                height: 5,
                borderRadius: 99,
                background:
                  idx < stepIdx || completed
                    ? '#10b981'
                    : idx === stepIdx
                    ? '#f97316'
                    : 'rgba(148,163,184,0.2)',
              }}
            />
          ))}
        </div>

        {completed ? (
          <div style={{ textAlign: 'center', padding: '18px 8px' }}>
            <CheckCircle2 size={46} color="#10b981" style={{ margin: '0 auto 10px' }} />
            <div style={{ fontSize: 18, fontWeight: 900, color: '#34d399' }}>Routine terminée !</div>
            <p style={{ fontSize: 13, color: '#cbd5e1', marginTop: 6 }}>
              {routineType === 'knee'
                ? 'Tendon rotulien prêt. Respecte la règle de décision douleur sur tes séries.'
                : 'Colonne décompressée et psoas relâché. Belle séance !'}
            </p>
            <button type="button" onClick={onClose} className="btn-primary" style={{ width: '100%', marginTop: 14 }}>
              Fermer et continuer
            </button>
          </div>
        ) : (
          <div>
            <div className="badge badge-orange" style={{ marginBottom: 10 }}>
              Étape {stepIdx + 1} / {steps.length}
            </div>
            <div style={{ fontSize: 17, fontWeight: 800, color: '#f8fafc' }}>{currentStep.title}</div>
            <p style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.5, margin: '8px 0 18px' }}>
              {currentStep.detail}
            </p>

            <div
              style={{
                background: 'var(--bg-input)',
                borderRadius: 16,
                padding: '18px 14px',
                textAlign: 'center',
                border: '1px solid var(--border-subtle)',
                marginBottom: 16,
              }}
            >
              <div className="mono" style={{ fontSize: 44, fontWeight: 900, color: '#fb923c' }}>
                {secondsLeft}s
              </div>
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                {running ? 'Décompte actif' : 'En pause'}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button
                type="button"
                onClick={handleToggleRun}
                className="btn-secondary"
              >
                {running ? <Pause size={16} /> : <Play size={16} />}
                {running ? 'Pause' : 'Reprendre'}
              </button>
              <button type="button" onClick={handleNext} className="btn-primary">
                Étape suivante <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
