import { clamp } from '../math';
import type { ControlFrame } from '../types';

export function applyDeadzone(value: number, deadzone = 0.14): number {
  const abs = Math.abs(value);
  if (abs <= deadzone) return 0;
  return Math.sign(value) * clamp((abs - deadzone) / (1 - deadzone), 0, 1);
}

/**
 * Applies deadzone and a gentle exponential curve so small stick deflections
 * offer precise aiming while full deflection reaches maximum turn authority.
 */
export function applyStickCurve(value: number, deadzone = 0.1, exponent = 1.35): number {
  const dz = applyDeadzone(value, deadzone);
  if (dz === 0) return 0;
  return Math.sign(dz) * Math.pow(Math.abs(dz), exponent);
}

export interface TouchInputState {
  pitch: number;
  roll: number;
  throttle: number;
  fireGun: boolean;
  fireMissile: boolean;
  fireSpw: boolean;
  switchTarget: boolean;
  deployFlare: boolean;
}

export class InputManager {
  invertPitch = false;
  sensitivity = 1.0;
  mouseSteering = false;

  private keys = new Set<string>();
  private mouseLeftDown = false;
  private mouseRightDown = false;
  private mousePitch = 0;
  private mouseRoll = 0;
  private mouseActive = false;
  private mouseDecayTimer = 0;

  private touchState: TouchInputState = {
    pitch: 0,
    roll: 0,
    throttle: 0,
    fireGun: false,
    fireMissile: false,
    fireSpw: false,
    switchTarget: false,
    deployFlare: false,
  };
  private touchActive = false;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;
  private boundBlur: () => void;

  private attachedElement: HTMLElement | null = null;

