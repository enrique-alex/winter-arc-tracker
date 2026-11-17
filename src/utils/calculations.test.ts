import { describe, expect, it } from 'vitest';
import { BASE_WORKOUTS } from '../data/program';
import {
  aggregateHybridSets,
  applyOsgoodKneeRule,
  buildDefaultSetLogs,
  buildInitialBiometrics,
  buildInitialLogs,
  computeEpley1RM,
  computeExerciseTonnage,
  computeGlobalStats,
  computeProgressiveOverloadSuggestion,
  normalizeRpeValue,
  parseRepsRange,
  parseSheetNoteToSets,
  sanitizeDecimalInput,
  sanitizeIntegerInput,
} from './calculations';

describe('Winter Arc Calculations Engine', () => {
  it('builds 224 exercises and 756 total planned sets across 8 weeks', () => {
    const logs = buildInitialLogs();
    const bio = buildInitialBiometrics();
    const stats = computeGlobalStats(logs, bio);

    expect(Object.keys(logs)).toHaveLength(224);
    expect(stats.totalExercises).toBe(224);
    expect(stats.totalSetsPlanned).toBe(756);
    expect(stats.muscuSessionsPlanned).toBe(32);
    expect(stats.abBlocksPlanned).toBe(32); // 4 ab exercises per week * 8 weeks
  });

  it('applies S24 Deload -20% weight and reduced sets (70 sets total)', () => {
    const logs = buildInitialLogs();
    const bio = buildInitialBiometrics();
    const stats = computeGlobalStats(logs, bio);
    const s24 = stats.weeklyStats.find((w) => w.id === 'S24');

    expect(s24).toBeDefined();
    expect(s24?.setsTotal).toBe(70);
    // Lundi Exo 1 defaultWeight=10 -> 80% = 8
    expect(logs['S24_0_0'].targetWeight).toBe(8);
    // S21 progressive overload: defaultWeight=10 + stepIndex 4 * 1.25 = 15
    expect(logs['S21_0_0'].targetWeight).toBe(15);
  });

  it('computes Epley 1RM accurately', () => {
    expect(computeEpley1RM(100, 1)).toBe(100);
    expect(computeEpley1RM(100, 10)).toBe(133.3);
    expect(computeEpley1RM(0, 10)).toBe(0);
  });

  it('aggregates hybrid per-set logs cleanly for both UI tonnage and Google Sheet compatibility', () => {
    const agg = aggregateHybridSets(
      [
        { setIndex: 1, weight: '80', reps: '10', done: true },
        { setIndex: 2, weight: '80', reps: '9', done: true },
        { setIndex: 3, weight: '75', reps: '10', done: true },
        { setIndex: 4, weight: '75', reps: '10', done: true },
      ],
      4,
      106.7
    );

    expect(agg.totalTonnage).toBe(3020);
    expect(agg.completedSets).toBe(4);
    expect(Number(agg.actualWeight)).toBeCloseTo(77.4, 1);
    expect(Number(agg.actualReps)).toBe(9.8);
    expect(agg.sheetNote).toContain('80×10 / 80×9 / 75×10 / 75×10');
    expect(agg.sheetNote).toContain('1RM est: 106.7 kg');
  });

  it('computes exercise tonnage using per-set mode when enabled', () => {
    const logs = buildInitialLogs();
    const entry = logs['S17_0_1'];
    entry.usePerSet = true;
    entry.setLogs = [
      { setIndex: 1, weight: '26', reps: '10', done: true },
      { setIndex: 2, weight: '26', reps: '10', done: true },
      { setIndex: 3, weight: '28', reps: '8', done: true },
      { setIndex: 4, weight: '28', reps: '8', done: true },
    ];
    expect(computeExerciseTonnage(entry)).toBe(26 * 20 + 28 * 16);
  });

  it('recommends progressive weight jump when top of rep range is hit at RPE <= 8.5', () => {
    const logs = buildInitialLogs();
    const ex = BASE_WORKOUTS[0].exercises[1]; // Incliné 8-10, step 1kg
    logs['S17_0_1'].actualWeight = '26';
    logs['S17_0_1'].actualReps = '10';
    logs['S17_0_1'].actualRpe = '8';
    logs['S17_0_1'].done = true;

    const suggestion = computeProgressiveOverloadSuggestion('S18', 0, 1, ex, logs);
    expect(suggestion.type).toBe('increase_weight');
    expect(suggestion.suggestedWeight).toBe(27);
  });

  it('enforces Osgood knee safety thresholds properly', () => {
    expect(applyOsgoodKneeRule(1).level).toBe('green');
    expect(applyOsgoodKneeRule(2).weightFactor).toBe(1);

    const amber = applyOsgoodKneeRule(4);
    expect(amber.level).toBe('amber');
    expect(amber.weightFactor).toBe(0.8);
    expect(amber.disableQuads).toBe(false);

    const red = applyOsgoodKneeRule(5);
    expect(red.level).toBe('red');
    expect(red.disableQuads).toBe(true);
  });

  it('parses rep ranges including timed isometric exercises', () => {
    expect(parseRepsRange('8-10')).toEqual({ min: 8, max: 10, isTimed: false, isSuperset: false });
    expect(parseRepsRange('40-45s')).toEqual({ min: 40, max: 45, isTimed: true, isSuperset: false });
    expect(parseRepsRange('12 + 12')).toEqual({ min: 12, max: 12, isTimed: false, isSuperset: true });
  });

  it('sanitizes French iOS comma decimal inputs and integer inputs cleanly', () => {
    expect(sanitizeDecimalInput('12,5')).toBe('12.5');
    expect(sanitizeDecimalInput('12,')).toBe('12.');
    expect(sanitizeDecimalInput('82..456kg')).toBe('82.45');
    expect(sanitizeDecimalInput('0')).toBe('0');
    expect(sanitizeIntegerInput('12a4')).toBe('124');
  });

  it('preserves explicit zero bodyweight in buildDefaultSetLogs', () => {
    const zeroSets = buildDefaultSetLogs(4, '0', '10');
    expect(zeroSets).toHaveLength(4);
    expect(zeroSets[0].weight).toBe('0');
    expect(zeroSets[0].reps).toBe('10');

    const emptySets = buildDefaultSetLogs(4, '', '');
    expect(emptySets[0].weight).toBe('');
    expect(emptySets[0].reps).toBe('');
  });

  it('rescues Google Sheets Date-corrupted RPE strings and French comma RPEs', () => {
    expect(normalizeRpeValue('8,5')).toBe('8.5');
    expect(normalizeRpeValue('8.5')).toBe('8.5');
    expect(normalizeRpeValue('Fri May 08 2026 00:00:00 GMT+0200 (heure d’été d’Europe centrale)')).toBe('8.5');
    expect(normalizeRpeValue('Thu May 07 2026 00:00:00 GMT+0000 (UTC)')).toBe('7.5');
    expect(normalizeRpeValue('2026-05-09T00:00:00.000Z')).toBe('9.5');
    expect(normalizeRpeValue('46150')).toBe('');
  });

  it('reconstructs per-set logs faithfully from Google Sheet Séries note', () => {
    const tractions = parseSheetNoteToSets(
      'Séries: 1×10 / 1×8 / 1×6 / 1×6 (Total: 30 kg | 1RM est: 1.3 kg)',
      4,
      true
    );
    expect(tractions).not.toBeNull();
    expect(tractions?.hasDistinctSets).toBe(true);
    expect(tractions?.setLogs.map((s) => `${s.weight}x${s.reps}`)).toEqual([
      '1x10',
      '1x8',
      '1x6',
      '1x6',
    ]);
    expect(tractions?.setLogs.every((s) => s.done)).toBe(true);

    const uniform = parseSheetNoteToSets('Séries: 26×10 / 26×10 / 26×10 / 26×10 (Total: 1040 kg)', 4, true);
    expect(uniform?.hasDistinctSets).toBe(false);

    const isometric = parseSheetNoteToSets('Séries: 45 / 40 / 40 (Total: 0 kg)', 3, true);
    expect(isometric?.hasDistinctSets).toBe(true);
    expect(isometric?.setLogs.map((s) => s.reps)).toEqual(['45', '40', '40']);

    const partial = parseSheetNoteToSets('Séries: 30×12 / 30×12', 4, false);
    expect(partial?.hasDistinctSets).toBe(true);
    expect(partial?.setLogs).toHaveLength(4);
    expect(partial?.setLogs[3]).toEqual({ setIndex: 4, weight: '', reps: '', done: false });

    expect(parseSheetNoteToSets('', 4, true)).toBeNull();
    expect(parseSheetNoteToSets('Note libre sans séries', 4, true)).toBeNull();
  });
});
