import { useCallback, useEffect, useRef, useState } from 'react';
import { AIRCRAFT_SPECS } from './core/aircraft';
import type { TouchInputState } from './core/input/InputManager';
import type { ControlMode, FactionId } from './core/types';
import { GameEngine, type EngineUiPayload } from './engine/GameEngine';
import type { QualityTier } from './engine/postfx/PostFxPipeline';
import { FlightHud } from './ui/hud/FlightHud';
import { TouchControls } from './ui/touch/TouchControls';

const QUALITY_ORDER: QualityTier[] = ['low', 'medium', 'high'];

export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [ui, setUi] = useState<EngineUiPayload | null>(null);
  const [selectedFaction, setSelectedFaction] = useState<FactionId>('cn');
  const [selectedMode, setSelectedMode] = useState<ControlMode>('novice');
  const [muted, setMuted] = useState(false);
  const [sensitivity, setSensitivity] = useState(0.85);
  const [invertPitch, setInvertPitch] = useState(false);
  const [mouseSteering, setMouseSteering] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showTouch, setShowTouch] = useState(() =>
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 768)
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const engine = new GameEngine(el, (payload) => setUi(payload));
    engine.setSensitivity(0.85);
    engine.setInvertPitch(false);
    engine.setMouseSteering(false);
    engineRef.current = engine;

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        engine.togglePause();
      } else if (e.code === 'KeyV') {
        engine.toggleCameraMode();
      }
    };
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFullscreenChange);

    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => {
    engineRef.current?.startGame(selectedFaction, selectedMode);
  }, [selectedFaction, selectedMode]);

  const handleTouchChange = useCallback((partial: Partial<TouchInputState>) => {
    engineRef.current?.setTouchInput(partial);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleSensitivityChange = useCallback((value: number) => {
    const clamped = Math.max(0.3, Math.min(2.0, value));
    setSensitivity(clamped);
    engineRef.current?.setSensitivity(clamped);
  }, []);

  const handleToggleInvertPitch = useCallback(() => {
    setInvertPitch((prev) => {
      const next = !prev;
      engineRef.current?.setInvertPitch(next);
      return next;
    });
  }, []);

  const handleToggleMouseSteering = useCallback(() => {
    setMouseSteering((prev) => {
      const next = !prev;
      engineRef.current?.setMouseSteering(next);
      return next;
    });
  }, []);

  const handleCycleQuality = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !ui) return;
    const idx = QUALITY_ORDER.indexOf(ui.quality);
    const next = QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length];
    engine.setQuality(next);
  }, [ui]);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if browser blocks fullscreen (e.g., restricted iframe / iOS Safari)
    }
  }, []);

  const phase = ui?.snapshot.phase ?? 'menu';

  return (
    <div className="app-shell">
      <div className="viewport" ref={containerRef} />

      {ui && phase === 'playing' && (
        <FlightHud
          ui={ui}
          onTogglePause={() => engineRef.current?.togglePause()}
        />
      )}

      {phase === 'playing' && showTouch && (
        <TouchControls onChange={handleTouchChange} />
      )}

      {phase === 'menu' && (
        <div className="overlay">
          <div className="panel menu-panel">
            <div className="eyebrow">SECTOR 04 // 2032 FICTIONAL PACIFIC CONFLICT</div>
            <h1 className="title">PACIFIC SKIES</h1>
            <p className="subtitle">TOP GUN DEMO — MVP AIR COMBAT PROTOTYPE</p>

            <div className="section-label">SELECT FACTION / AIRCRAFT</div>
            <div className="choice-grid">
              <button
                className={`choice-card ${selectedFaction === 'cn' ? 'active cn' : ''}`}
                onClick={() => setSelectedFaction('cn')}
              >
                <div className="choice-title">{AIRCRAFT_SPECS.long20.name}</div>
                <div className="choice-sub">{AIRCRAFT_SPECS.long20.squadron}</div>
                <div className="choice-meta">High-Speed Interceptor · Canard Delta · Fast Reload</div>
              </button>
              <button
                className={`choice-card ${selectedFaction === 'us' ? 'active us' : ''}`}
                onClick={() => setSelectedFaction('us')}
              >
                <div className="choice-title">{AIRCRAFT_SPECS.raptorX.name}</div>
                <div className="choice-sub">{AIRCRAFT_SPECS.raptorX.squadron}</div>
                <div className="choice-meta">Agile Dogfighter · Diamond Wing · Rapid Cannon</div>
              </button>
            </div>

            <div className="section-label">FLIGHT CONTROL MODE</div>
            <div className="mode-row">
              <button
                className={`mode-btn ${selectedMode === 'novice' ? 'active' : ''}`}
                onClick={() => setSelectedMode('novice')}
              >
                Novice Controls (Auto-level · Recommended)
              </button>
              <button
                className={`mode-btn ${selectedMode === 'expert' ? 'active' : ''}`}
                onClick={() => setSelectedMode('expert')}
              >
                Expert Controls (Full 6DOF Roll &amp; Pitch)
              </button>
            </div>

            <button className="launch-btn" onClick={handleStart}>
              LAUNCH SORTIE
            </button>

            <div className="controls-hint">
              <span><strong>Keyboard:</strong> WASD/Arrows Steer · Shift AB · C Brake (+Turn = High-G) · Space Gun · F MSL · X Flare · V View · T Target · P Pause</span>
              <span><strong>Gamepad / Touch:</strong> Auto-detected &nbsp;|&nbsp; <strong>Settings:</strong> Invert Y, Sensitivity, Camera, Graphics &amp; Fullscreen in Pause Menu</span>
            </div>
          </div>
          <div className="menu-version">{__BUILD_VERSION__}</div>
        </div>
      )}

      {phase === 'paused' && ui && (
        <div className="overlay">
          <div className="panel pause-panel">
            <h2>MISSION PAUSED</h2>

            <div className="settings-group">
              <div className="slider-row">
                <label htmlFor="sens-slider">CONTROL SENSITIVITY</label>
                <span>{sensitivity.toFixed(2)}x</span>
              </div>
              <input
                id="sens-slider"
                className="hud-slider"
                type="range"
                min={0.3}
                max={2.0}
                step={0.05}
                value={sensitivity}
                onChange={(e) => handleSensitivityChange(Number(e.target.value))}
              />
            </div>

            <div className="settings-grid">
              <button
                className="mode-btn"
                onClick={() =>
                  engineRef.current?.setControlMode(
                    ui.snapshot.controlMode === 'novice' ? 'expert' : 'novice'
                  )
                }
              >
                Controls: {ui.snapshot.controlMode === 'novice' ? 'NOVICE' : 'EXPERT 6DOF'}
              </button>
              <button className="mode-btn" onClick={handleToggleInvertPitch}>
                Invert Y-Axis: {invertPitch ? 'ON' : 'OFF'}
              </button>
              <button className="mode-btn" onClick={() => engineRef.current?.toggleCameraMode()}>
                Camera: {ui.cameraMode === 'cockpit' ? 'HUD VIEW' : 'CHASE'}
              </button>
              <button className="mode-btn" onClick={handleCycleQuality}>
                Graphics: {ui.quality === 'high' ? 'HIGH (N8AO)' : ui.quality === 'medium' ? 'MED' : 'LOW'}
              </button>
              <button className="mode-btn" onClick={handleToggleMouseSteering}>
                Mouse Steer: {mouseSteering ? 'ON' : 'OFF'}
              </button>
              <button className="mode-btn" onClick={() => setShowTouch((v) => !v)}>
                Touch Controls: {showTouch ? 'ON' : 'OFF'}
              </button>
              <button className="mode-btn" onClick={handleToggleMute}>
                Audio: {muted ? 'MUTED' : 'ON'}
              </button>
              <button className="mode-btn" onClick={() => void handleToggleFullscreen()}>
                {isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              </button>
            </div>

            <div className="mode-row" style={{ marginTop: 14 }}>
              <button className="launch-btn" style={{ marginTop: 0 }} onClick={() => engineRef.current?.togglePause()}>
                RESUME SORTIE
              </button>
              <button className="mode-btn" onClick={handleStart}>
                RESTART MISSION
              </button>
              <button className="mode-btn" onClick={() => engineRef.current?.returnToMenu()}>
                RETURN TO HANGAR
              </button>
            </div>
          </div>
        </div>
      )}

      {ui && (phase === 'victory' || phase === 'defeat') && (
        <div className="overlay">
          <div className="panel small-panel">
            <div className={`result-tag ${phase}`}>
              {phase === 'victory' ? 'MISSION ACCOMPLISHED' : 'SIGNAL LOST'}
            </div>
            <h2>{phase === 'victory' ? 'AIR SUPERIORITY ACHIEVED' : 'AIRCRAFT DESTROYED'}</h2>
            <div className="result-stats">
              <div><span>SPLASHES</span><strong>{ui.snapshot.kills} / {ui.snapshot.totalEnemies}</strong></div>
              <div><span>SCORE</span><strong>{ui.snapshot.score}</strong></div>
              <div><span>TIME</span><strong>{Math.round(ui.snapshot.timeElapsed)}s</strong></div>
            </div>
            <div className="mode-row" style={{ marginTop: 18 }}>
              <button className="launch-btn" onClick={handleStart}>
                FLY AGAIN
              </button>
              <button className="mode-btn" onClick={() => engineRef.current?.returnToMenu()}>
                CHANGE FACTION / HANGAR
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
