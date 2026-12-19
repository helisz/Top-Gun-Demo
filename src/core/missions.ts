import type { MissionDef } from './types';

export const MISSIONS: MissionDef[] = [
  {
    id: 'op01-sweep',
    code: 'OP 01',
    title: 'STRAIT SWEEP',
    type: 'dogfight',
    timeOfDay: 'sunset',
    briefing: 'Establish air superiority over Sector 04. Splash the 3-ship hostile patrol.',
    enemyCount: 3,
    hasAce: true,
    surfaceTargets: 0,
    parTimeSec: 95,
    sRankScore: 3000,
  },
  {
    id: 'op02-strike',
    code: 'OP 02',
    title: 'IRON TIDE',
    type: 'strike',
    timeOfDay: 'day',
    briefing: 'Destroy 4 hostile naval pickets and neutralize their 2-ship CAP escort.',
    enemyCount: 2,
    hasAce: false,
    surfaceTargets: 4,
    parTimeSec: 120,
    sRankScore: 3400,
  },
  {
    id: 'op03-horizon',
    code: 'OP 03',
    title: 'GOLDEN HORIZON',
    type: 'boss',
    timeOfDay: 'sunset',
    briefing: 'High-altitude sunset intercept over the outer strait. Eliminate the elite ace squadron.',
    enemyCount: 4,
    hasAce: true,
    surfaceTargets: 0,
    parTimeSec: 135,
    sRankScore: 4200,
  },
];

export function getMissionById(id: string): MissionDef {
  return MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
}

export type MissionRank = 'S' | 'A' | 'B' | 'C';

export function computeMissionRank(
  mission: MissionDef,
  score: number,
  timeElapsed: number,
  hpRatio: number
): MissionRank {
  let points = 0;
  if (score >= mission.sRankScore) points += 2;
  else if (score >= mission.sRankScore * 0.78) points += 1;

  if (timeElapsed <= mission.parTimeSec) points += 1;
  if (hpRatio >= 0.6) points += 1;

  if (points >= 4) return 'S';
  if (points === 3) return 'A';
  if (points >= 2) return 'B';
  return 'C';
}
