export type FactionId = 'cn' | 'us';

export type ControlMode = 'novice' | 'expert';

export type GamePhase = 'menu' | 'playing' | 'paused' | 'victory' | 'defeat';

export type CameraMode = 'chase' | 'cockpit';

export type TimeOfDay = 'day' | 'sunset';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type SpwType = 'qaam' | 'agm';

export type MissionType = 'dogfight' | 'strike' | 'boss';

export type AiState = 'pursue' | 'evade' | 'pullup' | 'circle';

export interface MissionDef {
  id: string;
  code: string;
  title: string;
  type: MissionType;
  timeOfDay: TimeOfDay;
  briefing: string;
  enemyCount: number;
  hasAce: boolean;
  surfaceTargets: number;
  parTimeSec: number;
  sRankScore: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface ControlFrame {
  pitch: number; // -1 (nose down) .. +1 (nose up)
  roll: number; // -1 (bank left) .. +1 (bank right)
  yaw: number; // -1 (rudder left) .. +1 (rudder right)
  throttle: number; // -1 (airbrake) .. 0 (cruise) .. +1 (afterburner)
  fireGun: boolean;
  fireMissile: boolean;
  fireSpw: boolean;
  switchTarget: boolean;
  deployFlare: boolean;
  source: 'keyboard' | 'mouse' | 'touch' | 'gamepad' | 'hybrid';
}

export interface AircraftSpec {
  id: 'long20' | 'raptorX';
  faction: FactionId;
  name: string;
  callsign: string;
  squadron: string;
  hullColor: number;
  accentColor: number;
  maxSpeed: number; // m/s
  cruiseSpeed: number;
  minSpeed: number;
  accel: number;
  decel: number;
  pitchRate: number; // rad/s
  rollRate: number; // rad/s
  yawRate: number; // rad/s
  maxHp: number;
  maxMissiles: number;
  missileReloadSec: number;
  gunCooldownSec: number;
}

export interface AircraftEntity {
  id: string;
  isPlayer: boolean;
  faction: FactionId;
  specId: AircraftSpec['id'];
  callsign: string;
  position: Vec3;
  orientation: Quat;
  velocity: Vec3;
  speed: number;
  throttleValue: number; // 0..1 normalized visual throttle
  afterburner: boolean;
  hp: number;
  maxHp: number;
  alive: boolean;
  missiles: number;
  maxMissiles: number;
  missileCooldown: number;
  missileReloadTimer: number;
  spwAmmo: number;
  maxSpwAmmo: number;
  spwCooldown: number;
  spwType: SpwType;
  gunCooldown: number;
  lockTargetId: string | null;
  lockProgress: number; // 0..1
  aiState: AiState;
  aiTimer: number;
  targetId: string | null;
  isAce: boolean;
  gForce: number;
  highG: boolean;
  flares: number;
  maxFlares: number;
  flareCooldown: number;
  rollInputSmooth: number;
  pitchInputSmooth: number;
}

export interface SurfaceTargetEntity {
  id: string;
  faction: FactionId;
  callsign: string;
  position: Vec3;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export interface BulletEntity {
  id: number;
  ownerId: string;
  faction: FactionId;
  position: Vec3;
  velocity: Vec3;
  life: number;
}

export interface MissileEntity {
  id: number;
  ownerId: string;
  faction: FactionId;
  targetId: string | null;
  position: Vec3;
  orientation: Quat;
  velocity: Vec3;
  speed: number;
  life: number;
  turnRate: number;
  damage: number;
  isSpw?: boolean;
  spwType?: SpwType;
}

export type SimEvent =
  | { type: 'gun_fire'; ownerId: string; position: Vec3 }
  | { type: 'missile_launch'; ownerId: string; targetId: string | null; position: Vec3; isSpw?: boolean }
  | { type: 'flare'; ownerId: string; position: Vec3 }
  | { type: 'hit'; targetId: string; position: Vec3; isMissile: boolean }
  | { type: 'explosion'; targetId: string; position: Vec3; isPlayer: boolean; isAce: boolean; isSurface?: boolean }
  | { type: 'lock_acquired'; targetId: string }
  | { type: 'radio'; speaker: string; text: string; faction: FactionId | 'awacs' };

export interface HudTargetInfo {
  id: string;
  callsign: string;
  isAce: boolean;
  isSurface: boolean;
  hp: number;
  maxHp: number;
  distance: number;
  position: Vec3;
  velocity: Vec3;
  isPrimary: boolean;
  isLocked: boolean;
  lockProgress: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  missionId: string;
  missionCode: string;
  missionTitle: string;
  missionType: MissionType;
  timeOfDay: TimeOfDay;
  faction: FactionId;
  controlMode: ControlMode;
  timeElapsed: number;
  kills: number;
  totalTargets: number;
  score: number;
  player: {
    callsign: string;
    speedKts: number;
    altitudeM: number;
    headingDeg: number;
    pitchDeg: number;
    rollDeg: number;
    hp: number;
    maxHp: number;
    missiles: number;
    maxMissiles: number;
    missileReady: boolean;
    missileReloadPct: number;
    spwType: SpwType;
    spwAmmo: number;
    maxSpwAmmo: number;
    spwReady: boolean;
    spwCooldownPct: number;
    flares: number;
    maxFlares: number;
    flareReady: boolean;
    flareCooldownPct: number;
    afterburner: boolean;
    highG: boolean;
    gForce: number;
    position: Vec3;
    orientation: Quat;
    velocity: Vec3;
  };
  targets: HudTargetInfo[];
  incomingMissileWarning: boolean;
  incomingMissileDistance: number;
  lowAltitudeWarning: boolean;
  outOfBoundsWarning: boolean;
  stallWarning: boolean;
  lockProgress: number;
  lockedTargetId: string | null;
  radioMessage: { speaker: string; text: string; faction: FactionId | 'awacs'; ttl: number } | null;
  inputSource: ControlFrame['source'];
}

export const SPW_SPECS: Record<
  SpwType,
  { name: string; label: string; maxAmmo: number; cooldownSec: number; speed: number; turnRate: number; damage: number; desc: string }
> = {
  qaam: {
    name: 'QAAM',
    label: 'Quick-Maneuver AAM',
    maxAmmo: 80,
    cooldownSec: 4.5,
    speed: 475,
    turnRate: 3.65,
    damage: 95,
    desc: 'High-G seeker for tight dogfights',
  },
  agm: {
    name: 'AGM',
    label: 'Anti-Ship / Ground',
    maxAmmo: 120,
    cooldownSec: 3.2,
    speed: 390,
    turnRate: 2.2,
    damage: 140,
    desc: 'Heavy warhead for naval & surface targets',
  },
};

export const DIFFICULTY_SPECS: Record<
  Difficulty,
  { label: string; enemyMissileDamage: number; enemyGunDamage: number; enemyMissileCooldown: number }
> = {
  easy: {
    label: 'EASY',
    enemyMissileDamage: 30,
    enemyGunDamage: 5,
    enemyMissileCooldown: 5.5,
  },
  normal: {
    label: 'NORMAL',
    enemyMissileDamage: 48, // Player HP (105-110) survives 2 hits; 3rd destroys
    enemyGunDamage: 8,
    enemyMissileCooldown: 4.2,
  },
  hard: {
    label: 'HARD',
    enemyMissileDamage: 60, // 2 hits destroy
    enemyGunDamage: 11,
    enemyMissileCooldown: 3.1,
  },
};

export const WORLD_CONFIG = {
  oceanLevel: 0,
  minAltitude: 18,
  maxAltitude: 2800,
  theaterRadius: 4200,
  missileLockRange: 2100,
  missileLockConeCos: Math.cos((25 * Math.PI) / 180),
  missileLockTime: 0.85,
  missileSpeed: 430,
  missileLife: 7.5,
  missileTurnRate: 2.35,
  missileDamage: 65,
  gunSpeed: 980,
  gunLife: 1.5,
  gunDamage: 9,
  gunRange: 1100,
  maxFlares: 6,
  flareCooldownSec: 5.5,
  flareBreakRange: 1400,
} as const;
