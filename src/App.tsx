import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cloud,
  CloudOff,
  Dumbbell,
  LayoutDashboard,
  Settings,
  WifiOff,
} from 'lucide-react';
import { BiometricsView } from './components/BiometricsView';
import { OverviewView } from './components/OverviewView';
import { RestTimerBar } from './components/RestTimerBar';
import { SettingsView } from './components/SettingsView';
import { WorkoutView } from './components/WorkoutView';
import { BASE_WORKOUTS } from './data/program';
import {
  mergePendingOps,
  pullFromSheets,
  pushToSheets,
  validateAppsScriptUrl,
} from './services/sheetsSync';
import {
  createDemoPopulatedState,
  getDefaultAppState,
  loadAppState,
  saveAppState,
  validateAndSanitizeBackupJSON,
} from './services/storage';
import type {
  AppState,
  BiometricEntry,
  ExerciseLog,
  SetEntry,
  SyncSettings,
  TabRoute,
  WeekId,
} from './types/workout';
import { playTimerFinishedChime, triggerHapticTap } from './utils/audio';
import {
  aggregateHybridSets,
  buildDefaultSetLogs,
  computeEpley1RM,
  normalizeRpeValue,
  parseRepsRange,
  parseSheetNoteToSets,
  toNumeric,
} from './utils/calculations';

interface TimerState {
  active: boolean;
  label: string;
  totalSeconds: number;
  remainingSeconds: number;
  isRunning: boolean;
  targetEndMs: number | null;
}

