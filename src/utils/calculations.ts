import { BASE_WORKOUTS, WEEKS_META } from '../data/program';
import type {
  BiometricEntry,
  ExerciseLog,
  ExerciseTemplate,
  GlobalStats,
  MuscleCategory,
  SetEntry,
  WeekId,
  WeeklyStat,
} from '../types/workout';

export function buildDefaultSetLogs(sets: number, weight: number | string, reps: number | string): SetEntry[] {
  const wStr = weight !== '' && Number(weight) > 0 ? String(weight) : '';
  const rStr = reps !== '' && Number(reps) > 0 ? String(reps) : '';
  return Array.from({ length: sets }, (_, idx) => ({
    setIndex: idx + 1,
    weight: wStr,
    reps: rStr,
    done: false,
  }));
}

export function buildInitialLogs(): Record<string, ExerciseLog> {
  const logs: Record<string, ExerciseLog> = {};
  WEEKS_META.forEach((week) => {
    BASE_WORKOUTS.forEach((wo, wIdx) => {
      wo.exercises.forEach((ex, eIdx) => {
        const key = `${week.id}_${wIdx}_${eIdx}`;
        const sets = week.isDeload ? Math.max(2, ex.sets - 1) : ex.sets;
        let targetWeight = 0;
        if (ex.defaultWeight > 0) {
          const rawWeight = week.isDeload
            ? ex.defaultWeight * 0.8
            : ex.defaultWeight + week.stepIndex * ex.weightStep;
          targetWeight = Math.round(rawWeight * 2) / 2;
        }
        logs[key] = {
          sets,
          targetWeight,
          actualWeight: '',
          actualReps: '',
          actualRpe: '',
          status: 'À FAIRE',
          done: false,
          usePerSet: false,
          setLogs: buildDefaultSetLogs(sets, targetWeight > 0 ? targetWeight : '', ''),
        };
      });
    });
  });
  return logs;
}

export function buildInitialBiometrics(): BiometricEntry[] {
  return WEEKS_META.map((w, idx) => ({
    weekId: w.id,
    weekNum: w.weekNum,
    weekLabel: `Semaine ${w.weekNum}`,
    date: '',
    weight: '',
    waist: '',
    chest: '',
    arm: '',
    thigh: '',
    kneePain: '',
    lumbarPain: '',
    nutritionAdherence: '',
    creatineWater: idx === 0,
    notes: '',
  }));
}

export interface ParsedRepRange {
  min: number;
  max: number;
  isTimed: boolean;
  isSuperset: boolean;
}

export function parseRepsRange(repsStr: string): ParsedRepRange {
  const clean = repsStr.trim().toLowerCase();
  const isTimed = clean.includes('s');
  const isSuperset = clean.includes('+');
  const nums = clean.match(/\d+/g)?.map(Number) ?? [10];
  if (nums.length >= 2 && !isSuperset) {
    return { min: nums[0], max: nums[1], isTimed, isSuperset };
  }
  return { min: nums[0], max: nums[0], isTimed, isSuperset };
}

export function computeEpley1RM(weightKg: number, reps: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps) || weightKg <= 0 || reps <= 0) {
    return 0;
  }
  if (reps === 1) return Math.round(weightKg * 10) / 10;
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export function toNumeric(val: string | number | undefined): number {
  if (val === undefined || val === null || val === '') return 0;
  const n = Number(String(val).replace(',', '.').trim());
  return Number.isFinite(n) ? n : 0;
}

export function computeExerciseTonnage(log: ExerciseLog): number {
  if (log.usePerSet && log.setLogs && log.setLogs.length > 0) {
    const activeSets = log.setLogs.filter((s) => s.done || (toNumeric(s.weight) > 0 && toNumeric(s.reps) > 0));
    if (activeSets.length > 0) {
      const sum = activeSets.reduce((acc, s) => acc + toNumeric(s.weight) * toNumeric(s.reps), 0);
      return Math.round(sum);
    }
  }
  const w = toNumeric(log.actualWeight);
  const r = toNumeric(log.actualReps);
  if (w > 0 && r > 0) {
    return Math.round(log.sets * w * r);
  }
  return 0;
}

