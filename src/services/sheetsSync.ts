import type { BiometricEntry, ExerciseLog, PendingSyncOp, SyncSettings } from '../types/workout';
import { aggregateHybridSets, computeEpley1RM, toNumeric } from '../utils/calculations';

export interface SheetPullResponse {
  status: 'ok' | 'error';
  message?: string;
  spreadsheetName?: string;
  logs?: Record<
    string,
    {
      actualWeight: string;
      actualReps: string;
      actualRpe: string;
      status: 'À FAIRE' | 'EN COURS' | 'FAIT' | 'SAUTÉ';
      done: boolean;
      sheetNote?: string;
    }
  >;
  biometrics?: Array<Partial<BiometricEntry> & { weekId: string }>;
  serverTime?: string;
}

export interface SheetPushResponse {
  status: 'ok' | 'error';
  message?: string;
  updatedExercises?: number;
  updatedBiometrics?: number;
  serverTime?: string;
}

function buildPayloadLog(log: ExerciseLog) {
  if (log.usePerSet && log.setLogs && log.setLogs.length > 0) {
    let best1RM = 0;
    log.setLogs.forEach((s) => {
      const rm = computeEpley1RM(toNumeric(s.weight), toNumeric(s.reps));
      if (rm > best1RM) best1RM = rm;
    });
    const agg = aggregateHybridSets(log.setLogs, log.sets, best1RM);
    return {
      actualWeight: agg.actualWeight || log.actualWeight,
      actualReps: agg.actualReps || log.actualReps,
      actualRpe: log.actualRpe,
      status: log.status,
      done: log.done,
      sheetNote: agg.sheetNote,
    };
  }

  return {
    actualWeight: log.actualWeight,
    actualReps: log.actualReps,
    actualRpe: log.actualRpe,
    status: log.status,
    done: log.done,
    sheetNote: log.sheetNote ?? '',
  };
}

export async function pingSheetsBridge(settings: SyncSettings): Promise<SheetPullResponse> {
  if (!settings.scriptUrl.trim()) {
    return { status: 'error', message: 'URL Google Apps Script manquante.' };
  }
  const url = `${settings.scriptUrl.trim()}?action=ping&pin=${encodeURIComponent(settings.pin.trim())}`;
  const res = await fetch(url, { method: 'GET', mode: 'cors' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as SheetPullResponse;
}

export async function pullFromSheets(settings: SyncSettings): Promise<SheetPullResponse> {
  if (!settings.scriptUrl.trim()) {
    return { status: 'error', message: 'URL Google Apps Script manquante.' };
  }
  const url = `${settings.scriptUrl.trim()}?action=pull&pin=${encodeURIComponent(settings.pin.trim())}`;
  const res = await fetch(url, { method: 'GET', mode: 'cors' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as SheetPullResponse;
}

export async function pushToSheets(
  settings: SyncSettings,
  options: {
    action: 'push_logs' | 'push_biometrics' | 'push_all';
    logs?: Record<string, ExerciseLog>;
    biometrics?: BiometricEntry[];
    keys?: string[];
  }
): Promise<SheetPushResponse> {
  if (!settings.scriptUrl.trim()) {
    return { status: 'error', message: 'URL Google Apps Script manquante.' };
  }

  const serializedLogs: Record<string, ReturnType<typeof buildPayloadLog>> = {};
  if (options.logs) {
    const targetKeys = options.keys && options.keys.length > 0 ? options.keys : Object.keys(options.logs);
    targetKeys.forEach((k) => {
      if (options.logs![k]) {
        serializedLogs[k] = buildPayloadLog(options.logs![k]);
      }
    });
  }

  const body = JSON.stringify({
    pin: settings.pin.trim(),
    action: options.action,
    logs: options.logs ? serializedLogs : undefined,
    biometrics: options.biometrics,
  });

  // text/plain avoids CORS preflight OPTIONS issues with Google Apps Script Web Apps
  const res = await fetch(settings.scriptUrl.trim(), {
    method: 'POST',
    mode: 'cors',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body,
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as SheetPushResponse;
}

export function mergePendingOps(
  queue: PendingSyncOp[],
  newOp: Omit<PendingSyncOp, 'id' | 'timestamp'>
): PendingSyncOp[] {
  const entry: PendingSyncOp = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...newOp,
  };
  return [...queue.slice(-24), entry];
}