export function App() {
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [toast, setToast] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [remoteDefaultPinWarn, setRemoteDefaultPinWarn] = useState(false);

  const [timer, setTimer] = useState<TimerState>({
    active: false,
    label: '',
    totalSeconds: 60,
    remainingSeconds: 60,
    isRunning: false,
    targetEndMs: null,
  });

  const stateRef = useRef<AppState>(state);
  stateRef.current = state;

  const dirtyKeysRef = useRef<Set<string>>(new Set());
  const dirtyBioRef = useRef<boolean>(false);
  const syncInFlightRef = useRef<boolean>(false);
  const queuedSyncRef = useRef<{ forceAll: boolean } | null>(null);

  const toastTimeoutRef = useRef<number | null>(null);
  const chimePlayedRef = useRef(false);
  const autoSyncTimerRef = useRef<number | null>(null);

  const commitState = useCallback((updater: AppState | ((prev: AppState) => AppState)) => {
    setState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      stateRef.current = next;
      saveAppState(next);
      return next;
    });
  }, []);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimeoutRef.current) window.clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  // Persist pending offline ops into dirty sets on mount
  useEffect(() => {
    state.pendingQueue.forEach((op) => {
      if (op.type === 'biometrics' || op.type === 'all') {
        dirtyBioRef.current = true;
      }
      if (op.keys && op.keys.length > 0) {
        op.keys.forEach((k) => dirtyKeysRef.current.add(k));
      } else if (op.type === 'all') {
        Object.keys(stateRef.current.logs).forEach((k) => {
          const entry = stateRef.current.logs[k];
          if (entry.done || entry.actualWeight !== '' || entry.actualReps !== '' || entry.actualRpe !== '') {
            dirtyKeysRef.current.add(k);
          }
        });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ensure localStorage flushes if iOS backgrounds/suspends immediately
  useEffect(() => {
    const flushLocal = () => saveAppState(stateRef.current);
    window.addEventListener('pagehide', flushLocal);
    window.addEventListener('visibilitychange', flushLocal);
    return () => {
      window.removeEventListener('pagehide', flushLocal);
      window.removeEventListener('visibilitychange', flushLocal);
    };
  }, []);

  const flushSyncRef = useRef<((forceAll?: boolean) => Promise<void>) | null>(null);

  // Network listeners
  useEffect(() => {
    const goOnline = () => {
      setIsOnline(true);
      notify('Réseau retrouvé — synchronisation en cours...');
      window.setTimeout(() => {
        if (dirtyKeysRef.current.size > 0 || dirtyBioRef.current || stateRef.current.pendingQueue.length > 0) {
          flushSyncRef.current?.(false);
        }
      }, 450);
    };
    const goOffline = () => {
      setIsOnline(false);
      notify('Mode hors-ligne actif : tes saisies sont sauvegardées localement');
    };
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [notify]);

  // Timestamp-accurate Rest Timer (survives screen lock)
  useEffect(() => {
    if (!timer.active || !timer.isRunning || !timer.targetEndMs) return;
    const syncTick = () => {
      const left = Math.max(0, Math.ceil((timer.targetEndMs! - Date.now()) / 1000));
      setTimer((prev) => {
        if (!prev.isRunning) return prev;
        if (left <= 0) {
          if (!chimePlayedRef.current) {
            chimePlayedRef.current = true;
            playTimerFinishedChime();
          }
          return { ...prev, remainingSeconds: 0, isRunning: false, targetEndMs: null };
        }
        return { ...prev, remainingSeconds: left };
      });
    };
    const id = window.setInterval(syncTick, 300);
    window.addEventListener('visibilitychange', syncTick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('visibilitychange', syncTick);
    };
  }, [timer.active, timer.isRunning, timer.targetEndMs]);

  const startRestTimer = useCallback((seconds: number, label: string) => {
    chimePlayedRef.current = false;
    setTimer({
      active: true,
      label,
      totalSeconds: seconds,
      remainingSeconds: seconds,
      isRunning: true,
      targetEndMs: Date.now() + seconds * 1000,
    });
  }, []);

  const toggleTimerPause = () => {
    setTimer((prev) => {
      if (prev.isRunning) {
        return { ...prev, isRunning: false, targetEndMs: null };
      }
      return {
        ...prev,
        isRunning: true,
        targetEndMs: Date.now() + prev.remainingSeconds * 1000,
      };
    });
  };

  const adjustTimer = (delta: number) => {
    setTimer((prev) => {
      const nextRemaining = Math.max(5, prev.remainingSeconds + delta);
      const nextTotal = Math.max(prev.totalSeconds, nextRemaining);
      chimePlayedRef.current = false;
      return {
        ...prev,
        totalSeconds: nextTotal,
        remainingSeconds: nextRemaining,
        isRunning: true,
        targetEndMs: Date.now() + nextRemaining * 1000,
      };
    });
  };

  const resetTimer = () => {
    chimePlayedRef.current = false;
    setTimer((prev) => ({
      ...prev,
      remainingSeconds: prev.totalSeconds,
      isRunning: true,
      targetEndMs: Date.now() + prev.totalSeconds * 1000,
    }));
  };

  const executeSync = useCallback(
    async (forceAll = false, explicitKeys?: string[]) => {
      const current = stateRef.current;
      const urlErr = validateAppsScriptUrl(current.syncSettings.scriptUrl);
      if (urlErr) {
        notify(
          current.syncSettings.scriptUrl.trim()
            ? urlErr
            : 'Configure ton URL Apps Script dans Synchro pour envoyer.'
        );
        return;
      }

      if (explicitKeys && explicitKeys.length > 0) {
        explicitKeys.forEach((k) => dirtyKeysRef.current.add(k));
      }

      const snapshotKeys = Array.from(dirtyKeysRef.current);
      const snapshotBio = dirtyBioRef.current;

      if (!isOnline) {
        commitState((prev) => ({
          ...prev,
          pendingQueue: mergePendingOps(prev.pendingQueue, {
            type: forceAll || snapshotBio ? 'all' : 'logs',
            keys: snapshotKeys.length > 0 ? snapshotKeys : undefined,
          }),
        }));
        notify('Hors-ligne : modification ajoutée à la file de synchro.');
        return;
      }

      if (syncInFlightRef.current) {
        queuedSyncRef.current = {
          forceAll: Boolean(queuedSyncRef.current?.forceAll || forceAll),
        };
        return;
      }

      syncInFlightRef.current = true;
      setIsSyncing(true);

      try {
        const pushLogs = forceAll ? true : snapshotKeys.length > 0;
        const pushBio = forceAll ? true : snapshotBio;

        const action: 'push_all' | 'push_logs' | 'push_biometrics' =
          forceAll || (pushLogs && pushBio)
            ? 'push_all'
            : pushBio
            ? 'push_biometrics'
            : 'push_logs';

        const res = await pushToSheets(current.syncSettings, {
          action,
          logs: pushLogs ? current.logs : undefined,
          biometrics: pushBio ? current.biometrics : undefined,
          keys: forceAll ? undefined : snapshotKeys,
        });

        if (res.status !== 'ok') {
          throw new Error(res.message ?? 'Erreur Apps Script');
        }

        // Ne retire que les clés envoyées dans ce snapshot (les nouvelles modifs restent en attente)
        snapshotKeys.forEach((k) => dirtyKeysRef.current.delete(k));
        if (pushBio) {
          dirtyBioRef.current = false;
        }

        const hasRemainingDirty = dirtyKeysRef.current.size > 0 || dirtyBioRef.current;
        commitState((prev) => ({
          ...prev,
          pendingQueue: hasRemainingDirty ? prev.pendingQueue : [],
          syncSettings: {
            ...prev.syncSettings,
            lastSyncedAt: res.serverTime ?? new Date().toISOString(),
            lastSyncStatus: 'ok',
            lastSyncMessage: `Synchronisé (${res.updatedExercises ?? 0} exos, ${res.updatedBiometrics ?? 0} bio)`,
          },
        }));
        notify('Google Sheet mis à jour !');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erreur réseau';
        commitState((prev) => ({
          ...prev,
          pendingQueue: mergePendingOps(prev.pendingQueue, {
            type: forceAll || snapshotBio ? 'all' : 'logs',
            keys: snapshotKeys.length > 0 ? snapshotKeys : undefined,
          }),
          syncSettings: {
            ...prev.syncSettings,
            lastSyncStatus: 'error',
            lastSyncMessage: `En attente (${msg})`,
          },
        }));
        notify(`Synchro différée (${msg})`);
      } finally {
        syncInFlightRef.current = false;
        setIsSyncing(false);
        const queued = queuedSyncRef.current;
        queuedSyncRef.current = null;
        if (queued || dirtyKeysRef.current.size > 0 || dirtyBioRef.current) {
          window.setTimeout(() => {
            if (!syncInFlightRef.current) {
              flushSyncRef.current?.(Boolean(queued?.forceAll));
            }
          }, 300);
        }
      }
    },
    [commitState, isOnline, notify]
  );

  useEffect(() => {
    flushSyncRef.current = async (forceAll = false) => {
      await executeSync(forceAll);
    };
  }, [executeSync]);

  const scheduleAutoSync = useCallback(() => {
    const current = stateRef.current;
    if (!current.syncSettings.scriptUrl.trim() || !current.syncSettings.autoSync) return;

    if (!isOnline) {
      const snapshotKeys = Array.from(dirtyKeysRef.current);
      commitState((prev) => ({
        ...prev,
        pendingQueue: mergePendingOps(prev.pendingQueue, {
          type: dirtyBioRef.current ? 'all' : 'logs',
          keys: snapshotKeys.length > 0 ? snapshotKeys : undefined,
        }),
      }));
      return;
    }

    if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
    autoSyncTimerRef.current = window.setTimeout(() => {
      executeSync(false);
    }, 1800);
  }, [commitState, executeSync, isOnline]);

  const handlePullFromSheets = async () => {
    const current = stateRef.current;
    const urlErr = validateAppsScriptUrl(current.syncSettings.scriptUrl);
    if (urlErr) {
      notify(urlErr);
      return;
    }
    setIsSyncing(true);
    try {
      const res = await pullFromSheets(current.syncSettings);
      if (res.status !== 'ok') {
        throw new Error(res.message ?? 'Erreur lors de la lecture');
      }
      if (typeof res.pinIsDefault === 'boolean') {
        setRemoteDefaultPinWarn(res.pinIsDefault);
      }

      commitState((prev) => {
        const nextLogs = { ...prev.logs };
        if (res.logs) {
          Object.entries(res.logs).forEach(([key, remote]) => {
            const existing = nextLogs[key];
            if (!existing) return;

            const normalizedRpe = normalizeRpeValue(remote.actualRpe);
            const parsedNote = parseSheetNoteToSets(remote.sheetNote, existing.sets, remote.done);

            // Préserver la précision locale s'il s'agit exactement du même détail déjà en cache
            let nextSetLogs: SetEntry[] = existing.setLogs;
            let nextUsePerSet = existing.usePerSet;

            let localBest1RM = 0;
            existing.setLogs.forEach((s) => {
              const rm = computeEpley1RM(toNumeric(s.weight), toNumeric(s.reps));
              if (rm > localBest1RM) localBest1RM = rm;
            });
            const localAgg = existing.usePerSet
              ? aggregateHybridSets(existing.setLogs, existing.sets, localBest1RM)
              : null;

            const localMatchesRemote =
              localAgg &&
              remote.sheetNote &&
              localAgg.sheetNote === remote.sheetNote &&
              existing.done === remote.done;

            if (localMatchesRemote) {
              nextSetLogs = existing.setLogs.map((s) => ({ ...s, done: remote.done || s.done }));
              nextUsePerSet = true;
            } else if (parsedNote) {
              nextSetLogs = parsedNote.setLogs;
              nextUsePerSet = parsedNote.hasDistinctSets;
            } else if (!remote.actualWeight && !remote.actualReps && !remote.done) {
              nextSetLogs = buildDefaultSetLogs(
                existing.sets,
                existing.targetWeight > 0 ? existing.targetWeight : '',
                ''
              );
              nextUsePerSet = false;
            } else {
              nextSetLogs = buildDefaultSetLogs(
                existing.sets,
                remote.actualWeight || (existing.targetWeight > 0 ? existing.targetWeight : ''),
                remote.actualReps
              ).map((s) => ({ ...s, done: remote.done }));
              nextUsePerSet = false;
            }

            nextLogs[key] = {
              ...existing,
              actualWeight: remote.actualWeight,
              actualReps: remote.actualReps,
              actualRpe: normalizedRpe,
              status: remote.status,
              done: remote.done,
              sheetNote: remote.sheetNote,
              setLogs: nextSetLogs,
              usePerSet: nextUsePerSet,
            };
          });
        }

        const nextBio = prev.biometrics.map((b, idx) => {
          const remoteBio = res.biometrics?.[idx];
          if (!remoteBio) return b;
          return {
            ...b,
            date: remoteBio.date ?? b.date,
            weight: remoteBio.weight ?? b.weight,
            waist: remoteBio.waist ?? b.waist,
            chest: remoteBio.chest ?? b.chest,
            arm: remoteBio.arm ?? b.arm,
            thigh: remoteBio.thigh ?? b.thigh,
            kneePain: remoteBio.kneePain ?? b.kneePain,
            lumbarPain: remoteBio.lumbarPain ?? b.lumbarPain,
            nutritionAdherence: remoteBio.nutritionAdherence ?? b.nutritionAdherence,
            creatineWater:
              typeof remoteBio.creatineWater === 'boolean' ? remoteBio.creatineWater : b.creatineWater,
            notes: remoteBio.notes ?? b.notes,
          };
        });

        dirtyKeysRef.current.clear();
        dirtyBioRef.current = false;

        return {
          ...prev,
          logs: nextLogs,
          biometrics: nextBio,
          pendingQueue: [],
          syncSettings: {
            ...prev.syncSettings,
            sheetUrl: res.spreadsheetUrl ?? prev.syncSettings.sheetUrl,
            lastSyncedAt: res.serverTime ?? new Date().toISOString(),
            lastSyncStatus: 'ok',
            lastSyncMessage: 'Données importées depuis Google Sheets',
          },
        };
      });
      notify('Données importées depuis Google Sheets !');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur import';
      notify(`Échec import : ${msg}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleUpdateLog = (key: string, next: ExerciseLog) => {
    commitState((prev) => ({
      ...prev,
      logs: { ...prev.logs, [key]: next },
    }));
    dirtyKeysRef.current.add(key);
    scheduleAutoSync();
  };

  const handleToggleAllWorkout = (weekId: WeekId, wIdx: number, markDone: boolean) => {
    const wo = BASE_WORKOUTS[wIdx];
    const changedKeys: string[] = [];

    commitState((prev) => {
      const nextLogs = { ...prev.logs };
      wo.exercises.forEach((ex, eIdx) => {
        const key = `${weekId}_${wIdx}_${eIdx}`;
        const cur = nextLogs[key];
        if (!cur) return;
        const parsed = parseRepsRange(ex.reps);
        const fallbackWeight =
          cur.actualWeight !== ''
            ? cur.actualWeight
            : cur.targetWeight > 0
            ? String(cur.targetWeight)
            : '';
        const fallbackReps = cur.actualReps !== '' ? cur.actualReps : String(parsed.max);

        if (markDone) {
          const hasPerSetDetails =
            cur.usePerSet || cur.setLogs.some((s) => toNumeric(s.reps) > 0);

          let nextSetLogs: SetEntry[];
          let nextWeight = fallbackWeight;
          let nextReps = fallbackReps;
          let nextNote = cur.sheetNote;

          if (hasPerSetDetails && cur.setLogs.length > 0) {
            nextSetLogs = cur.setLogs.map((s) => ({
              ...s,
              weight: s.weight !== '' ? s.weight : fallbackWeight,
              reps: s.reps !== '' ? s.reps : fallbackReps,
              done: true,
            }));

            let best1RM = 0;
            nextSetLogs.forEach((s) => {
              const rm = computeEpley1RM(toNumeric(s.weight), toNumeric(s.reps));
              if (rm > best1RM) best1RM = rm;
            });
            const agg = aggregateHybridSets(nextSetLogs, cur.sets, best1RM);
            if (agg.actualWeight !== '') nextWeight = agg.actualWeight;
            if (agg.actualReps !== '') nextReps = agg.actualReps;
            if (cur.usePerSet) nextNote = agg.sheetNote;
          } else {
            nextSetLogs = buildDefaultSetLogs(cur.sets, fallbackWeight, fallbackReps).map((s) => ({
              ...s,
              done: true,
            }));
          }

          nextLogs[key] = {
            ...cur,
            actualWeight: nextWeight,
            actualReps: nextReps,
            done: true,
            status: 'FAIT',
            setLogs: nextSetLogs,
            sheetNote: nextNote,
            updatedAt: new Date().toISOString(),
          };
        } else {
          nextLogs[key] = {
            ...cur,
            done: false,
            status: 'À FAIRE',
            setLogs: cur.setLogs.map((s) => ({ ...s, done: false })),
            updatedAt: new Date().toISOString(),
          };
        }
        changedKeys.push(key);
        dirtyKeysRef.current.add(key);
      });
      return { ...prev, logs: nextLogs };
    });

    notify(markDone ? 'Séance validée à 100% !' : 'Séance réinitialisée');
    scheduleAutoSync();
  };

  const handleUpdateBiometric = (idx: number, patch: Partial<BiometricEntry>) => {
    commitState((prev) => ({
      ...prev,
      biometrics: prev.biometrics.map((b, i) => (i === idx ? { ...b, ...patch } : b)),
    }));
    dirtyBioRef.current = true;
    scheduleAutoSync();
  };

  const handleUpdateSyncSettings = (patch: Partial<SyncSettings>) => {
    commitState((prev) => ({
      ...prev,
      syncSettings: { ...prev.syncSettings, ...patch },
    }));
  };

  const switchTab = (tab: TabRoute) => {
    triggerHapticTap();
    commitState((prev) => ({ ...prev, activeTab: tab }));
  };

  const hasSyncUrl = Boolean(state.syncSettings.scriptUrl.trim());

  const handleSyncSessionOrDirty = (weekId: WeekId, wIdx: number) => {
    const keys = BASE_WORKOUTS[wIdx].exercises.map((_, eIdx) => `${weekId}_${wIdx}_${eIdx}`);
    executeSync(false, keys);
  };

  return (
    <div className="app-shell">
      {/* Header */}
      <header className="top-bar">
        <div className="top-bar-inner">
          <div className="brand-group">
            <img src="./icon-192.png" alt="Winter Arc" className="brand-icon" />
            <div style={{ minWidth: 0 }}>
              <h1 className="brand-title">WINTER ARC • PHASE 3</h1>
              <p className="brand-sub">S17–S24 • Enrique • Osgood-Proof</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!hasSyncUrl) {
                switchTab('settings');
              } else if (dirtyKeysRef.current.size > 0 || dirtyBioRef.current || state.pendingQueue.length > 0) {
                executeSync(false);
              } else {
                executeSync(true);
              }
            }}
            className={`sync-pill ${
              !isOnline
                ? 'sync-offline'
                : state.pendingQueue.length > 0
                ? 'sync-pending'
                : hasSyncUrl
                ? 'sync-ok'
                : ''
            }`}
          >
            {!isOnline ? (
              <>
                <WifiOff size={14} /> Hors-ligne
              </>
            ) : isSyncing ? (
              <>
                <Cloud size={14} /> Synchro...
              </>
            ) : state.pendingQueue.length > 0 ? (
              <>
                <Cloud size={14} /> Envoyer ({state.pendingQueue.length})
              </>
            ) : hasSyncUrl ? (
              <>
                <CheckCircle2 size={14} /> Sheet lié
              </>
            ) : (
              <>
                <CloudOff size={14} /> Lier Sheet
              </>
            )}
          </button>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="toast-banner" role="status" aria-live="polite">
          <span>⚡</span>
          <span>{toast}</span>
        </div>
      )}

      {/* Main Content */}
      <main className="main-content">
        {state.activeTab === 'workout' && (
          <WorkoutView
            selectedWeekId={state.selectedWeekId}
            selectedWorkoutIdx={state.selectedWorkoutIdx}
            logs={state.logs}
            sessionKneeCheck={state.sessionKneeCheck}
            hasSyncConfigured={hasSyncUrl}
            onSelectWeek={(weekId) => commitState((prev) => ({ ...prev, selectedWeekId: weekId }))}
            onSelectWorkout={(wIdx) => commitState((prev) => ({ ...prev, selectedWorkoutIdx: wIdx }))}
            onUpdateLog={handleUpdateLog}
            onUpdateKneeCheck={(sessionKey, score) =>
              commitState((prev) => ({
                ...prev,
                sessionKneeCheck: { ...prev.sessionKneeCheck, [sessionKey]: score },
              }))
            }
            onToggleAllWorkout={handleToggleAllWorkout}
            onStartRestTimer={startRestTimer}
            onSyncNow={() => handleSyncSessionOrDirty(state.selectedWeekId, state.selectedWorkoutIdx)}
          />
        )}

        {state.activeTab === 'overview' && (
          <OverviewView
            selectedWeekId={state.selectedWeekId}
            logs={state.logs}
            biometrics={state.biometrics}
            onOpenWeek={(weekId) =>
              commitState((prev) => ({
                ...prev,
                selectedWeekId: weekId,
                activeTab: 'workout',
              }))
            }
          />
        )}

        {state.activeTab === 'biometrics' && (
          <BiometricsView
            biometrics={state.biometrics}
            hasSyncConfigured={hasSyncUrl}
            onUpdateEntry={handleUpdateBiometric}
            onSyncNow={() => {
              dirtyBioRef.current = true;
              executeSync(false);
            }}
          />
        )}

        {state.activeTab === 'settings' && (
          <SettingsView
            state={state}
            remoteDefaultPinWarn={remoteDefaultPinWarn}
            onPinCheckResult={setRemoteDefaultPinWarn}
            onUpdateSyncSettings={handleUpdateSyncSettings}
            onPullFromSheets={handlePullFromSheets}
            onPushToSheets={() => executeSync(true)}
            onLoadDemo={() => {
              commitState((prev) => createDemoPopulatedState(prev));
              notify('Données démo S17–S18 chargées !');
            }}
            onResetAll={() => {
              dirtyKeysRef.current.clear();
              dirtyBioRef.current = false;
              commitState(getDefaultAppState());
              notify('Données locales réinitialisées.');
            }}
            onImportJSON={(raw) => {
              try {
                const sanitized = validateAndSanitizeBackupJSON(
                  raw,
                  stateRef.current.logs,
                  stateRef.current.biometrics,
                  stateRef.current.sessionKneeCheck
                );
                commitState((prev) => ({
                  ...prev,
                  logs: sanitized.logs,
                  biometrics: sanitized.biometrics,
                  sessionKneeCheck: sanitized.sessionKneeCheck,
                }));
                notify('Sauvegarde restaurée avec succès !');
              } catch {
                notify('Fichier JSON invalide ou corrompu.');
              }
            }}
            onNotify={notify}
          />
        )}
      </main>

      {/* Floating Rest Timer Bar */}
      {timer.active && (
        <RestTimerBar
          label={timer.label}
          remainingSeconds={timer.remainingSeconds}
          totalSeconds={timer.totalSeconds}
          isRunning={timer.isRunning}
          onTogglePause={toggleTimerPause}
          onAdjust={adjustTimer}
          onReset={resetTimer}
          onClose={() => setTimer((prev) => ({ ...prev, active: false, isRunning: false }))}
        />
      )}

      {/* Bottom Tab Navigation */}
      <nav className="bottom-nav" aria-label="Navigation principale">
        <div className="bottom-nav-inner">
          <button
            type="button"
            onClick={() => switchTab('workout')}
            className={`nav-item ${state.activeTab === 'workout' ? 'active' : ''}`}
          >
            <Dumbbell size={20} />
            <span>Séance</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('overview')}
            className={`nav-item ${state.activeTab === 'overview' ? 'active' : ''}`}
          >
            <LayoutDashboard size={20} />
            <span>Dashboard</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('biometrics')}
            className={`nav-item ${state.activeTab === 'biometrics' ? 'active' : ''}`}
          >
            <Activity size={20} />
            <span>Biométrie</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('settings')}
            className={`nav-item ${state.activeTab === 'settings' ? 'active' : ''}`}
          >
            <Settings size={20} />
            <span>Synchro</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

export default App;