export function aggregateHybridSets(
  setLogs: SetEntry[],
  plannedSetsCount: number,
  estimated1RM?: number
): {
  actualWeight: string;
  actualReps: string;
  totalTonnage: number;
  completedSets: number;
  sheetNote: string;
} {
  const filledSets = setLogs.filter((s) => s.done || (toNumeric(s.reps) > 0));
  if (filledSets.length === 0) {
    return {
      actualWeight: '',
      actualReps: '',
      totalTonnage: 0,
      completedSets: 0,
      sheetNote: '',
    };
  }

  let totalTonnage = 0;
  let totalReps = 0;
  let totalWeightSum = 0;
  const setSummaries: string[] = [];

  filledSets.forEach((s) => {
    const w = toNumeric(s.weight);
    const r = toNumeric(s.reps);
    totalTonnage += w * r;
    totalReps += r;
    totalWeightSum += w;
    setSummaries.push(w > 0 ? `${w}×${r}` : `${r}`);
  });

  const avgReps = Math.round((totalReps / Math.max(1, plannedSetsCount)) * 10) / 10;
  const avgWeight =
    totalReps > 0 && totalTonnage > 0
      ? Math.round((totalTonnage / totalReps) * 10) / 10
      : Math.round((totalWeightSum / filledSets.length) * 10) / 10;

  const oneRmSuffix = estimated1RM && estimated1RM > 0 ? ` | 1RM est: ${estimated1RM} kg` : '';
  const sheetNote = `Séries: ${setSummaries.join(' / ')} (Total: ${Math.round(totalTonnage)} kg${oneRmSuffix})`;

  return {
    actualWeight: avgWeight > 0 ? String(avgWeight) : '',
    actualReps: avgReps > 0 ? String(avgReps) : '',
    totalTonnage: Math.round(totalTonnage),
    completedSets: filledSets.length,
    sheetNote,
  };
}

export interface OverloadSuggestion {
  type: 'increase_weight' | 'increase_reps' | 'maintain' | 'deload' | 'calibrate';
  badgeText: string;
  detailText: string;
  suggestedWeight?: number;
  prevSummary?: string;
}

export function computeProgressiveOverloadSuggestion(
  weekId: WeekId,
  wIdx: number,
  eIdx: number,
  ex: ExerciseTemplate,
  logs: Record<string, ExerciseLog>
): OverloadSuggestion {
  const weekIdx = WEEKS_META.findIndex((w) => w.id === weekId);
  const currentWeek = WEEKS_META[weekIdx];

  if (currentWeek?.isDeload) {
    return {
      type: 'deload',
      badgeText: 'DELOAD -20%',
      detailText: 'Purge fatigue nerveuse : garde du jus (RPE 6) et technique chirurgicale.',
      suggestedWeight: ex.defaultWeight > 0 ? Math.round(ex.defaultWeight * 0.8 * 2) / 2 : 0,
    };
  }

  if (weekIdx <= 0) {
    return {
      type: 'calibrate',
      badgeText: 'CALIBRAGE S17',
      detailText: `Trouve ta charge de travail propre à RPE 8 dans la fourchette ${ex.reps}.`,
      suggestedWeight: ex.defaultWeight,
    };
  }

  const prevWeek = WEEKS_META[weekIdx - 1];
  const prevKey = `${prevWeek.id}_${wIdx}_${eIdx}`;
  const prevLog = logs[prevKey];
  const parsed = parseRepsRange(ex.reps);

  if (!prevLog || !prevLog.done) {
    return {
      type: 'calibrate',
      badgeText: `CIBLE ${currentWeek.id}`,
      detailText: `Aucune donnée validée en ${prevWeek.id} — suis la charge cible théorique.`,
    };
  }

  const prevW = toNumeric(prevLog.actualWeight);
  const prevR = toNumeric(prevLog.actualReps);
  const prevRpe = toNumeric(prevLog.actualRpe);
  const prevSummary = prevW > 0 ? `${prevW} kg × ${prevR}` : `${prevR} ${parsed.isTimed ? 'sec' : 'reps'}`;

  if (prevR >= parsed.max && (prevRpe === 0 || prevRpe <= 8.5)) {
    const nextW = ex.weightStep > 0 ? Math.round((prevW + ex.weightStep) * 2) / 2 : prevW;
    return {
      type: 'increase_weight',
      badgeText: ex.weightStep > 0 ? `+${ex.weightStep} kg conseillé` : '+2s / +1 rep',
      detailText: `${prevWeek.id} : ${prevSummary}${prevRpe ? ` @ RPE ${prevRpe}` : ''} (haut de fourchette maîtrisé).`,
      suggestedWeight: nextW,
      prevSummary,
    };
  }

  if (prevR >= parsed.min && prevR < parsed.max && (prevRpe === 0 || prevRpe < 9.5)) {
    return {
      type: 'increase_reps',
      badgeText: `+1 rep (viser ${Math.min(parsed.max, Math.round(prevR + 1))})`,
      detailText: `${prevWeek.id} : ${prevSummary}. Garde ${prevW > 0 ? `${prevW} kg` : 'la charge'} et gratte 1–2 reps propres.`,
      suggestedWeight: prevW,
      prevSummary,
    };
  }

  return {
    type: 'maintain',
    badgeText: 'Consolider charge',
    detailText: `${prevWeek.id} : ${prevSummary}${prevRpe ? ` @ RPE ${prevRpe}` : ''}. Valide la technique avant d’ajouter du poids.`,
    suggestedWeight: prevW,
    prevSummary,
  };
}

