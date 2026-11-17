export type WeekId = 'S17' | 'S18' | 'S19' | 'S20' | 'S21' | 'S22' | 'S23' | 'S24';

export type ExerciseStatus = 'À FAIRE' | 'EN COURS' | 'FAIT' | 'SAUTÉ';

export type MuscleCategory =
  | 'Dos'
  | 'Pecs'
  | 'Épaules 3D'
  | 'Quads'
  | 'Ischios & Fessiers'
  | 'Bras'
  | 'Mollets'
  | 'Abdos';

export type TabRoute = 'workout' | 'overview' | 'biometrics' | 'settings';

export interface WeekMeta {
  id: WeekId;
  weekNum: number;
  tabLabel: string;
  title: string;
  rpeTarget: string;
  rpeNumeric: number;
  cardioPlan: string;
  directive: string;
  isPeak: boolean;
  isDeload: boolean;
  stepIndex: number;
}

export interface ExerciseTemplate {
  id: string;
  name: string;
  muscle: string;
  muscleCategory: MuscleCategory;
  sets: number;
  reps: string;
  rest: string;
  restSeconds: number;
  technique: string;
  defaultWeight: number;
  weightStep: number;
  isAbAddOn: boolean;
  isKneeSensitive?: boolean;
  isIsometric?: boolean;
  isometricSeconds?: number;
  notes: string;
}

export interface WorkoutTemplate {
  id: string;
  shortLabel: string;
  day: string;
  subtitle: string;
  routineType: 'posture' | 'knee';
  routineNote: string;
  cardioNote: string;
  exercises: ExerciseTemplate[];
}

export interface SetEntry {
  setIndex: number;
  weight: string;
  reps: string;
  done: boolean;
}

export interface ExerciseLog {
  sets: number;
  targetWeight: number;
  actualWeight: string;
  actualReps: string;
  actualRpe: string;
  status: ExerciseStatus;
  done: boolean;
  setLogs: SetEntry[];
  usePerSet: boolean;
  sheetNote?: string;
  updatedAt?: string;
}

export interface BiometricEntry {
  weekId: WeekId;
  weekNum: number;
  weekLabel: string;
  date: string;
  weight: string;
  waist: string;
  chest: string;
  arm: string;
  thigh: string;
  kneePain: string;
  lumbarPain: string;
  nutritionAdherence: string;
  creatineWater: boolean;
  notes: string;
}

export interface SyncSettings {
  scriptUrl: string;
  sheetUrl?: string;
  pin: string;
  autoSync: boolean;
  lastSyncedAt?: string;
  lastSyncStatus?: 'idle' | 'syncing' | 'ok' | 'error';
  lastSyncMessage?: string;
}

export interface PendingSyncOp {
  id: string;
  type: 'logs' | 'biometrics' | 'all';
  timestamp: string;
  keys?: string[];
}

export interface AppState {
  activeTab: TabRoute;
  selectedWeekId: WeekId;
  selectedWorkoutIdx: number;
  logs: Record<string, ExerciseLog>;
  biometrics: BiometricEntry[];
  sessionKneeCheck: Record<string, number>; // key: `${weekId}_${wIdx}` -> 0..10
  syncSettings: SyncSettings;
  pendingQueue: PendingSyncOp[];
}

export interface WeeklyStat extends WeekMeta {
  muscuDone: number;
  exDone: number;
  exTotal: number;
  setsDone: number;
  setsTotal: number;
  tonnage: number;
  completionPct: number;
  avgRpe: number | null;
}

export interface GlobalStats {
  muscuSessionsPlanned: number;
  muscuSessionsCompleted: number;
  totalExercises: number;
  completedExercises: number;
  totalSetsPlanned: number;
  totalSetsCompleted: number;
  totalTonnage: number;
  globalCompletionPct: number;
  abBlocksCompleted: number;
  abBlocksPlanned: number;
  avgKneePain: number | null;
  weeklyStats: WeeklyStat[];
}

export interface ProtocolCardData {
  id: string;
  badge: string;
  title: string;
  accent: 'orange' | 'amber' | 'emerald' | 'sky' | 'rose';
  summary: string;
  bullets: string[];
}
