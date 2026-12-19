import type { MissionRank } from './missions';
import type { QualityTier } from '../engine/postfx/PostFxPipeline';
import type { CameraMode, ControlMode, Difficulty, FactionId, SpwType, TimeOfDay } from './types';

export interface SaveData {
  bestRanks: Record<string, MissionRank>;
  bestScores: Record<string, number>;
  prefs: {
    missionId?: string;
    faction?: FactionId;
    controlMode?: ControlMode;
    difficulty?: Difficulty;
    spw?: SpwType;
    sensitivity?: number;
    uiScale?: number;
    fov?: number;
    invertPitch?: boolean;
    cameraMode?: CameraMode;
    timeOfDay?: TimeOfDay;
    quality?: QualityTier;
    mouseSteering?: boolean;
    showTouch?: boolean;
    muted?: boolean;
  };
}

const STORAGE_KEY = 'pacific-skies-save-v1';

const RANK_ORDER: Record<MissionRank, number> = {
  S: 4,
  A: 3,
  B: 2,
  C: 1,
};

function defaultSave(): SaveData {
  return {
    bestRanks: {},
    bestScores: {},
    prefs: {},
  };
}

export function loadSaveData(): SaveData {
  try {
    if (typeof localStorage === 'undefined') return defaultSave();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      bestRanks: parsed.bestRanks ?? {},
      bestScores: parsed.bestScores ?? {},
      prefs: parsed.prefs ?? {},
    };
  } catch {
    return defaultSave();
  }
}

export function saveMissionResult(missionId: string, rank: MissionRank, score: number): SaveData {
  const data = loadSaveData();
  const prevRank = data.bestRanks[missionId];
  if (!prevRank || RANK_ORDER[rank] > RANK_ORDER[prevRank]) {
    data.bestRanks[missionId] = rank;
  }
  const prevScore = data.bestScores[missionId] ?? 0;
  if (score > prevScore) {
    data.bestScores[missionId] = score;
  }
  persist(data);
  return data;
}

export function savePrefs(partial: SaveData['prefs']): void {
  const data = loadSaveData();
  data.prefs = { ...data.prefs, ...partial };
  persist(data);
}

function persist(data: SaveData): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }
  } catch {
    // ignore storage quota errors
  }
}