export interface OsgoodDecision {
  level: 'green' | 'amber' | 'red';
  title: string;
  action: string;
  weightFactor: number;
  disableQuads: boolean;
}

export function applyOsgoodKneeRule(score: number): OsgoodDecision {
  if (score >= 5) {
    return {
      level: 'red',
      title: 'Feu Rouge — Douleur Aiguë (≥ 5/10)',
      action: 'Arrêt immédiat des exercices Quads (Box Squat, Presse, Spanish Squat). Bascule sur Hip Thrust + Leg Curl + glace 15 min.',
      weightFactor: 0,
      disableQuads: true,
    };
  }
  if (score >= 3) {
    return {
      level: 'amber',
      title: 'Feu Orange — Vigilance Rotulienne (3–4/10)',
      action: 'Réduction automatique de -20% sur les cibles Quads. Verrouille le tibia strictement vertical, zéro rebond.',
      weightFactor: 0.8,
      disableQuads: false,
    };
  }
  return {
    level: 'green',
    title: 'Feu Vert — Genou Opérationnel (0–2/10)',
    action: 'Poursuite normale du programme après les 6 min d’échauffement isométrique (Chaise 60° + Tibialis).',
    weightFactor: 1,
    disableQuads: false,
  };
}

export function computeGlobalStats(
  logs: Record<string, ExerciseLog>,
  biometrics: BiometricEntry[]
): GlobalStats {
  const muscuSessionsPlanned = WEEKS_META.length * BASE_WORKOUTS.length;
  let muscuSessionsCompleted = 0;
  let totalExercises = 0;
  let completedExercises = 0;
  let totalSetsPlanned = 0;
  let totalSetsCompleted = 0;
  let totalTonnage = 0;
  let abBlocksPlanned = 0;
  let abBlocksCompleted = 0;

  const weeklyStats: WeeklyStat[] = WEEKS_META.map((week) => {
    let weekMuscuDone = 0;
    let weekExTotal = 0;
    let weekExDone = 0;
    let weekSetsTotal = 0;
    let weekSetsDone = 0;
    let weekTonnage = 0;
    let rpeSum = 0;
    let rpeCount = 0;

    BASE_WORKOUTS.forEach((wo, wIdx) => {
      let sessionComplete = true;
      wo.exercises.forEach((ex, eIdx) => {
        const key = `${week.id}_${wIdx}_${eIdx}`;
        const log = logs[key];
        if (!log) return;

        weekExTotal++;
        weekSetsTotal += log.sets;
        if (ex.isAbAddOn) {
          abBlocksPlanned++;
          if (log.done) abBlocksCompleted++;
        }

        if (log.done) {
          weekExDone++;
          weekSetsDone += log.sets;
        } else {
          sessionComplete = false;
        }

        const rpeNum = toNumeric(log.actualRpe);
        if (rpeNum > 0) {
          rpeSum += rpeNum;
          rpeCount++;
        }

        weekTonnage += computeExerciseTonnage(log);
      });

      if (sessionComplete) {
        weekMuscuDone++;
      }
    });

    muscuSessionsCompleted += weekMuscuDone;
    totalExercises += weekExTotal;
    completedExercises += weekExDone;
    totalSetsPlanned += weekSetsTotal;
    totalSetsCompleted += weekSetsDone;
    totalTonnage += weekTonnage;

    const completionPct = weekExTotal > 0 ? Math.round((weekExDone / weekExTotal) * 100) : 0;

    return {
      ...week,
      muscuDone: weekMuscuDone,
      exDone: weekExDone,
      exTotal: weekExTotal,
      setsDone: weekSetsDone,
      setsTotal: weekSetsTotal,
      tonnage: weekTonnage,
      completionPct,
      avgRpe: rpeCount > 0 ? Math.round((rpeSum / rpeCount) * 10) / 10 : null,
    };
  });

  const kneeScores = biometrics.map((b) => toNumeric(b.kneePain)).filter((n) => n > 0 || bHasKnee(biometrics, n));
  // Better knee extraction:
  const validKnees = biometrics
    .filter((b) => b.kneePain !== '' && !Number.isNaN(Number(String(b.kneePain).replace(',', '.'))))
    .map((b) => toNumeric(b.kneePain));
  void kneeScores;

  const avgKneePain =
    validKnees.length > 0
      ? Math.round((validKnees.reduce((a, b) => a + b, 0) / validKnees.length) * 10) / 10
      : null;

  const globalCompletionPct =
    totalExercises > 0 ? Math.round((completedExercises / totalExercises) * 1000) / 10 : 0;

  return {
    muscuSessionsPlanned,
    muscuSessionsCompleted,
    totalExercises,
    completedExercises,
    totalSetsPlanned,
    totalSetsCompleted,
    totalTonnage,
    globalCompletionPct,
    abBlocksCompleted,
    abBlocksPlanned,
    avgKneePain,
    weeklyStats,
  };
}

