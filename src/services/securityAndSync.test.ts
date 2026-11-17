import { afterEach, describe, expect, it } from 'vitest';
import { validateAppsScriptUrl } from './sheetsSync';
import {
  escapeCSVCell,
  exportWorkoutsCSV,
  getDefaultAppState,
  loadAppState,
  validateAndSanitizeBackupJSON,
} from './storage';

describe('Security, CSV/JSON Sanitization & Sync URL Guards', () => {
  const originalStorage = globalThis.localStorage;

  afterEach(() => {
    if (originalStorage) {
      Object.defineProperty(globalThis, 'localStorage', {
        value: originalStorage,
        configurable: true,
      });
    } else {
      Reflect.deleteProperty(globalThis, 'localStorage');
    }
  });

  it('enforces strict HTTPS Google Apps Script domains only', () => {
    expect(validateAppsScriptUrl('')).not.toBeNull();
    expect(validateAppsScriptUrl('http://script.google.com/macros/s/abc/exec')).toContain('HTTPS');
    expect(validateAppsScriptUrl('https://evil.example.com/exec')).toContain('script.google.com');
    expect(validateAppsScriptUrl('javascript:alert(1)')).not.toBeNull();
    expect(
      validateAppsScriptUrl('https://script.google.com/macros/s/AKfycbxTestDeploymentId/exec')
    ).toBeNull();
  });

  it('neutralizes formula injection payloads in CSV cells and exports', () => {
    expect(escapeCSVCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCSVCell('+1+1')).toBe('"\'+1+1"');
    expect(escapeCSVCell('-2+3')).toBe('"\'-2+3"');
    expect(escapeCSVCell('@SUM(A1:A2)')).toBe('"\'@SUM(A1:A2)"');
    expect(escapeCSVCell('Séries: 26×10')).toBe('"Séries: 26×10"');

    const base = getDefaultAppState();
    base.logs['S17_0_0'].sheetNote = '=HYPERLINK("https://evil.example","click")';
    const csv = exportWorkoutsCSV(base.logs);
    expect(csv).toContain('"\'=HYPERLINK(""https://evil.example"",""click"")"');
  });

  it('sanitizes untrusted JSON backup imports and blocks prototype pollution', () => {
    const base = getDefaultAppState();
    const maliciousBackup = JSON.stringify({
      logs: {
        S17_0_0: {
          actualWeight: '10',
          actualReps: '8',
          actualRpe: 'Fri May 08 2026 00:00:00 GMT+0200',
          status: 'FAIT',
          done: true,
        },
        UNKNOWN_KEY: {
          actualWeight: '999',
        },
        __proto__: { polluted: true },
      },
      biometrics: [
        {
          weight: '83.5',
          kneePain: 1,
          creatineWater: 'invalid_bool',
        },
      ],
      sessionKneeCheck: {
        S17_1: 99,
        BAD_KEY: 5,
      },
    });

    const sanitized = validateAndSanitizeBackupJSON(
      maliciousBackup,
      base.logs,
      base.biometrics,
      base.sessionKneeCheck
    );

    expect(Object.keys(sanitized.logs)).toHaveLength(224);
    expect(sanitized.logs['S17_0_0'].actualRpe).toBe('8.5');
    expect(sanitized.biometrics[0].weight).toBe('83.5');
    expect(sanitized.biometrics[0].creatineWater).toBe(true); // preserved fallback boolean
    expect(sanitized.sessionKneeCheck['S17_1']).toBe(10); // clamped 0..10
    expect(sanitized.sessionKneeCheck['BAD_KEY']).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('heals corrupted Date-string RPE values when loading from localStorage', () => {
    const base = getDefaultAppState();
    const stored = {
      ...base,
      logs: {
        S17_0_0: {
          ...base.logs['S17_0_0'],
          actualWeight: '1',
          actualReps: '7.5',
          actualRpe: 'Fri May 08 2026 00:00:00 GMT+0200',
          status: 'FAIT',
          done: true,
        },
      },
    };

    const store = new Map<string, string>([
      ['winter_arc_phase3_pwa_v1', JSON.stringify(stored)],
    ]);
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
      configurable: true,
    });

    const loaded = loadAppState();
    expect(loaded.logs['S17_0_0'].actualRpe).toBe('8.5');
    expect(loaded.logs['S17_0_0'].done).toBe(true);
  });
});
