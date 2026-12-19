import {
  addVec3,
  distanceVec3,
  dotVec3,
  forwardFromQuat,
  normalizeVec3,
  rotateTowardDirection,
  scaleVec3,
  subVec3,
} from './math';
import type { AircraftEntity, BulletEntity, MissileEntity } from './types';
import { WORLD_CONFIG } from './types';

export function findBestLockTarget(
  shooter: AircraftEntity,
  enemies: AircraftEntity[],
  preferredId: string | null
): AircraftEntity | null {
  const fwd = forwardFromQuat(shooter.orientation);
  let best: AircraftEntity | null = null;
  let bestScore = Infinity;

  for (const e of enemies) {
    if (!e.alive || e.faction === shooter.faction) continue;
    const dist = distanceVec3(shooter.position, e.position);
    if (dist > WORLD_CONFIG.missileLockRange) continue;
    const dir = normalizeVec3(subVec3(e.position, shooter.position));
    const cosAngle = dotVec3(fwd, dir);
    if (cosAngle < WORLD_CONFIG.missileLockConeCos) continue;

    // Favor currently selected target and centered targets
    let score = dist + (1 - cosAngle) * 1800;
    if (e.id === preferredId) score *= 0.65;
    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

export function stepBullets(
  bullets: BulletEntity[],
  aircrafts: AircraftEntity[],
  dt: number,
  onHit: (bullet: BulletEntity, target: AircraftEntity) => void
): BulletEntity[] {
  const aliveBullets: BulletEntity[] = [];
  for (const b of bullets) {
    b.life -= dt;
    if (b.life <= 0) continue;

    b.position = addVec3(b.position, scaleVec3(b.velocity, dt));
    if (b.position.y <= WORLD_CONFIG.oceanLevel) continue;

    let hit = false;
    for (const a of aircrafts) {
      if (!a.alive || a.id === b.ownerId || a.faction === b.faction) continue;
      if (distanceVec3(b.position, a.position) < 22) {
        onHit(b, a);
        hit = true;
        break;
      }
    }
    if (!hit) {
      aliveBullets.push(b);
    }
  }
  return aliveBullets;
}

export function stepMissiles(
  missiles: MissileEntity[],
  aircrafts: AircraftEntity[],
  dt: number,
  onHit: (missile: MissileEntity, target: AircraftEntity) => void
): MissileEntity[] {
  const aliveMissiles: MissileEntity[] = [];
  for (const m of missiles) {
    m.life -= dt;
    if (m.life <= 0) continue;

    if (m.targetId) {
      const target = aircrafts.find((a) => a.id === m.targetId && a.alive);
      if (target) {
        const toTarget = subVec3(target.position, m.position);
        const dist = Math.max(distanceVec3(target.position, m.position), 1);
        const losDir = normalizeVec3(toTarget);
        const relVel = subVec3(m.velocity, target.velocity);
        const closingSpeed = Math.max(
          relVel.x * losDir.x + relVel.y * losDir.y + relVel.z * losDir.z,
          m.speed * 0.45
        );
        // Closing-rate Proportional Navigation lead
        const timeToGo = Math.min(dist / closingSpeed, 1.35);
        const aimPoint = addVec3(target.position, scaleVec3(target.velocity, timeToGo * 0.72));
        const desiredDir = normalizeVec3(subVec3(aimPoint, m.position));
        m.orientation = rotateTowardDirection(m.orientation, desiredDir, m.turnRate * dt);
      }
    }

    const fwd = forwardFromQuat(m.orientation);
    m.velocity = scaleVec3(fwd, m.speed);
    m.position = addVec3(m.position, scaleVec3(m.velocity, dt));

    if (m.position.y <= WORLD_CONFIG.oceanLevel) continue;

    let hit = false;
    for (const a of aircrafts) {
      if (!a.alive || a.id === m.ownerId || a.faction === m.faction) continue;
      if (distanceVec3(m.position, a.position) < 28) {
        onHit(m, a);
        hit = true;
        break;
      }
    }
    if (!hit) {
      aliveMissiles.push(m);
    }
  }
  return aliveMissiles;
}
