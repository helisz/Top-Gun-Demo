import React from 'react';
import type { CameraMode, ControlMode, Difficulty, TimeOfDay } from '../../core/types';
import type { QualityTier } from '../../engine/postfx/PostFxPipeline';

interface OptionsPanelProps {
  sensitivity: number;
  uiScale: number;
  fov: number;
  difficulty: Difficulty;
  controlMode: ControlMode;
  invertPitch: boolean;
  cameraMode: CameraMode;
  timeOfDay: TimeOfDay;
  quality: QualityTier;
  mouseSteering: boolean;
  showTouch: boolean;
  muted: boolean;
  isFullscreen: boolean;
  onSensitivityChange: (v: number) => void;
  onUiScaleChange: (v: number) => void;
  onFovChange: (v: number) => void;
  onCycleDifficulty: () => void;
  onToggleControlMode: () => void;
  onToggleInvertPitch: () => void;
  onToggleCameraMode: () => void;
  onCycleTime: () => void;
  onCycleQuality: () => void;
  onToggleMouseSteering: () => void;
  onToggleTouch: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onBack: () => void;
}

export const OptionsPanel: React.FC<OptionsPanelProps> = ({
  sensitivity,
  uiScale,
  fov,
  difficulty,
  controlMode,
  invertPitch,
  cameraMode,
  timeOfDay,
  quality,
  mouseSteering,
  showTouch,
  muted,
  isFullscreen,
  onSensitivityChange,
  onUiScaleChange,
  onFovChange,
  onCycleDifficulty,
  onToggleControlMode,
  onToggleInvertPitch,
  onToggleCameraMode,
  onCycleTime,
  onCycleQuality,
  onToggleMouseSteering,
  onToggleTouch,
  onToggleMute,
  onToggleFullscreen,
  onBack,
}) => {
  return (
    <div className="panel options-panel">
      <div className="eyebrow">SYSTEM CONFIGURATION</div>
      <h2 className="panel-heading">OPTIONS</h2>

      <div className="settings-group">
        <div className="slider-row">
          <label htmlFor="sens-slider">CONTROL SENSITIVITY</label>
          <span className="slider-val">{sensitivity.toFixed(2)}x</span>
        </div>
        <input
          id="sens-slider"
          className="hud-slider"
          type="range"
          min={0.3}
          max={2.0}
          step={0.05}
          value={sensitivity}
          onChange={(e) => onSensitivityChange(Number(e.target.value))}
        />

        <div className="slider-row" style={{ marginTop: 10 }}>
          <label htmlFor="uiscale-slider">UI SCALE</label>
          <span className="slider-val">{Math.round(uiScale * 100)}%</span>
        </div>
        <input
          id="uiscale-slider"
          className="hud-slider"
          type="range"
          min={0.7}
          max={1.3}
          step={0.05}
          value={uiScale}
          onChange={(e) => onUiScaleChange(Number(e.target.value))}
        />

        <div className="slider-row" style={{ marginTop: 10 }}>
          <label htmlFor="fov-slider">CAMERA FOV (V)</label>
          <span className="slider-val">{Math.round(fov)}°</span>
        </div>
        <input
          id="fov-slider"
          className="hud-slider"
          type="range"
          min={40}
          max={90}
          step={1}
          value={fov}
          onChange={(e) => onFovChange(Number(e.target.value))}
        />
      </div>

      <div className="settings-grid">
        <button className="btn btn-secondary" onClick={onCycleDifficulty}>
          DIFFICULTY: {difficulty.toUpperCase()}
        </button>
        <button className="btn btn-secondary" onClick={onToggleControlMode}>
          CONTROLS: {controlMode === 'novice' ? 'NOVICE' : 'EXPERT'}
        </button>
        <button className="btn btn-secondary" onClick={onToggleInvertPitch}>
          INVERT Y: {invertPitch ? 'ON' : 'OFF'}
        </button>
        <button className="btn btn-secondary" onClick={onToggleCameraMode}>
          CAMERA: {cameraMode === 'cockpit' ? 'HUD VIEW' : 'CHASE'}
        </button>
        <button className="btn btn-secondary" onClick={onCycleTime}>
          LIGHTING: {timeOfDay.toUpperCase()}
        </button>
        <button className="btn btn-secondary" onClick={onCycleQuality}>
          GFX: {quality === 'high' ? 'HIGH (N8AO)' : quality === 'medium' ? 'MED' : 'LOW'}
        </button>
        <button className="btn btn-secondary" onClick={onToggleMouseSteering}>
          MOUSE STEER: {mouseSteering ? 'ON' : 'OFF'}
        </button>
        <button className="btn btn-secondary" onClick={onToggleTouch}>
          TOUCH: {showTouch ? 'ON' : 'OFF'}
        </button>
        <button className="btn btn-secondary" onClick={onToggleMute}>
          AUDIO: {muted ? 'MUTED' : 'ON'}
        </button>
        <button className="btn btn-secondary" onClick={onToggleFullscreen}>
          {isFullscreen ? 'EXIT FULLSCREEN' : 'FULLSCREEN'}
        </button>
      </div>

      <div className="action-row" style={{ marginTop: 12 }}>
        <button className="btn btn-primary" onClick={onBack}>
          BACK
        </button>
      </div>
    </div>
  );
};
