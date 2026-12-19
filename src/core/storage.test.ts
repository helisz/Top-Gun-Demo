import { describe, expect, it } from 'vitest';
import { loadSaveData, saveMissionResult, savePrefs } from './storage';

describe('storage safe fallbacks', () => {
  it('returns default save data cleanly when localStorage is unavailable', () => {
    const data = loadSaveData();
    expect(data.bestRanks).toEqual({});
    expect(data.bestScores).toEqual({});
    expect(data.prefs).toEqual({});
  });

  it('handles saveMissionResult and savePrefs without throwing in Node', () => {
    const updated = saveMissionResult('op01-sweep', 'A', 2800);
    expect(updated.bestRanks['op01-sweep']).toBe('A');
    expect(updated.bestScores['op01-sweep']).toBe(2800);
    expect(() => savePrefs({ sensitivity: 1.1, invertPitch: true })).not.toThrow();
  });
});
