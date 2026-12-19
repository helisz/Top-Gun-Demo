import type { AircraftSpec, FactionId } from './types';

export const AIRCRAFT_SPECS: Record<AircraftSpec['id'], AircraftSpec> = {
  long20: {
    id: 'long20',
    faction: 'cn',
    name: 'J-20X Mighty Dragon',
    callsign: 'LONG-1',
    squadron: 'Azure Dragon Sq. // PLAAF',
    hullColor: 0x3b4652,
    accentColor: 0xf4c95d,
    maxSpeed: 315,
    cruiseSpeed: 185,
    minSpeed: 88,
    accel: 96,
    decel: 72,
    pitchRate: 1.85,
    rollRate: 2.85,
    yawRate: 0.9,
    maxHp: 110,
    maxMissiles: 160,
    missileReloadSec: 1.8,
    gunCooldownSec: 0.085,
  },
  raptorX: {
    id: 'raptorX',
    faction: 'us',
    name: 'F-22X Raptor II',
    callsign: 'REAPER-1',
    squadron: 'Thunderhawk Sq. // USAF',
    hullColor: 0x5c6b7a,
    accentColor: 0x38bdf8,
    maxSpeed: 300,
    cruiseSpeed: 180,
    minSpeed: 85,
    accel: 90,
    decel: 76,
    pitchRate: 2.0,
    rollRate: 3.05,
    yawRate: 0.95,
    maxHp: 105,
    maxMissiles: 160,
    missileReloadSec: 2.0,
    gunCooldownSec: 0.075,
  },
};

export function getPlayerSpec(faction: FactionId): AircraftSpec {
  return faction === 'cn' ? AIRCRAFT_SPECS.long20 : AIRCRAFT_SPECS.raptorX;
}

export function getEnemySpec(faction: FactionId): AircraftSpec {
  return faction === 'cn' ? AIRCRAFT_SPECS.raptorX : AIRCRAFT_SPECS.long20;
}

export const ENEMY_CALLSIGNS: Record<FactionId, string[]> = {
  cn: ['VIPER-1', 'VIPER-2', 'VALKYRIE-0'],
  us: ['JIAN-1', 'JIAN-2', 'TIANLONG-0'],
};
