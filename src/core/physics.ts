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

  // Smooth control feel like Ace Combat
  const smoothRate = 1 - Math.exp(-10 * dt);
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

  // Turn rates scale slightly with speed (sweet spot near cruise)
  const turnFactor = clamp(aircraft.speed / spec.cruiseSpeed, 0.72, 1.18);

  if (controlMode === 'novice') {
    // Ace Combat Novice: roll auto-levels, steering banks & yaws smoothly in world frame
    const bankAngle = -rollInput * 0.92; // visual bank
    const worldYawDelta = -(rollInput * spec.yawRate * 1.55 + yawInput * spec.yawRate * 0.95) * turnFactor * dt;
    const pitchDelta = pitchInput * spec.pitchRate * 0.92 * turnFactor * dt;

    const qYaw = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, worldYawDelta);
    aircraft.orientation = normalizeQuat(multiplyQuat(qYaw, aircraft.orientation));

    const localRight = rightFromQuat(aircraft.orientation);
    const qPitch = quatFromAxisAngle(localRight, pitchDelta);
    const candidate = normalizeQuat(multiplyQuat(qPitch, aircraft.orientation));
    const candFwd = forwardFromQuat(candidate);
    if (Math.abs(candFwd.y) < 0.92) {
      aircraft.orientation = candidate;
    }

    // Auto-level roll toward desired bank angle around local forward axis
    const curRight = rightFromQuat(aircraft.orientation);
    const curUp = upFromQuat(aircraft.orientation);
    const curRoll = Math.atan2(curRight.y, curUp.y);
    const rollErr = bankAngle - curRoll;
    const qLevel = quatFromAxisAngle(forwardFromQuat(aircraft.orientation), rollErr * clamp(6 * dt, 0, 1));
    aircraft.orientation = normalizeQuat(multiplyQuat(qLevel, aircraft.orientation));
  } else {
    // Ace Combat Expert: true quaternion 6DOF pitch/roll/yaw
    const localFwd = forwardFromQuat(aircraft.orientation);
    const localRight = rightFromQuat(aircraft.orientation);
    const localUp = upFromQuat(aircraft.orientation);

    const qRoll = quatFromAxisAngle(localFwd, -rollInput * spec.rollRate * dt);
    const qPitch = quatFromAxisAngle(localRight, pitchInput * spec.pitchRate * turnFactor * dt);
    const qYaw = quatFromAxisAngle(localUp, -yawInput * spec.yawRate * turnFactor * dt);

    aircraft.orientation = normalizeQuat(
      multiplyQuat(qYaw, multiplyQuat(qPitch, multiplyQuat(qRoll, aircraft.orientation)))
    );
  }

  // Approximate G-force for camera & HUD feel
  const gLoad = 1 + Math.abs(pitchInput) * 5.8 + Math.abs(rollInput) * 2.1;
  aircraft.gForce = lerp(aircraft.gForce, gLoad, clamp(7 * dt, 0, 1));

  // Soft ocean pull-up protection for player if nose dives below floor
  if (aircraft.position.y < WORLD_CONFIG.minAltitude + 18 && forwardFromQuat(aircraft.orientation).y < -0.15) {
    const levelDir = { x: fwdBefore.x, y: 0.25, z: fwdBefore.z };
    aircraft.orientation = rotateTowardDirection(aircraft.orientation, levelDir, 2.2 * dt);
  }

  // Soft theater boundary turn-back
  const distXZ = Math.hypot(aircraft.position.x, aircraft.position.z);
  if (distXZ > WORLD_CONFIG.theaterRadius * 0.94) {
    const backDir = { x: -aircraft.position.x, y: 0, z: -aircraft.position.z };
    aircraft.orientation = rotateTowardDirection(aircraft.orientation, backDir, 1.3 * dt);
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
