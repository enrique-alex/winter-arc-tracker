import { BASE_WORKOUTS, WEEKS_META } from '../data/program';
import type { AppState, BiometricEntry, ExerciseLog } from '../types/workout';
import {
  buildDefaultSetLogs,
  buildInitialBiometrics,
  buildInitialLogs,
  computeExerciseTonnage,
  getSmartDefaultTarget,
} from '../utils/calculations';

const STORAGE_KEY = 'winter_arc_phase3_pwa_v1';

export function getDefaultAppState(): AppState {
  const logs = buildInitialLogs();
  const target = getSmartDefaultTarget(logs);
  return {
    activeTab: 'workout',
    selectedWeekId: target.weekId,
    selectedWorkoutIdx: target.workoutIdx,
    logs,
    biometrics: buildInitialBiometrics(),
    sessionKneeCheck: {},
    syncSettings: {
      scriptUrl: '',
      pin: '2026',
      autoSync: true,
      lastSyncStatus: 'idle',
    },
    pendingQueue: [],
  };
}

export function loadAppState(): AppState {
  const fallback = getDefaultAppState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const mergedLogs: Record<string, ExerciseLog> = { ...fallback.logs };
    if (parsed.logs) {
      Object.keys(parsed.logs).forEach((k) => {
        if (mergedLogs[k]) {
          mergedLogs[k] = {
            ...mergedLogs[k],
            ...parsed.logs![k],
            setLogs:
              parsed.logs![k].setLogs && parsed.logs![k].setLogs.length > 0
                ? parsed.logs![k].setLogs
                : mergedLogs[k].setLogs,
          };
        }
      });
    }

    const mergedBio: BiometricEntry[] = fallback.biometrics.map((b, idx) =>
      parsed.biometrics && parsed.biometrics[idx] ? { ...b, ...parsed.biometrics[idx] } : b
    );

    const smart = getSmartDefaultTarget(mergedLogs);

    return {
      activeTab: parsed.activeTab ?? 'workout',
      selectedWeekId: parsed.selectedWeekId ?? smart.weekId,
      selectedWorkoutIdx:
        typeof parsed.selectedWorkoutIdx === 'number' ? parsed.selectedWorkoutIdx : smart.workoutIdx,
      logs: mergedLogs,
      biometrics: mergedBio,
      sessionKneeCheck: parsed.sessionKneeCheck ?? {},
      syncSettings: { ...fallback.syncSettings, ...(parsed.syncSettings ?? {}) },
      pendingQueue: Array.isArray(parsed.pendingQueue) ? parsed.pendingQueue : [],
    };
  } catch (err) {
    console.warn('Impossible de charger les données locales:', err);
    return fallback;
  }
}

export function saveAppState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Erreur sauvegarde locale:', err);
  }
}

export function createDemoPopulatedState(current: AppState): AppState {
  const logs = buildInitialLogs();
  const biometrics = buildInitialBiometrics();

  // Populate S17 complete + S18 partial so user sees live 1RM, overload hints & charts
  BASE_WORKOUTS.forEach((wo, wIdx) => {
    wo.exercises.forEach((ex, eIdx) => {
      const k17 = `S17_${wIdx}_${eIdx}`;
      const baseW = logs[k17].targetWeight;
      const maxRep = Number(ex.reps.match(/\d+/g)?.slice(-1)[0] ?? 10);
      logs[k17] = {
        ...logs[k17],
        actualWeight: baseW > 0 ? String(baseW) : '',
        actualReps: String(maxRep),
        actualRpe: '8',
        status: 'FAIT',
        done: true,
        setLogs: buildDefaultSetLogs(logs[k17].sets, baseW > 0 ? baseW : '', maxRep).map((s) => ({
          ...s,
          done: true,
        })),
        updatedAt: new Date().toISOString(),
      };

      // Also populate S18 Lundi & Mardi so charts show progression
      if (wIdx <= 1) {
        const k18 = `S18_${wIdx}_${eIdx}`;
        const w18 = logs[k18].targetWeight;
        logs[k18] = {
          ...logs[k18],
          actualWeight: w18 > 0 ? String(w18) : '',
          actualReps: String(Math.max(8, maxRep - 1)),
          actualRpe: '8.5',
          status: 'FAIT',
          done: true,
          setLogs: buildDefaultSetLogs(logs[k18].sets, w18 > 0 ? w18 : '', Math.max(8, maxRep - 1)).map(
            (s) => ({ ...s, done: true })
          ),
          updatedAt: new Date().toISOString(),
        };
      }
    });
  });

  // Realistic biometrics S17-S19
  biometrics[0] = {
    ...biometrics[0],
    date: '2026-11-01',
    weight: '83.4',
    waist: '85.5',
    chest: '104.0',
    arm: '39.2',
    thigh: '59.5',
    kneePain: '2',
    lumbarPain: '1',
    nutritionAdherence: '95',
    creatineWater: true,
    notes: 'Bon calibrage S17. Chaise au mur très efficace avant le Bas A.',
  };
  biometrics[1] = {
    ...biometrics[1],
    date: '2026-11-08',
    weight: '82.9',
    waist: '84.8',
    chest: '104.2',
    arm: '39.2',
    thigh: '59.5',
    kneePain: '1',
    lumbarPain: '1',
    nutritionAdherence: '95',
    creatineWater: true,
    notes: '-0,5 kg propre, zéro douleur genou sur la presse pieds hauts !',
  };

  return {
    ...current,
    selectedWeekId: 'S18',
    selectedWorkoutIdx: 2,
    logs,
    biometrics,
    sessionKneeCheck: { S17_1: 2, S17_3: 1, S18_1: 1 },
  };
}

export function exportBackupJSON(state: AppState): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      program: 'Winter Arc Phase 3 (S17-S24)',
      logs: state.logs,
      biometrics: state.biometrics,
      sessionKneeCheck: state.sessionKneeCheck,
    },
    null,
    2
  );
}

export function exportWorkoutsCSV(logs: Record<string, ExerciseLog>): string {
  const headers = [
    'Semaine',
    'Jour',
    'Ordre',
    'Exercice',
    'Groupe',
    'Séries',
    'Reps Cible',
    'Cible (kg)',
    'Réel (kg)',
    'Reps Réelles',
    'RPE Réel',
    'Tonnage (kg)',
    'Statut',
    'Détail Séries',
  ];
  const rows: string[] = [headers.join(';')];

  WEEKS_META.forEach((week) => {
    BASE_WORKOUTS.forEach((wo, wIdx) => {
      wo.exercises.forEach((ex, eIdx) => {
        const log = logs[`${week.id}_${wIdx}_${eIdx}`];
        if (!log) return;
        const tonnage = computeExerciseTonnage(log);
        const cols = [
          week.tabLabel,
          wo.day,
          ex.isAbAddOn ? '+ABDO' : `Exo ${eIdx + 1}`,
          ex.name,
          ex.muscleCategory,
          String(log.sets),
          ex.reps,
          String(log.targetWeight),
          log.actualWeight,
          log.actualReps,
          log.actualRpe,
          String(tonnage),
          log.status,
          log.sheetNote ?? '',
        ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
        rows.push(cols.join(';'));
      });
    });
  });

  return '\uFEFF' + rows.join('\n');
}
