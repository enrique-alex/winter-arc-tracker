import { BASE_WORKOUTS, WEEKS_META } from '../data/program';
import type { AppState, BiometricEntry, ExerciseLog, SetEntry } from '../types/workout';
import {
  buildDefaultSetLogs,
  buildInitialBiometrics,
  buildInitialLogs,
  computeExerciseTonnage,
  getSmartDefaultTarget,
  normalizeRpeValue,
} from '../utils/calculations';

const STORAGE_KEY = 'winter_arc_phase3_pwa_v1';

const VALID_STATUSES = new Set(['À FAIRE', 'EN COURS', 'FAIT', 'SAUTÉ']);
const VALID_TABS = new Set(['workout', 'overview', 'biometrics', 'settings']);
const VALID_WEEKS = new Set(WEEKS_META.map((w) => w.id));

function sanitizeSetLogs(rawSets: unknown, fallbackSets: SetEntry[]): SetEntry[] {
  if (!Array.isArray(rawSets) || rawSets.length === 0) return fallbackSets;
  return rawSets.slice(0, 10).map((s, idx) => {
    const obj = s && typeof s === 'object' ? (s as Record<string, unknown>) : {};
    return {
      setIndex: idx + 1,
      weight: typeof obj.weight === 'string' || typeof obj.weight === 'number' ? String(obj.weight).slice(0, 12) : '',
      reps: typeof obj.reps === 'string' || typeof obj.reps === 'number' ? String(obj.reps).slice(0, 8) : '',
      done: Boolean(obj.done),
    };
  });
}

function sanitizeExerciseLog(raw: unknown, base: ExerciseLog): ExerciseLog {
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  const statusStr = typeof obj.status === 'string' && VALID_STATUSES.has(obj.status)
    ? (obj.status as ExerciseLog['status'])
    : base.status;
  return {
    ...base,
    actualWeight:
      typeof obj.actualWeight === 'string' || typeof obj.actualWeight === 'number'
        ? String(obj.actualWeight).slice(0, 12)
        : base.actualWeight,
    actualReps:
      typeof obj.actualReps === 'string' || typeof obj.actualReps === 'number'
        ? String(obj.actualReps).slice(0, 12)
        : base.actualReps,
    actualRpe: normalizeRpeValue(
      typeof obj.actualRpe === 'string' || typeof obj.actualRpe === 'number' ? obj.actualRpe : base.actualRpe
    ),
    status: statusStr,
    done: statusStr === 'FAIT' || Boolean(obj.done),
    usePerSet: Boolean(obj.usePerSet),
    setLogs: sanitizeSetLogs(obj.setLogs, base.setLogs),
    sheetNote: typeof obj.sheetNote === 'string' ? obj.sheetNote.slice(0, 600) : base.sheetNote,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt.slice(0, 40) : base.updatedAt,
  };
}

