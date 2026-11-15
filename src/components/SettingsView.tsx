import { useState } from 'react';
import {
  Check,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  ExternalLink,
  FlaskConical,
  KeyRound,
  Link2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import appsScriptCode from '../../apps-script/Code.gs?raw';
import { SPREADSHEET_URL } from '../data/program';
import { pingSheetsBridge } from '../services/sheetsSync';
import { exportBackupJSON, exportWorkoutsCSV } from '../services/storage';
import type { AppState, SyncSettings } from '../types/workout';
import { triggerHapticTap } from '../utils/audio';

interface SettingsViewProps {
  state: AppState;
  onUpdateSyncSettings: (patch: Partial<SyncSettings>) => void;
  onPullFromSheets: () => Promise<void>;
  onPushToSheets: () => Promise<void>;
  onLoadDemo: () => void;
  onResetAll: () => void;
  onImportJSON: (raw: string) => void;
  onNotify: (msg: string) => void;
}

export function SettingsView({
  state,
  onUpdateSyncSettings,
  onPullFromSheets,
  onPushToSheets,
  onLoadDemo,
  onResetAll,
  onImportJSON,
  onNotify,
}: SettingsViewProps) {
  const [testingPing, setTestingPing] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showCodeBox, setShowCodeBox] = useState(false);

  const handleTestPing = async () => {
    triggerHapticTap();
    setTestingPing(true);
    try {
      const res = await pingSheetsBridge(state.syncSettings);
      if (res.status === 'ok') {
        onUpdateSyncSettings({
          lastSyncStatus: 'ok',
          lastSyncMessage: res.spreadsheetName
            ? `Connecté à « ${res.spreadsheetName} »`
            : res.message,
        });
        onNotify(`Connecté à ${res.spreadsheetName ?? 'Google Sheets'} !`);
      } else {
        onUpdateSyncSettings({ lastSyncStatus: 'error', lastSyncMessage: res.message });
        onNotify(`Erreur : ${res.message ?? 'Connexion refusée'}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur réseau';
      onUpdateSyncSettings({ lastSyncStatus: 'error', lastSyncMessage: msg });
      onNotify(`Échec test : ${msg}`);
    } finally {
      setTestingPing(false);
    }
  };

  const handleCopyCode = async () => {
    triggerHapticTap();
    try {
      await navigator.clipboard.writeText(appsScriptCode);
      setCopiedCode(true);
      onNotify('Code.gs copié dans le presse-papiers !');
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      setShowCodeBox(true);
      onNotify('Sélectionne et copie le script ci-dessous.');
    }
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJSON(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="section-stack">
      {/* Direct Link to Google Sheet */}
      <section className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div className="badge badge-emerald" style={{ marginBottom: 6 }}>Base Cloud Active</div>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Google Sheet Phase 3 Winter Arc</h2>
          <p style={{ margin: '3px 0 0', fontSize: 12, color: '#94a3b8' }}>
            Ton tableau de bord complet reste consultable à tout moment sur Google Sheets.
          </p>
        </div>
        <a
          href={SPREADSHEET_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-secondary"
          style={{ textDecoration: 'none' }}
        >
          Ouvrir le Google Sheet <ExternalLink size={15} />
        </a>
      </section>

      {/* Google Apps Script Sync Wizard */}
      <section className="card section-stack">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 900, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Link2 size={18} color="#fb923c" /> Synchro Temps Réel Google Sheets
          </h2>
          {state.pendingQueue.length > 0 && (
            <span className="badge badge-amber mono">
              {state.pendingQueue.length} modif(s) en file hors-ligne
            </span>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 10 }}>
          <div>
            <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#cbd5e1', marginBottom: 4 }}>
              URL de l’application web Google Apps Script
            </label>
            <input
              type="url"
              placeholder="https://script.google.com/macros/s/.../exec"
              value={state.syncSettings.scriptUrl}
              onChange={(e) => onUpdateSyncSettings({ scriptUrl: e.target.value })}
              className="field-input mono"
              style={{ fontSize: 12.5 }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, alignItems: 'end' }}>
            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 700, color: '#cbd5e1', marginBottom: 4 }}>
                <KeyRound size={12} /> Code PIN de sécurité
              </label>
              <input
                type="password"
                inputMode="numeric"
                value={state.syncSettings.pin}
                onChange={(e) => onUpdateSyncSettings({ pin: e.target.value })}
                className="field-input mono"
              />
            </div>

            <button
              type="button"
              onClick={() => onUpdateSyncSettings({ autoSync: !state.syncSettings.autoSync })}
              className="btn-secondary"
              style={{
                background: state.syncSettings.autoSync ? 'var(--accent-emerald-dim)' : 'var(--bg-input)',
                borderColor: state.syncSettings.autoSync ? 'rgba(16,185,129,0.5)' : 'var(--border-subtle)',
                color: state.syncSettings.autoSync ? '#34d399' : '#94a3b8',
              }}
            >
              Auto-Synchro : {state.syncSettings.autoSync ? 'ACTIVÉE' : 'MANUELLE'}
            </button>
          </div>
        </div>

        {state.syncSettings.lastSyncMessage && (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: 10,
              fontSize: 12,
              background:
                state.syncSettings.lastSyncStatus === 'error'
                  ? 'var(--accent-rose-dim)'
                  : 'var(--accent-sky-dim)',
              color:
                state.syncSettings.lastSyncStatus === 'error' ? '#fda4af' : '#7dd3fc',
            }}
          >
            {state.syncSettings.lastSyncMessage}
            {state.syncSettings.lastSyncedAt && (
              <span style={{ opacity: 0.8 }}>
                {' '}
                • {new Date(state.syncSettings.lastSyncedAt).toLocaleString('fr-FR')}
              </span>
            )}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
          <button
            type="button"
            onClick={handleTestPing}
            disabled={testingPing}
            className="btn-secondary"
          >
            <RefreshCw size={15} className={testingPing ? 'spin' : ''} />
            {testingPing ? 'Test...' : 'Tester connexion'}
          </button>

          <button
            type="button"
            onClick={onPullFromSheets}
            className="btn-secondary"
            style={{ borderColor: 'rgba(56,189,248,0.4)', color: '#38bdf8' }}
          >
            <CloudDownload size={15} />
            Importer du Sheet
          </button>

          <button
            type="button"
            onClick={onPushToSheets}
            className="btn-primary"
            style={{ minHeight: 44 }}
          >
            <CloudUpload size={16} />
            Envoyer vers Sheet
          </button>
        </div>

        {/* Setup Guide */}
        <div
          style={{
            marginTop: 4,
            padding: 14,
            borderRadius: 14,
            background: 'var(--bg-input)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <strong style={{ fontSize: 13, color: '#fb923c' }}>
              Guide express (1 seule fois, 2 minutes) :
            </strong>
            <button type="button" onClick={handleCopyCode} className="btn-secondary" style={{ minHeight: 34, fontSize: 11.5, padding: '0 10px' }}>
              {copiedCode ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
              {copiedCode ? 'Code.gs copié !' : 'Copier Code.gs'}
            </button>
          </div>
          <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: '#cbd5e1', lineHeight: 1.65 }}>
            <li>Ouvre ton Google Sheet puis clique sur <strong>Extensions ➔ Apps Script</strong>.</li>
            <li>Supprime le texte par défaut, colle le contenu de <strong>Code.gs</strong> (bouton ci-dessus) et enregistre (<code className="mono">Ctrl+S</code>).</li>
            <li>Clique sur <strong>Déployer ➔ Nouveau déploiement ➔ Application Web</strong>.</li>
            <li>Choisis <em>Exécuter en tant que : Moi</em> et <em>Qui a accès : Tout le monde</em>, puis valide.</li>
            <li>Copie l’URL <code className="mono">.../exec</code> obtenue et colle-la dans le champ ci-dessus (PIN par défaut : <code className="mono">2026</code>).</li>
          </ol>

          <button
            type="button"
            onClick={() => setShowCodeBox((s) => !s)}
            style={{ marginTop: 10, fontSize: 11.5, color: '#38bdf8', fontWeight: 700 }}
          >
            {showCodeBox ? 'Masquer Code.gs' : 'Afficher Code.gs ici'}
          </button>

          {showCodeBox && (
            <textarea
              readOnly
              value={appsScriptCode}
              rows={8}
              className="field-input mono"
              style={{ marginTop: 8, fontSize: 11, lineHeight: 1.4 }}
            />
          )}
        </div>
      </section>

      {/* Backups, Demo & Danger Zone */}
      <section className="card section-stack">
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Database size={18} color="#38bdf8" /> Sauvegardes, Export & Simulation
        </h2>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
          <button
            type="button"
            onClick={() => {
              triggerHapticTap();
              downloadFile(
                exportWorkoutsCSV(state.logs),
                `winter_arc_phase3_${new Date().toISOString().slice(0, 10)}.csv`,
                'text/csv;charset=utf-8'
              );
              onNotify('Export CSV téléchargé !');
            }}
            className="btn-secondary"
          >
            Exporter Séances (.CSV)
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHapticTap();
              downloadFile(
                exportBackupJSON(state),
                `winter_arc_backup_${new Date().toISOString().slice(0, 10)}.json`,
                'application/json'
              );
              onNotify('Sauvegarde JSON téléchargée !');
            }}
            className="btn-secondary"
          >
            Sauvegarde Complète (.JSON)
          </button>

          <label className="btn-secondary" style={{ cursor: 'pointer' }}>
            Restaurer Backup (.JSON)
            <input type="file" accept=".json" onChange={handleImportFile} style={{ display: 'none' }} />
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
          <button
            type="button"
            onClick={() => {
              triggerHapticTap();
              onLoadDemo();
            }}
            className="btn-secondary"
            style={{ borderColor: 'rgba(249,115,22,0.4)', color: '#fb923c' }}
          >
            <FlaskConical size={16} /> Simuler S17–S18 (Démo)
          </button>

          <button
            type="button"
            onClick={() => {
              if (window.confirm('Réinitialiser toutes les saisies locales à zéro ? (Votre Google Sheet reste intact)')) {
                onResetAll();
              }
            }}
            className="btn-secondary"
            style={{ borderColor: 'rgba(244,63,94,0.35)', color: '#fb7185' }}
          >
            <Trash2 size={16} /> Tout remettre à zéro
          </button>
        </div>
      </section>
    </div>
  );
}
