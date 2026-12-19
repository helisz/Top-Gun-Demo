import { describe, expect, it } from 'vitest';
import { InputManager } from './InputManager';

describe('InputManager', () => {
  it('applies invertPitch and sensitivity scaling to touch input', () => {
    const mgr = new InputManager();
    mgr.setSensitivity(0.5);
    mgr.setInvertPitch(true);
    mgr.setTouchState({ pitch: 1, roll: 0.8, fireGun: true });

    const frame = mgr.poll(1 / 60);
    expect(frame.source).toBe('touch');
    expect(frame.pitch).toBeCloseTo(-0.5, 5);
    expect(frame.roll).toBeCloseTo(0.4, 5);
    expect(frame.fireGun).toBe(true);
  });

  it('resets touch state cleanly back to neutral', () => {
    const mgr = new InputManager();
    mgr.setTouchState({ pitch: 1, roll: -1, fireMissile: true, deployFlare: true });
    mgr.reset();

    const frame = mgr.poll(1 / 60);
    expect(frame.pitch).toBe(0);
    expect(frame.roll).toBe(0);
    expect(frame.fireMissile).toBe(false);
    expect(frame.deployFlare).toBe(false);
  });

  it('clamps sensitivity between 0.3 and 2.0', () => {
    const mgr = new InputManager();
    mgr.setSensitivity(5);
    expect(mgr.sensitivity).toBe(2.0);
    mgr.setSensitivity(0.05);
    expect(mgr.sensitivity).toBe(0.3);
  });
});
