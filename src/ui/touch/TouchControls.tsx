import React, { useEffect, useRef } from 'react';
import nipplejs from 'nipplejs';
import { applyStickCurve, type TouchInputState } from '../../core/input/InputManager';

interface TouchControlsProps {
  onChange: (partial: Partial<TouchInputState>) => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({ onChange }) => {
  const zoneRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = zoneRef.current;
    if (!el) return;

    const manager = nipplejs.create({
      zone: el,
      mode: 'static',
      position: { left: '50%', top: '50%' },
      color: 'rgba(110, 231, 183, 0.75)',
      size: 112,
    });

    manager.on('move', (_evt, data) => {
      if (!data.vector) return;
      onChange({
        roll: applyStickCurve(Math.max(-1, Math.min(1, data.vector.x)), 0.08, 1.35),
        pitch: applyStickCurve(Math.max(-1, Math.min(1, data.vector.y)), 0.08, 1.35),
      });
    });

    manager.on('end', () => {
      onChange({ roll: 0, pitch: 0 });
    });

    return () => {
      manager.destroy();
      onChange({
        roll: 0,
        pitch: 0,
        throttle: 0,
        fireGun: false,
        fireMissile: false,
        fireSpw: false,
        switchTarget: false,
        deployFlare: false,
      });
    };
  }, [onChange]);

  const bindHold = (patchOn: Partial<TouchInputState>, patchOff: Partial<TouchInputState>) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onChange(patchOn);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onChange(patchOff);
    },
    onPointerCancel: () => onChange(patchOff),
    onPointerLeave: () => onChange(patchOff),
  });

  return (
    <div className="touch-layer">
      <div className="touch-stick-zone" ref={zoneRef} />

      <div className="touch-actions">
        <div className="touch-row">
          <button className="touch-btn small" {...bindHold({ deployFlare: true }, { deployFlare: false })}>
            FLR
          </button>
          <button className="touch-btn small" {...bindHold({ throttle: 1 }, { throttle: 0 })}>
            AB
          </button>
          <button className="touch-btn small" {...bindHold({ throttle: -1 }, { throttle: 0 })}>
            BRK
          </button>
          <button className="touch-btn small" {...bindHold({ switchTarget: true }, { switchTarget: false })}>
            TGT
          </button>
        </div>
        <div className="touch-row">
          <button className="touch-btn spw" {...bindHold({ fireSpw: true }, { fireSpw: false })}>
            SPW
          </button>
          <button className="touch-btn primary" {...bindHold({ fireGun: true }, { fireGun: false })}>
            GUN
          </button>
          <button className="touch-btn danger" {...bindHold({ fireMissile: true }, { fireMissile: false })}>
            MSL
          </button>
        </div>
      </div>
    </div>
  );
};