function sanitizeBiometricEntry(raw: unknown, base: BiometricEntry): BiometricEntry {
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  const str = (k: keyof BiometricEntry, maxLen = 20) => {
    const val = obj[k];
    return typeof val === 'string' || typeof val === 'number' ? String(val).slice(0, maxLen) : String(base[k] ?? '');
  };
  return {
    ...base,
    date: str('date', 20),
    weight: str('weight', 12),
    waist: str('waist', 12),
    chest: str('chest', 12),
    arm: str('arm', 12),
    thigh: str('thigh', 12),
    kneePain: str('kneePain', 8),
    lumbarPain: str('lumbarPain', 8),
    nutritionAdherence: str('nutritionAdherence', 8),
    creatineWater: typeof obj.creatineWater === 'boolean' ? obj.creatineWater : base.creatineWater,
    notes: str('notes', 800),
  };
}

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
      sheetUrl: '',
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

    if (parsed.logs && typeof parsed.logs === 'object') {
      for (const k of Object.keys(mergedLogs)) {
        if (Object.prototype.hasOwnProperty.call(parsed.logs, k)) {
          mergedLogs[k] = sanitizeExerciseLog(parsed.logs[k], mergedLogs[k]);
        }
      }
    }

    const mergedBio: BiometricEntry[] = fallback.biometrics.map((b, idx) =>
      Array.isArray(parsed.biometrics) && parsed.biometrics[idx]
        ? sanitizeBiometricEntry(parsed.biometrics[idx], b)
        : b
    );

    const safeKneeCheck: Record<string, number> = {};
    if (parsed.sessionKneeCheck && typeof parsed.sessionKneeCheck === 'object') {
      for (const [k, v] of Object.entries(parsed.sessionKneeCheck)) {
        if (/^S(1[7-9]|2[0-4])_[0-3]$/.test(k) && typeof v === 'number' && Number.isFinite(v)) {
          safeKneeCheck[k] = Math.max(0, Math.min(10, Math.round(v)));
        }
      }
    }

    const rawSync =
      parsed.syncSettings && typeof parsed.syncSettings === 'object'
        ? (parsed.syncSettings as unknown as Record<string, unknown>)
        : {};
    const syncStatusRaw = rawSync.lastSyncStatus;
    const validSyncStatus =
      syncStatusRaw === 'idle' || syncStatusRaw === 'syncing' || syncStatusRaw === 'ok' || syncStatusRaw === 'error'
        ? syncStatusRaw
        : fallback.syncSettings.lastSyncStatus;

    const smart = getSmartDefaultTarget(mergedLogs);

    return {
      activeTab:
        typeof parsed.activeTab === 'string' && VALID_TABS.has(parsed.activeTab)
          ? parsed.activeTab
          : 'workout',
      selectedWeekId:
        typeof parsed.selectedWeekId === 'string' && VALID_WEEKS.has(parsed.selectedWeekId)
          ? parsed.selectedWeekId
          : smart.weekId,
      selectedWorkoutIdx:
        typeof parsed.selectedWorkoutIdx === 'number' &&
        Number.isInteger(parsed.selectedWorkoutIdx) &&
        parsed.selectedWorkoutIdx >= 0 &&
        parsed.selectedWorkoutIdx <= 3
          ? parsed.selectedWorkoutIdx
          : smart.workoutIdx,
      logs: mergedLogs,
      biometrics: mergedBio,
      sessionKneeCheck: safeKneeCheck,
      syncSettings: {
        scriptUrl: typeof rawSync.scriptUrl === 'string' ? rawSync.scriptUrl.slice(0, 500) : fallback.syncSettings.scriptUrl,
        sheetUrl: typeof rawSync.sheetUrl === 'string' ? rawSync.sheetUrl.slice(0, 500) : fallback.syncSettings.sheetUrl,
        pin: typeof rawSync.pin === 'string' ? rawSync.pin.slice(0, 64) : fallback.syncSettings.pin,
        autoSync: typeof rawSync.autoSync === 'boolean' ? rawSync.autoSync : fallback.syncSettings.autoSync,
        lastSyncedAt: typeof rawSync.lastSyncedAt === 'string' ? rawSync.lastSyncedAt.slice(0, 64) : undefined,
        lastSyncStatus: validSyncStatus,
        lastSyncMessage:
          typeof rawSync.lastSyncMessage === 'string' ? rawSync.lastSyncMessage.slice(0, 300) : undefined,
      },
      pendingQueue: Array.isArray(parsed.pendingQueue) ? parsed.pendingQueue.slice(-25) : [],
    };
  } catch (err) {
    console.warn('Impossible de charger les données locales:', err);
    return fallback;
  }
}

export function validateAndSanitizeBackupJSON(
  raw: string,
  currentLogs: Record<string, ExerciseLog>,
  currentBiometrics: BiometricEntry[],
  currentKneeCheck: Record<string, number>
): {
  logs: Record<string, ExerciseLog>;
  biometrics: BiometricEntry[];
  sessionKneeCheck: Record<string, number>;
} {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Format JSON invalide');
  }
  const obj = parsed as Record<string, unknown>;
  if (!obj.logs || typeof obj.logs !== 'object' || Array.isArray(obj.logs) || !Array.isArray(obj.biometrics)) {
    throw new Error('Structure JSON invalide');
  }

  const nextLogs: Record<string, ExerciseLog> = { ...currentLogs };
  const rawLogs = obj.logs as Record<string, unknown>;
  for (const k of Object.keys(currentLogs)) {
    if (Object.prototype.hasOwnProperty.call(rawLogs, k)) {
      nextLogs[k] = sanitizeExerciseLog(rawLogs[k], currentLogs[k]);
    }
  }

  const nextBio: BiometricEntry[] = currentBiometrics.map((b, idx) =>
    obj.biometrics && Array.isArray(obj.biometrics) && obj.biometrics[idx]
      ? sanitizeBiometricEntry(obj.biometrics[idx], b)
      : b
  );

  const nextKnee: Record<string, number> = { ...currentKneeCheck };
  if (obj.sessionKneeCheck && typeof obj.sessionKneeCheck === 'object' && !Array.isArray(obj.sessionKneeCheck)) {
    for (const [k, v] of Object.entries(obj.sessionKneeCheck as Record<string, unknown>)) {
      if (/^S(1[7-9]|2[0-4])_[0-3]$/.test(k) && typeof v === 'number' && Number.isFinite(v)) {
        nextKnee[k] = Math.max(0, Math.min(10, Math.round(v)));
      }
    }
  }

  return {
    logs: nextLogs,
    biometrics: nextBio,
    sessionKneeCheck: nextKnee,
  };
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

export function escapeCSVCell(val: string | number | undefined): string {
  const s = String(val ?? '');
  const trimmed = s.replace(/^\s+/, '');
  const safe = trimmed.length > 0 && /^[=+\-@\t\r]/.test(trimmed) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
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
        ].map((v) => escapeCSVCell(v));
        rows.push(cols.join(';'));
      });
    });
  });

  return '\uFEFF' + rows.join('\n');
}
