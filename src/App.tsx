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
import { mergePendingOps, pullFromSheets, pushToSheets } from './services/sheetsSync';
import {
  createDemoPopulatedState,
  getDefaultAppState,
  loadAppState,
  saveAppState,
} from './services/storage';
import type {
  AppState,
  BiometricEntry,
  ExerciseLog,
  SyncSettings,
  TabRoute,
  WeekId,
} from './types/workout';
import { playTimerFinishedChime, triggerHapticTap } from './utils/audio';
import { buildDefaultSetLogs, parseRepsRange } from './utils/calculations';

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

  const [timer, setTimer] = useState<TimerState>({
    active: false,
    label: '',
    totalSeconds: 60,
    remainingSeconds: 60,
    isRunning: false,
    targetEndMs: null,
  });

  const toastTimeoutRef = useRef<number | null>(null);
  const chimePlayedRef = useRef(false);
  const autoSyncTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimeoutRef.current) window.clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Persist every state change immediately
  useEffect(() => {
    saveAppState(state);
  }, [state]);

  const pushRef = useRef<(() => Promise<void>) | null>(null);

  // Network listeners
  useEffect(() => {
    const goOnline = () => {
      setIsOnline(true);
      notify('Réseau retrouvé — synchronisation en cours...');
      window.setTimeout(() => {
        pushRef.current?.();
      }, 400);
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
    const id = window.setInterval(() => {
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
    }, 300);
    return () => window.clearInterval(id);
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

  const handlePushToSheets = useCallback(
    async (keysToSync?: string[]) => {
      if (!state.syncSettings.scriptUrl.trim()) {
        notify('Configure ton URL Apps Script dans Réglages pour synchroniser.');
        return;
      }
      if (!isOnline) {
        setState((prev) => ({
          ...prev,
          pendingQueue: mergePendingOps(prev.pendingQueue, {
            type: keysToSync ? 'logs' : 'all',
            keys: keysToSync,
          }),
        }));
        notify('Hors-ligne : modification ajoutée à la file de synchro.');
        return;
      }

      setIsSyncing(true);
      try {
        const res = await pushToSheets(state.syncSettings, {
          action: keysToSync ? 'push_logs' : 'push_all',
          logs: state.logs,
          biometrics: keysToSync ? undefined : state.biometrics,
          keys: keysToSync,
        });

        if (res.status === 'ok') {
          setState((prev) => ({
            ...prev,
            pendingQueue: [],
            syncSettings: {
              ...prev.syncSettings,
              lastSyncedAt: res.serverTime ?? new Date().toISOString(),
              lastSyncStatus: 'ok',
              lastSyncMessage: `Synchronisé (${res.updatedExercises ?? 0} exos, ${res.updatedBiometrics ?? 0} bio)`,
            },
          }));
          notify('Google Sheet mis à jour !');
        } else {
          throw new Error(res.message ?? 'Erreur Apps Script');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erreur réseau';
        setState((prev) => ({
          ...prev,
          pendingQueue: mergePendingOps(prev.pendingQueue, {
            type: keysToSync ? 'logs' : 'all',
            keys: keysToSync,
          }),
          syncSettings: {
            ...prev.syncSettings,
            lastSyncStatus: 'error',
            lastSyncMessage: `En attente (${msg})`,
          },
        }));
        notify(`Synchro différée (${msg})`);
      } finally {
        setIsSyncing(false);
      }
    },
    [state.syncSettings, state.logs, state.biometrics, isOnline, notify]
  );

  useEffect(() => {
    pushRef.current = async () => {
      if (state.pendingQueue.length > 0 && state.syncSettings.scriptUrl.trim() && !isSyncing) {
        await handlePushToSheets();
      }
    };
  }, [state.pendingQueue.length, state.syncSettings.scriptUrl, isSyncing, handlePushToSheets]);

  const scheduleAutoSync = useCallback(
    (keys?: string[]) => {
      if (!state.syncSettings.scriptUrl.trim() || !state.syncSettings.autoSync) return;
      if (!isOnline) {
        setState((prev) => ({
          ...prev,
          pendingQueue: mergePendingOps(prev.pendingQueue, {
            type: keys ? 'logs' : 'all',
            keys,
          }),
        }));
        return;
      }
      if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = window.setTimeout(() => {
        handlePushToSheets(keys);
      }, 1800);
    },
    [state.syncSettings.scriptUrl, state.syncSettings.autoSync, isOnline, handlePushToSheets]
  );

  const handlePullFromSheets = async () => {
    if (!state.syncSettings.scriptUrl.trim()) {
      notify('Renseigne l’URL Google Apps Script d’abord.');
      return;
    }
    setIsSyncing(true);
    try {
      const res = await pullFromSheets(state.syncSettings);
      if (res.status !== 'ok') {
        throw new Error(res.message ?? 'Erreur lors de la lecture');
      }

      setState((prev) => {
        const nextLogs = { ...prev.logs };
        if (res.logs) {
          Object.entries(res.logs).forEach(([key, remote]) => {
            if (nextLogs[key]) {
              nextLogs[key] = {
                ...nextLogs[key],
                actualWeight: remote.actualWeight,
                actualReps: remote.actualReps,
                actualRpe: remote.actualRpe,
                status: remote.status,
                done: remote.done,
                sheetNote: remote.sheetNote,
              };
            }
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

        return {
          ...prev,
          logs: nextLogs,
          biometrics: nextBio,
          pendingQueue: [],
          syncSettings: {
            ...prev.syncSettings,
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
    setState((prev) => ({
      ...prev,
      logs: { ...prev.logs, [key]: next },
    }));
    scheduleAutoSync([key]);
  };

  const handleToggleAllWorkout = (weekId: WeekId, wIdx: number, markDone: boolean) => {
    const wo = BASE_WORKOUTS[wIdx];
    const changedKeys: string[] = [];

    setState((prev) => {
      const nextLogs = { ...prev.logs };
      wo.exercises.forEach((ex, eIdx) => {
        const key = `${weekId}_${wIdx}_${eIdx}`;
        const cur = nextLogs[key];
        if (!cur) return;
        const parsed = parseRepsRange(ex.reps);
        const filledWeight =
          cur.actualWeight || (cur.targetWeight > 0 ? String(cur.targetWeight) : '');
        const filledReps = cur.actualReps || String(parsed.max);

        nextLogs[key] = markDone
          ? {
              ...cur,
              actualWeight: filledWeight,
              actualReps: filledReps,
              done: true,
              status: 'FAIT',
              setLogs: buildDefaultSetLogs(cur.sets, filledWeight, filledReps).map((s) => ({
                ...s,
                done: true,
              })),
              updatedAt: new Date().toISOString(),
            }
          : {
              ...cur,
              done: false,
              status: 'À FAIRE',
              setLogs: cur.setLogs.map((s) => ({ ...s, done: false })),
              updatedAt: new Date().toISOString(),
            };
        changedKeys.push(key);
      });
      return { ...prev, logs: nextLogs };
    });

    notify(markDone ? 'Séance validée à 100% !' : 'Séance réinitialisée');
    scheduleAutoSync(changedKeys);
  };

  const handleUpdateBiometric = (idx: number, patch: Partial<BiometricEntry>) => {
    setState((prev) => ({
      ...prev,
      biometrics: prev.biometrics.map((b, i) => (i === idx ? { ...b, ...patch } : b)),
    }));
    scheduleAutoSync();
  };

  const handleUpdateSyncSettings = (patch: Partial<SyncSettings>) => {
    setState((prev) => ({
      ...prev,
      syncSettings: { ...prev.syncSettings, ...patch },
    }));
  };

  const switchTab = (tab: TabRoute) => {
    triggerHapticTap();
    setState((prev) => ({ ...prev, activeTab: tab }));
  };

  const hasSyncUrl = Boolean(state.syncSettings.scriptUrl.trim());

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
              } else {
                handlePushToSheets();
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
            onSelectWeek={(weekId) => setState((prev) => ({ ...prev, selectedWeekId: weekId }))}
            onSelectWorkout={(wIdx) => setState((prev) => ({ ...prev, selectedWorkoutIdx: wIdx }))}
            onUpdateLog={handleUpdateLog}
            onUpdateKneeCheck={(sessionKey, score) =>
              setState((prev) => ({
                ...prev,
                sessionKneeCheck: { ...prev.sessionKneeCheck, [sessionKey]: score },
              }))
            }
            onToggleAllWorkout={handleToggleAllWorkout}
            onStartRestTimer={startRestTimer}
            onSyncNow={() => handlePushToSheets()}
          />
        )}

        {state.activeTab === 'overview' && (
          <OverviewView
            selectedWeekId={state.selectedWeekId}
            logs={state.logs}
            biometrics={state.biometrics}
            onOpenWeek={(weekId) =>
              setState((prev) => ({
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
            onSyncNow={() => handlePushToSheets()}
          />
        )}

        {state.activeTab === 'settings' && (
          <SettingsView
            state={state}
            onUpdateSyncSettings={handleUpdateSyncSettings}
            onPullFromSheets={handlePullFromSheets}
            onPushToSheets={() => handlePushToSheets()}
            onLoadDemo={() => {
              setState((prev) => createDemoPopulatedState(prev));
              notify('Données démo S17–S18 chargées !');
            }}
            onResetAll={() => {
              setState(getDefaultAppState());
              notify('Données locales réinitialisées.');
            }}
            onImportJSON={(raw) => {
              try {
                const parsed = JSON.parse(raw);
                if (!parsed.logs || !parsed.biometrics) {
                  throw new Error('Format JSON invalide');
                }
                setState((prev) => ({
                  ...prev,
                  logs: { ...prev.logs, ...parsed.logs },
                  biometrics: parsed.biometrics,
                  sessionKneeCheck: parsed.sessionKneeCheck ?? prev.sessionKneeCheck,
                }));
                notify('Sauvegarde restaurée avec succès !');
              } catch {
                notify('Impossible de lire ce fichier JSON.');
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
