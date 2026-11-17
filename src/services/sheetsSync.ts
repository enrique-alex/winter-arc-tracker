import type { BiometricEntry, ExerciseLog, PendingSyncOp, SyncSettings } from '../types/workout';
import { aggregateHybridSets, computeEpley1RM, normalizeRpeValue, toNumeric } from '../utils/calculations';

export interface SheetPullResponse {
  status: 'ok' | 'error';
  message?: string;
  spreadsheetName?: string;
  spreadsheetUrl?: string;
  pinIsDefault?: boolean;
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

export function validateAppsScriptUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'URL Google Apps Script manquante.';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return 'URL Google Apps Script invalide.';
  }
  if (parsed.protocol !== 'https:') {
    return 'Sécurité : seule une URL HTTPS Google Apps Script est autorisée.';
  }
  if (
    parsed.hostname !== 'script.google.com' &&
    !parsed.hostname.endsWith('.googleusercontent.com')
  ) {
    return 'Sécurité : l’URL doit pointer vers script.google.com.';
  }
  return null;
}

function buildPayloadLog(log: ExerciseLog) {
  const safeRpe = normalizeRpeValue(log.actualRpe);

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
      actualRpe: safeRpe,
      status: log.status,
      done: log.done,
      sheetNote: agg.sheetNote,
    };
  }

  return {
    actualWeight: log.actualWeight,
    actualReps: log.actualReps,
    actualRpe: safeRpe,
    status: log.status,
    done: log.done,
    sheetNote: log.sheetNote ?? '',
  };
}

async function postBridge<T>(settings: SyncSettings, payload: Record<string, unknown>): Promise<T> {
  const urlErr = validateAppsScriptUrl(settings.scriptUrl);
  if (urlErr) {
    throw new Error(urlErr);
  }
  const pin = settings.pin.trim();
  if (!pin) {
    throw new Error('Code PIN manquant.');
  }

  // POST JSON en text/plain évite le preflight CORS tout en ne mettant JAMAIS le PIN dans l'URL
  const res = await fetch(settings.scriptUrl.trim(), {
    method: 'POST',
    mode: 'cors',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      pin,
      ...payload,
    }),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function pingSheetsBridge(settings: SyncSettings): Promise<SheetPullResponse> {
  try {
    return await postBridge<SheetPullResponse>(settings, { action: 'ping' });
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Erreur réseau',
    };
  }
}

export async function pullFromSheets(settings: SyncSettings): Promise<SheetPullResponse> {
  const res = await postBridge<SheetPullResponse>(settings, { action: 'pull' });
  if (res.status === 'ok' && !res.logs) {
    throw new Error(
      'Ton Code.gs côté Google Sheet est une ancienne version : copie-colle le nouveau Code.gs (onglet Synchro) et redéploie pour activer l’import sécurisé.'
    );
  }
  return res;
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
  const serializedLogs: Record<string, ReturnType<typeof buildPayloadLog>> = {};
  if (options.logs) {
    const targetKeys =
      options.keys && options.keys.length > 0 ? options.keys : Object.keys(options.logs);
    targetKeys.forEach((k) => {
      if (options.logs![k]) {
        serializedLogs[k] = buildPayloadLog(options.logs![k]);
      }
    });
  }

  return postBridge<SheetPushResponse>(settings, {
    action: options.action,
    logs: options.logs ? serializedLogs : undefined,
    biometrics: options.biometrics,
  });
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
