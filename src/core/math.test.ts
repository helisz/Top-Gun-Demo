import { describe, expect, it } from 'vitest';
import {
  dotVec3,
  forwardFromQuat,
  headingPitchRollFromQuat,
  normalizeQuat,
  quatFromAxisAngle,
  quatFromEulerYXZ,
  quatIdentity,
  rightFromQuat,
  rotateTowardDirection,
  slerpQuat,
  upFromQuat,
} from './math';

describe('Quaternion math', () => {
  it('maintains orthonormal basis after Euler rotations', () => {
    const q = quatFromEulerYXZ(0.7, 0.35, -0.4);
    const f = forwardFromQuat(q);
    const r = rightFromQuat(q);
    const u = upFromQuat(q);

    expect(dotVec3(f, r)).toBeCloseTo(0, 5);
    expect(dotVec3(f, u)).toBeCloseTo(0, 5);
    expect(dotVec3(r, u)).toBeCloseTo(0, 5);
  });

  it('slerps halfway between identity and 90-degree yaw', () => {
    const a = quatIdentity();
    const b = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2);
    const mid = slerpQuat(a, b, 0.5);
    const hpr = headingPitchRollFromQuat(mid);
    // +45 deg around +Y rotates -Z toward -X (heading 315 deg)
    expect(hpr.headingDeg).toBeCloseTo(315, 1);
  });

  it('rotates forward vector toward desired direction within maxAngleRad', () => {
    const start = quatIdentity();
    const next = rotateTowardDirection(start, { x: 1, y: 0, z: 0 }, 0.25);
    const f = forwardFromQuat(next);
    expect(f.x).toBeGreaterThan(0.2);
    expect(normalizeQuat(next).w).toBeGreaterThan(0.9);
  });
});
