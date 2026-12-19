export type FactionId = 'cn' | 'us';

export type ControlMode = 'novice' | 'expert';

export type GamePhase = 'menu' | 'playing' | 'paused' | 'victory' | 'defeat';

export type CameraMode = 'chase' | 'cockpit';

export type AiState = 'pursue' | 'evade' | 'pullup' | 'circle';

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
}

export type SimEvent =
  | { type: 'gun_fire'; ownerId: string; position: Vec3 }
  | { type: 'missile_launch'; ownerId: string; targetId: string | null; position: Vec3 }
  | { type: 'flare'; ownerId: string; position: Vec3 }
  | { type: 'hit'; targetId: string; position: Vec3; isMissile: boolean }
  | { type: 'explosion'; targetId: string; position: Vec3; isPlayer: boolean; isAce: boolean }
  | { type: 'lock_acquired'; targetId: string }
  | { type: 'radio'; speaker: string; text: string; faction: FactionId | 'awacs' };

export interface HudTargetInfo {
  id: string;
  callsign: string;
  isAce: boolean;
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
  faction: FactionId;
  controlMode: ControlMode;
  timeElapsed: number;
  kills: number;
  totalEnemies: number;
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

export const WORLD_CONFIG = {
  oceanLevel: 0,
  minAltitude: 18,
  maxAltitude: 2800,
  theaterRadius: 4200,
  missileLockRange: 1950,
  missileLockConeCos: Math.cos((24 * Math.PI) / 180),
  missileLockTime: 0.9,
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
