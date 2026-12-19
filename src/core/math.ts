import type { Quat, Vec3 } from './types';

export function vec3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export function cloneVec3(v: Vec3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scaleVec3(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function lengthSqVec3(v: Vec3): number {
  return v.x * v.x + v.y * v.y + v.z * v.z;
}

export function lengthVec3(v: Vec3): number {
  return Math.sqrt(lengthSqVec3(v));
}

export function normalizeVec3(v: Vec3): Vec3 {
  const len = lengthVec3(v);
  if (len < 1e-6) return { x: 0, y: 0, z: -1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function distanceVec3(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function quatIdentity(): Quat {
  return { x: 0, y: 0, z: 0, w: 1 };
}

export function cloneQuat(q: Quat): Quat {
  return { x: q.x, y: q.y, z: q.z, w: q.w };
}

export function normalizeQuat(q: Quat): Quat {
  const len = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
  if (len < 1e-8) return quatIdentity();
  return { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len };
}

export function multiplyQuat(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function quatFromAxisAngle(axis: Vec3, angleRad: number): Quat {
  const n = normalizeVec3(axis);
  const half = angleRad * 0.5;
  const s = Math.sin(half);
  return {
    x: n.x * s,
    y: n.y * s,
    z: n.z * s,
    w: Math.cos(half),
  };
}

export function rotateVecByQuat(v: Vec3, q: Quat): Vec3 {
  const u = { x: q.x, y: q.y, z: q.z };
  const s = q.w;
  const uv = crossVec3(u, v);
  const uuv = crossVec3(u, uv);
  return {
    x: v.x + 2 * (s * uv.x + uuv.x),
    y: v.y + 2 * (s * uv.y + uuv.y),
    z: v.z + 2 * (s * uv.z + uuv.z),
  };
}

export function forwardFromQuat(q: Quat): Vec3 {
  return normalizeVec3(rotateVecByQuat({ x: 0, y: 0, z: -1 }, q));
}

export function rightFromQuat(q: Quat): Vec3 {
  return normalizeVec3(rotateVecByQuat({ x: 1, y: 0, z: 0 }, q));
}

export function upFromQuat(q: Quat): Vec3 {
  return normalizeVec3(rotateVecByQuat({ x: 0, y: 1, z: 0 }, q));
}

export function slerpQuat(a: Quat, b: Quat, t: number): Quat {
  let cosHalfTheta = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  let bx = b.x;
  let by = b.y;
  let bz = b.z;
  let bw = b.w;

  if (cosHalfTheta < 0) {
    cosHalfTheta = -cosHalfTheta;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }

  if (cosHalfTheta > 0.9995) {
    return normalizeQuat({
      x: lerp(a.x, bx, t),
      y: lerp(a.y, by, t),
      z: lerp(a.z, bz, t),
      w: lerp(a.w, bw, t),
    });
  }

  const halfTheta = Math.acos(clamp(cosHalfTheta, -1, 1));
  const sinHalfTheta = Math.sqrt(1 - cosHalfTheta * cosHalfTheta);
  const ratioA = Math.sin((1 - t) * halfTheta) / sinHalfTheta;
  const ratioB = Math.sin(t * halfTheta) / sinHalfTheta;

  return normalizeQuat({
    x: a.x * ratioA + bx * ratioB,
    y: a.y * ratioA + by * ratioB,
    z: a.z * ratioA + bz * ratioB,
    w: a.w * ratioA + bw * ratioB,
  });
}

export function quatFromEulerYXZ(yaw: number, pitch: number, roll: number): Quat {
  const qy = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, yaw);
  const qx = quatFromAxisAngle({ x: 1, y: 0, z: 0 }, pitch);
  const qz = quatFromAxisAngle({ x: 0, y: 0, z: 1 }, roll);
  return normalizeQuat(multiplyQuat(multiplyQuat(qy, qx), qz));
}

export function headingPitchRollFromQuat(q: Quat): {
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
} {
  const fwd = forwardFromQuat(q);
  const right = rightFromQuat(q);
  const up = upFromQuat(q);

  const headingRad = Math.atan2(fwd.x, -fwd.z);
  const headingDeg = ((headingRad * 180) / Math.PI + 360) % 360;
  const pitchDeg = (Math.asin(clamp(fwd.y, -1, 1)) * 180) / Math.PI;
  const rollDeg = (Math.atan2(right.y, up.y) * 180) / Math.PI;
  return { headingDeg, pitchDeg, rollDeg };
}

export function rotateTowardDirection(
  current: Quat,
  targetDir: Vec3,
  maxAngleRad: number
): Quat {
  const fwd = forwardFromQuat(current);
  const desired = normalizeVec3(targetDir);
  const d = clamp(dotVec3(fwd, desired), -1, 1);
  const angle = Math.acos(d);
  if (angle < 1e-4) return current;

  let axis = crossVec3(fwd, desired);
  if (lengthSqVec3(axis) < 1e-6) {
    axis = upFromQuat(current);
  }
  const step = Math.min(angle, maxAngleRad);
  const dq = quatFromAxisAngle(axis, step);
  return normalizeQuat(multiplyQuat(dq, current));
}
