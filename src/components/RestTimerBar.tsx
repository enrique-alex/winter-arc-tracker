import { Pause, Play, RotateCcw, Timer, X } from 'lucide-react';

interface RestTimerBarProps {
  label: string;
  remainingSeconds: number;
  totalSeconds: number;
  isRunning: boolean;
  onTogglePause: () => void;
  onAdjust: (delta: number) => void;
  onReset: () => void;
  onClose: () => void;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function RestTimerBar({
  label,
  remainingSeconds,
  totalSeconds,
  isRunning,
  onTogglePause,
  onAdjust,
  onReset,
  onClose,
}: RestTimerBarProps) {
  const isFinished = remainingSeconds <= 0;
  const pct = totalSeconds > 0 ? Math.max(0, Math.min(100, (remainingSeconds / totalSeconds) * 100)) : 0;

  return (
    <div
      className={`rest-timer-bar ${isFinished ? 'finished' : ''}`}
      role="region"
      aria-label="Chronomètre de repos"
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
          <Timer size={15} color={isFinished ? '#34d399' : '#fb923c'} style={{ flexShrink: 0 }} />
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: '#e2e8f0',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {label}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer le chronomètre"
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            background: 'rgba(255,255,255,0.06)',
            color: '#94a3b8',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <X size={15} />
        </button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span className="mono" style={{ fontSize: 22, fontWeight: 900, minWidth: 68, color: isFinished ? '#34d399' : '#f8fafc' }}>
          {isFinished ? 'GO !' : formatClock(remainingSeconds)}
        </span>

        <div
          style={{
            flex: 1,
            height: 6,
            borderRadius: 999,
            background: 'rgba(255,255,255,0.1)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${pct}%`,
              background: isFinished ? '#10b981' : '#f97316',
              transition: 'width 0.35s linear',
            }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => onAdjust(-15)}
            aria-label="Retirer 15 secondes"
            style={{
              height: 36,
              padding: '0 8px',
              borderRadius: 8,
              background: 'rgba(255,255,255,0.08)',
              fontSize: 11,
              fontWeight: 800,
            }}
            className="mono"
          >
            -15s
          </button>
          <button
            type="button"
            onClick={() => onAdjust(15)}
            aria-label="Ajouter 15 secondes"
            style={{
              height: 36,
              padding: '0 8px',
              borderRadius: 8,
              background: 'rgba(255,255,255,0.08)',
              fontSize: 11,
              fontWeight: 800,
            }}
            className="mono"
          >
            +15s
          </button>
          <button
            type="button"
            onClick={isFinished ? onReset : onTogglePause}
            aria-label={isFinished ? 'Relancer le chrono' : isRunning ? 'Pause' : 'Reprendre'}
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: isFinished ? '#10b981' : '#f97316',
              color: '#070b14',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {isFinished ? <RotateCcw size={18} /> : isRunning ? <Pause size={18} /> : <Play size={18} />}
          </button>
        </div>
      </div>
    </div>
  );
}