  constructor() {
    this.boundKeyDown = (e) => {
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)
      ) {
        e.preventDefault();
      }
      this.keys.add(e.code);
    };

    this.boundKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this.boundMouseMove = (e) => {
      if (!this.attachedElement || !this.mouseSteering) return;
      const rect = this.attachedElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      this.mouseRoll = applyStickCurve(clamp(nx * 1.1, -1, 1), 0.12, 1.4);
      this.mousePitch = applyStickCurve(clamp(-ny * 1.1, -1, 1), 0.12, 1.4);
      this.mouseActive = true;
      this.mouseDecayTimer = 1.4;
    };

    this.boundMouseDown = (e) => {
      if (e.button === 0) this.mouseLeftDown = true;
      if (e.button === 2) this.mouseRightDown = true;
    };

    this.boundMouseUp = (e) => {
      if (e.button === 0) this.mouseLeftDown = false;
      if (e.button === 2) this.mouseRightDown = false;
    };

    this.boundContextMenu = (e) => {
      e.preventDefault();
    };

    this.boundBlur = () => {
      this.reset();
    };
  }

  reset(): void {
    this.keys.clear();
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.mousePitch = 0;
    this.mouseRoll = 0;
    this.mouseActive = false;
    this.mouseDecayTimer = 0;
    this.touchState = {
      pitch: 0,
      roll: 0,
      throttle: 0,
      fireGun: false,
      fireMissile: false,
      fireSpw: false,
      switchTarget: false,
      deployFlare: false,
    };
    this.touchActive = false;
  }

  setInvertPitch(enabled: boolean): void {
    this.invertPitch = enabled;
  }

  setSensitivity(value: number): void {
    this.sensitivity = clamp(value, 0.3, 2.0);
  }

  setMouseSteering(enabled: boolean): void {
    this.mouseSteering = enabled;
    if (!enabled) {
      this.mouseActive = false;
      this.mousePitch = 0;
      this.mouseRoll = 0;
    }
  }

  vibrate(durationMs = 120, weakMagnitude = 0.25, strongMagnitude = 0.45): void {
    try {
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
      const pads = navigator.getGamepads();
      const pad = pads?.[0] ?? pads?.[1] ?? null;
      const actuator = (pad as { vibrationActuator?: { playEffect?: (type: string, params: Record<string, number>) => Promise<unknown> } } | null)?.vibrationActuator;
      if (actuator?.playEffect) {
        void actuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration: durationMs,
          weakMagnitude: clamp(weakMagnitude, 0, 1),
          strongMagnitude: clamp(strongMagnitude, 0, 1),
        });
      }
    } catch {
      // ignore unsupported rumble API
    }
  }

  attach(element: HTMLElement): void {
    this.attachedElement = element;
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    element.addEventListener('mousemove', this.boundMouseMove);
    element.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    element.addEventListener('contextmenu', this.boundContextMenu);
  }

  detach(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    if (this.attachedElement) {
      this.attachedElement.removeEventListener('mousemove', this.boundMouseMove);
      this.attachedElement.removeEventListener('mousedown', this.boundMouseDown);
      this.attachedElement.removeEventListener('contextmenu', this.boundContextMenu);
      this.attachedElement = null;
    }
    window.removeEventListener('mouseup', this.boundMouseUp);
  }

  setTouchState(partial: Partial<TouchInputState>): void {
    this.touchState = { ...this.touchState, ...partial };
    this.touchActive =
      Math.abs(this.touchState.pitch) > 0.01 ||
      Math.abs(this.touchState.roll) > 0.01 ||
      Math.abs(this.touchState.throttle) > 0.01 ||
      this.touchState.fireGun ||
      this.touchState.fireMissile ||
      this.touchState.fireSpw ||
      this.touchState.switchTarget ||
      this.touchState.deployFlare;
  }

  poll(dt: number): ControlFrame {
    if (this.mouseDecayTimer > 0) {
      this.mouseDecayTimer -= dt;
      if (this.mouseDecayTimer <= 0 && !this.mouseLeftDown) {
        this.mouseActive = false;
      }
    }

    // 1. Keyboard
    let kbPitch = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) kbPitch += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) kbPitch -= 1;

    let kbRoll = 0;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kbRoll += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kbRoll -= 1;

    let kbYaw = 0;
    if (this.keys.has('KeyE')) kbYaw += 1;
    if (this.keys.has('KeyQ')) kbYaw -= 1;

    let kbThrottle = 0;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) kbThrottle += 1;
    if (this.keys.has('ControlLeft') || this.keys.has('KeyC')) kbThrottle -= 1;

    const kbGun = this.keys.has('Space');
    const kbMissile = this.keys.has('KeyF') || this.keys.has('KeyM');
    const kbSpw = this.keys.has('KeyG') || this.keys.has('KeyB');
    const kbSwitch = this.keys.has('Tab') || this.keys.has('KeyT');
    const kbFlare = this.keys.has('KeyX') || this.keys.has('KeyR');

    // 2. Gamepad API
    let gpPitch = 0;
    let gpRoll = 0;
    let gpYaw = 0;
    let gpThrottle = 0;
    let gpGun = false;
    let gpMissile = false;
    let gpSpw = false;
    let gpSwitch = false;
    let gpFlare = false;
    let gpActive = false;

    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      const pads = navigator.getGamepads();
      const pad = pads?.[0] ?? pads?.[1] ?? null;
      if (pad) {
        gpRoll = applyStickCurve(pad.axes[0] ?? 0, 0.14, 1.35);
        gpPitch = applyStickCurve(-(pad.axes[1] ?? 0), 0.14, 1.35);
        gpYaw = applyStickCurve(pad.axes[2] ?? 0, 0.18, 1.35);
        const lt = pad.buttons[6]?.value ?? 0;
        const rt = pad.buttons[7]?.value ?? 0;
        gpThrottle = clamp(rt - lt, -1, 1);
        gpGun = Boolean(pad.buttons[0]?.pressed || pad.buttons[5]?.pressed);
        gpMissile = Boolean(pad.buttons[1]?.pressed || pad.buttons[4]?.pressed);
        gpSpw = Boolean(pad.buttons[11]?.pressed || pad.buttons[9]?.pressed);
        gpFlare = Boolean(pad.buttons[2]?.pressed || pad.buttons[8]?.pressed);
        gpSwitch = Boolean(pad.buttons[3]?.pressed);
        gpActive =
          Math.abs(gpRoll) > 0 ||
          Math.abs(gpPitch) > 0 ||
          Math.abs(gpYaw) > 0 ||
          Math.abs(gpThrottle) > 0.05 ||
          gpGun ||
          gpMissile ||
          gpSpw ||
          gpFlare ||
          gpSwitch;
      }
    }

    // 3. Combine sources cleanly (no resting cursor hijacking!)
    let pitch = kbPitch;
    let roll = kbRoll;
    let yaw = kbYaw;
    let throttle = kbThrottle;
    let fireGun = kbGun || this.mouseLeftDown;
    let fireMissile = kbMissile || this.mouseRightDown;
    let fireSpw = kbSpw;
    let switchTarget = kbSwitch;
    let deployFlare = kbFlare;
    let source: ControlFrame['source'] = 'keyboard';

    const kbSteering = Math.abs(kbPitch) > 0 || Math.abs(kbRoll) > 0;

    if (gpActive) {
      pitch = gpPitch || kbPitch;
      roll = gpRoll || kbRoll;
      yaw = gpYaw || kbYaw;
      throttle = Math.abs(gpThrottle) > 0.05 ? gpThrottle : kbThrottle;
      fireGun = fireGun || gpGun;
      fireMissile = fireMissile || gpMissile;
      fireSpw = fireSpw || gpSpw;
      switchTarget = switchTarget || gpSwitch;
      deployFlare = deployFlare || gpFlare;
      source = 'gamepad';
    } else if (this.touchActive) {
      pitch = this.touchState.pitch;
      roll = this.touchState.roll;
      throttle = this.touchState.throttle;
      fireGun = this.touchState.fireGun;
      fireMissile = this.touchState.fireMissile;
      fireSpw = this.touchState.fireSpw;
      switchTarget = this.touchState.switchTarget;
      deployFlare = this.touchState.deployFlare;
      source = 'touch';
    } else if (this.mouseSteering && !kbSteering && this.mouseActive) {
      pitch = this.mousePitch;
      roll = this.mouseRoll;
      source = 'mouse';
    }

    if (this.invertPitch) {
      pitch = -pitch;
    }

    const sens = this.sensitivity;
    return {
      pitch: clamp(pitch * sens, -1, 1),
      roll: clamp(roll * sens, -1, 1),
      yaw: clamp(yaw * sens, -1, 1),
      throttle: clamp(throttle, -1, 1),
      fireGun,
      fireMissile,
      fireSpw,
      switchTarget,
      deployFlare,
      source,
    };
  }
}