function bHasKnee(_b: BiometricEntry[], _n: number): boolean {
  return false;
}

export interface MuscleVolumeStat {
  category: MuscleCategory;
  plannedSets: number;
  completedSets: number;
}

export function computeMuscleVolumeForWeek(
  weekId: WeekId,
  logs: Record<string, ExerciseLog>
): MuscleVolumeStat[] {
  const map = new Map<MuscleCategory, { planned: number; done: number }>();
  const order: MuscleCategory[] = [
    'Dos',
    'Pecs',
    'Épaules 3D',
    'Quads',
    'Ischios & Fessiers',
    'Bras',
    'Mollets',
    'Abdos',
  ];
  order.forEach((cat) => map.set(cat, { planned: 0, done: 0 }));

  BASE_WORKOUTS.forEach((wo, wIdx) => {
    wo.exercises.forEach((ex, eIdx) => {
      const log = logs[`${weekId}_${wIdx}_${eIdx}`];
      if (!log) return;
      const entry = map.get(ex.muscleCategory);
      if (entry) {
        entry.planned += log.sets;
        if (log.done) entry.done += log.sets;
      }
    });
  });

  return order.map((cat) => {
    const val = map.get(cat) ?? { planned: 0, done: 0 };
    return {
      category: cat,
      plannedSets: val.planned,
      completedSets: val.done,
    };
  });
}

export function getLift1RMSeries(
  wIdx: number,
  eIdx: number,
  logs: Record<string, ExerciseLog>
): Array<{ weekId: WeekId; oneRM: number; weight: number; reps: number }> {
  return WEEKS_META.map((week) => {
    const log = logs[`${week.id}_${wIdx}_${eIdx}`];
    if (!log) return { weekId: week.id, oneRM: 0, weight: 0, reps: 0 };

    if (log.usePerSet && log.setLogs.length > 0) {
      let best1RM = 0;
      let bestW = 0;
      let bestR = 0;
      log.setLogs.forEach((s) => {
        const w = toNumeric(s.weight);
        const r = toNumeric(s.reps);
        const rm = computeEpley1RM(w, r);
        if (rm > best1RM) {
          best1RM = rm;
          bestW = w;
          bestR = r;
        }
      });
      if (best1RM > 0) return { weekId: week.id, oneRM: best1RM, weight: bestW, reps: bestR };
    }

    const w = toNumeric(log.actualWeight);
    const r = toNumeric(log.actualReps);
    return {
      weekId: week.id,
      oneRM: computeEpley1RM(w, r),
      weight: w,
      reps: r,
    };
  });
}

export function getSmartDefaultTarget(logs: Record<string, ExerciseLog>): {
  weekId: WeekId;
  workoutIdx: number;
} {
  for (const w of WEEKS_META) {
    for (let wIdx = 0; wIdx < BASE_WORKOUTS.length; wIdx++) {
      const wo = BASE_WORKOUTS[wIdx];
      const allDone = wo.exercises.every((_, eIdx) => logs[`${w.id}_${wIdx}_${eIdx}`]?.done);
      if (!allDone) {
        return { weekId: w.id, workoutIdx: wIdx };
      }
    }
  }
  return { weekId: 'S17', workoutIdx: 0 };
}
