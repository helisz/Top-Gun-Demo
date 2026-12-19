import {
  clamp,
  forwardFromQuat,
  lerp,
  multiplyQuat,
  normalizeQuat,
  quatFromAxisAngle,
  rightFromQuat,
  rotateTowardDirection,
  scaleVec3,
  upFromQuat,
} from './math';
import type { AircraftEntity, AircraftSpec, ControlFrame, ControlMode } from './types';
import { WORLD_CONFIG } from './types';

export function stepAircraftPhysics(
  aircraft: AircraftEntity,
  spec: AircraftSpec,
  input: ControlFrame,
  controlMode: ControlMode,
  dt: number
): void {
  if (!aircraft.alive) return;

  // Smooth control feel like Ace Combat (prevents snappy camera jerks)
  const smoothRate = 1 - Math.exp(-8.5 * dt);
  aircraft.pitchInputSmooth = lerp(aircraft.pitchInputSmooth, clamp(input.pitch, -1, 1), smoothRate);
  aircraft.rollInputSmooth = lerp(aircraft.rollInputSmooth, clamp(input.roll, -1, 1), smoothRate);

  const pitchInput = aircraft.pitchInputSmooth;
  const rollInput = aircraft.rollInputSmooth;
  const yawInput = clamp(input.yaw, -1, 1);

  // Speed & Throttle
  const throttleCmd = clamp(input.throttle, -1, 1);
  let targetSpeed = spec.cruiseSpeed;
  if (throttleCmd > 0.05) {
    targetSpeed = lerp(spec.cruiseSpeed, spec.maxSpeed, throttleCmd);
    aircraft.afterburner = throttleCmd > 0.4;
  } else if (throttleCmd < -0.05) {
    targetSpeed = lerp(spec.cruiseSpeed, spec.minSpeed, -throttleCmd);
    aircraft.afterburner = false;
  } else {
    aircraft.afterburner = false;
  }

  // Slight gravity energy effect (diving accelerates, climbing bleeds speed)
  const fwdBefore = forwardFromQuat(aircraft.orientation);
  const slopeEnergy = -fwdBefore.y * 28;
  const accelRate = targetSpeed >= aircraft.speed ? spec.accel : spec.decel;
  const speedDelta = clamp(targetSpeed - aircraft.speed, -accelRate * dt, accelRate * dt);
  aircraft.speed = clamp(
    aircraft.speed + speedDelta + slopeEnergy * dt,
    spec.minSpeed * 0.85,
    spec.maxSpeed * 1.12
  );
  aircraft.throttleValue = clamp(
    (aircraft.speed - spec.minSpeed) / (spec.maxSpeed - spec.minSpeed),
    0,
    1
  );

  // Classic Ace Combat High-G turn: airbrake + hard turn trades speed for sharp agility
  const hardTurn = Math.abs(pitchInput) > 0.45 || Math.abs(rollInput) > 0.45;
  aircraft.highG = throttleCmd < -0.25 && hardTurn && aircraft.speed > spec.minSpeed * 1.05;
  const highGBoost = aircraft.highG ? 1.52 : 1.0;

  // Turn rates scale slightly with speed (sweet spot near cruise)
  const turnFactor = clamp(aircraft.speed / spec.cruiseSpeed, 0.72, 1.16) * highGBoost;

  if (aircraft.highG) {
    aircraft.speed = Math.max(spec.minSpeed * 0.92, aircraft.speed - 38 * dt);
  }

  if (controlMode === 'novice') {
    // Ace Combat Novice: auto-leveling bank & smooth coordinated world yaw
    // Right-hand rule around forward (0,0,-1): +angle drops right wing (right.y < 0).
    const maxBankRad = aircraft.highG ? 1.02 : 0.82;
    const desiredBank = rollInput * maxBankRad;

    const worldYawDelta = -(rollInput * spec.yawRate * 1.45 + yawInput * spec.yawRate * 0.9) * turnFactor * dt;
    const pitchDelta = pitchInput * spec.pitchRate * 0.88 * turnFactor * dt;

    // 1. Apply coordinated world-Y yaw
    const qYaw = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, worldYawDelta);
    aircraft.orientation = normalizeQuat(multiplyQuat(qYaw, aircraft.orientation));

    // 2. Apply local-X pitch (clamped so nose never flips upside down in novice mode)
    const localRight = rightFromQuat(aircraft.orientation);
    const qPitch = quatFromAxisAngle(localRight, pitchDelta);
    const candidate = normalizeQuat(multiplyQuat(qPitch, aircraft.orientation));
    const candFwd = forwardFromQuat(candidate);
    if (Math.abs(candFwd.y) < 0.86) {
      aircraft.orientation = candidate;
    }

    // 3. Measure current bank angle with correct sign (+ = right wing down)
    // and apply NEGATIVE feedback so wings converge smoothly without oscillating.
    const curRight = rightFromQuat(aircraft.orientation);
    const curUp = upFromQuat(aircraft.orientation);
    const curBank = Math.atan2(-curRight.y, Math.max(curUp.y, 0.05));
    const bankErr = clamp(desiredBank - curBank, -Math.PI * 0.5, Math.PI * 0.5);
    const qBank = quatFromAxisAngle(
      forwardFromQuat(aircraft.orientation),
      bankErr * clamp(7.5 * dt, 0, 0.45)
    );
    aircraft.orientation = normalizeQuat(multiplyQuat(qBank, aircraft.orientation));
  } else {
    // Ace Combat Expert: true quaternion 6DOF pitch/roll/yaw
    // Right-hand rule around forward (0,0,-1): +rollInput banks right wing down.
    const localFwd = forwardFromQuat(aircraft.orientation);
    const localRight = rightFromQuat(aircraft.orientation);
    const localUp = upFromQuat(aircraft.orientation);

    const qRoll = quatFromAxisAngle(localFwd, rollInput * spec.rollRate * 0.9 * dt);
    const qPitch = quatFromAxisAngle(localRight, pitchInput * spec.pitchRate * 0.95 * turnFactor * dt);
    const qYaw = quatFromAxisAngle(localUp, -yawInput * spec.yawRate * turnFactor * dt);

    aircraft.orientation = normalizeQuat(
      multiplyQuat(qYaw, multiplyQuat(qPitch, multiplyQuat(qRoll, aircraft.orientation)))
    );
  }

  // Approximate G-force for camera & HUD feel
  const gLoad = 1 + Math.abs(pitchInput) * 5.2 + Math.abs(rollInput) * 1.9 + (aircraft.highG ? 2.6 : 0);
  aircraft.gForce = lerp(aircraft.gForce, gLoad, clamp(7 * dt, 0, 1));

  // Soft ocean pull-up protection if nose dives below floor
  if (aircraft.position.y < WORLD_CONFIG.minAltitude + 22 && forwardFromQuat(aircraft.orientation).y < -0.15) {
    const levelDir = { x: fwdBefore.x, y: 0.25, z: fwdBefore.z };
    aircraft.orientation = rotateTowardDirection(aircraft.orientation, levelDir, 2.0 * dt);
  }

  // Soft theater boundary turn-back
  const distXZ = Math.hypot(aircraft.position.x, aircraft.position.z);
  if (distXZ > WORLD_CONFIG.theaterRadius * 0.94) {
    const backDir = { x: -aircraft.position.x, y: 0, z: -aircraft.position.z };
    aircraft.orientation = rotateTowardDirection(aircraft.orientation, backDir, 1.2 * dt);
  }

  // Integrate velocity & position
  const fwd = forwardFromQuat(aircraft.orientation);
  aircraft.velocity = scaleVec3(fwd, aircraft.speed);
  aircraft.position = {
    x: aircraft.position.x + aircraft.velocity.x * dt,
    y: clamp(
      aircraft.position.y + aircraft.velocity.y * dt,
      WORLD_CONFIG.minAltitude,
      WORLD_CONFIG.maxAltitude
    ),
    z: aircraft.position.z + aircraft.velocity.z * dt,
  };
}
