import {
  distanceVec3,
  dotVec3,
  forwardFromQuat,
  normalizeVec3,
  rightFromQuat,
  subVec3,
  upFromQuat,
} from './math';
import type { AircraftEntity, ControlFrame, MissileEntity } from './types';
import { WORLD_CONFIG } from './types';

export function computeAiControl(
  bot: AircraftEntity,
  target: AircraftEntity | null,
  incomingMissiles: MissileEntity[],
  dt: number
): ControlFrame {
  bot.aiTimer -= dt;

  // 1. Highest priority: terrain/ocean pull-up
  if (bot.position.y < WORLD_CONFIG.minAltitude + 135) {
    bot.aiState = 'pullup';
    const fwd = forwardFromQuat(bot.orientation);
    const up = upFromQuat(bot.orientation);
    const right = rightFromQuat(bot.orientation);
    const desired = normalizeVec3({ x: fwd.x, y: 0.65, z: fwd.z });
    const pitchCmd = dotVec3(desired, up) * 2.5;
    const rollCmd = dotVec3(desired, right) * 2.0;
    return {
      pitch: Math.max(-1, Math.min(1, pitchCmd + 0.65)),
      roll: Math.max(-1, Math.min(1, rollCmd)),
      yaw: 0,
      throttle: 0.85,
      fireGun: false,
      fireMissile: false,
      fireSpw: false,
      switchTarget: false,
      deployFlare: false,
      source: 'keyboard',
    };
  }

  // 2. Evade incoming missile
  const threat = incomingMissiles.find(
    (m) => m.targetId === bot.id && distanceVec3(m.position, bot.position) < 950
  );
  if (threat) {
    bot.aiState = 'evade';
    const phase = Math.sin(bot.aiTimer * 4.2 + bot.position.x * 0.01);
    return {
      pitch: 0.75,
      roll: phase >= 0 ? 0.95 : -0.95,
      yaw: 0,
      throttle: 1,
      fireGun: false,
      fireMissile: false,
      fireSpw: false,
      switchTarget: false,
      deployFlare: false,
      source: 'keyboard',
    };
  }

  // 3. No live target -> gentle orbit
  if (!target || !target.alive) {
    bot.aiState = 'circle';
    return {
      pitch: 0.05,
      roll: 0.45,
      yaw: 0,
      throttle: 0.1,
      fireGun: false,
      fireMissile: false,
      fireSpw: false,
      switchTarget: false,
      deployFlare: false,
      source: 'keyboard',
    };
  }

  // 4. Pursue or break away when too close
  const toTarget = subVec3(target.position, bot.position);
  const dist = Math.max(distanceVec3(target.position, bot.position), 1);
  const dirToTarget = normalizeVec3(toTarget);

  if (dist < 220 && bot.aiTimer <= 0) {
    bot.aiState = 'evade';
    bot.aiTimer = bot.isAce ? 2.1 : 2.8;
  } else if (dist > 450 && bot.aiState === 'evade' && bot.aiTimer <= 0) {
    bot.aiState = 'pursue';
    bot.aiTimer = 3.0;
  } else if (bot.aiState !== 'evade') {
    bot.aiState = 'pursue';
  }

  const fwd = forwardFromQuat(bot.orientation);
  const right = rightFromQuat(bot.orientation);
  const up = upFromQuat(bot.orientation);

  if (bot.aiState === 'evade') {
    const breakDir = normalizeVec3({
      x: -dirToTarget.x + right.x * 0.9,
      y: 0.25,
      z: -dirToTarget.z + right.z * 0.9,
    });
    return {
      pitch: Math.max(-1, Math.min(1, dotVec3(breakDir, up) * 2.2 + 0.35)),
      roll: Math.max(-1, Math.min(1, dotVec3(breakDir, right) * 2.2)),
      yaw: 0,
      throttle: 0.95,
      fireGun: false,
      fireMissile: false,
      fireSpw: false,
      switchTarget: false,
      deployFlare: false,
      source: 'keyboard',
    };
  }

  // Simple lead pursuit
  const leadTime = Math.min(dist / 620, 0.7);
  const leadPoint = {
    x: target.position.x + target.velocity.x * leadTime,
    y: target.position.y + target.velocity.y * leadTime,
    z: target.position.z + target.velocity.z * leadTime,
  };
  const desired = normalizeVec3(subVec3(leadPoint, bot.position));
  const align = dotVec3(fwd, dirToTarget);
  const agility = bot.isAce ? 2.6 : 1.75;

  const pitchCmd = Math.max(-1, Math.min(1, dotVec3(desired, up) * agility));
  const rollCmd = Math.max(-1, Math.min(1, dotVec3(desired, right) * agility));
  const yawCmd = Math.max(-1, Math.min(1, dotVec3(desired, right) * 0.6));

  const fireGun = dist < 820 && align > 0.965 && Math.random() < (bot.isAce ? 0.55 : 0.25);
  const fireMissile =
    bot.missiles > 0 &&
    bot.missileCooldown <= 0 &&
    dist > 420 &&
    dist < 1450 &&
    align > 0.92 &&
    Math.random() < (bot.isAce ? 0.035 : 0.014);

  return {
    pitch: pitchCmd,
    roll: rollCmd,
    yaw: yawCmd,
    throttle: dist > 1100 ? 0.9 : dist < 450 ? -0.15 : 0.35,
    fireGun,
    fireMissile,
    fireSpw: false,
    switchTarget: false,
    deployFlare: false,
    source: 'keyboard',
  };
}
