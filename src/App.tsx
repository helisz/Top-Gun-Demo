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
  const [showTouch, setShowTouch] = useState(() =>
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 768)
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const engine = new GameEngine(el, (payload) => setUi(payload));
    engineRef.current = engine;

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        engine.togglePause();
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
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

  const handleCycleQuality = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !ui) return;
    const idx = QUALITY_ORDER.indexOf(ui.quality);
    const next = QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length];
    engine.setQuality(next);
  }, [ui]);

  const phase = ui?.snapshot.phase ?? 'menu';

  return (
    <div className="app-shell">
      <div className="viewport" ref={containerRef} />

      {ui && (phase === 'playing' || phase === 'paused') && (
        <FlightHud
          ui={ui}
          onTogglePause={() => engineRef.current?.togglePause()}
          onToggleMute={handleToggleMute}
          muted={muted}
          onCycleQuality={handleCycleQuality}
          onToggleTouch={() => setShowTouch((v) => !v)}
          showTouch={showTouch}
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
              <span><strong>Keyboard:</strong> WASD/Arrows Steer · Shift Afterburner · C Airbrake · Space Gun · F Missile · T Target</span>
              <span><strong>Mouse:</strong> Aim Assist · LMB Gun · RMB Missile &nbsp;|&nbsp; <strong>Gamepad / Touch:</strong> Auto-detected</span>
            </div>
          </div>
        </div>
      )}

      {phase === 'paused' && (
        <div className="overlay">
          <div className="panel small-panel">
            <h2>MISSION PAUSED</h2>
            <div className="mode-row">
              <button className="launch-btn" onClick={() => engineRef.current?.togglePause()}>
                RESUME SORTIE
              </button>
              <button className="mode-btn" onClick={() => engineRef.current?.setControlMode(ui?.snapshot.controlMode === 'novice' ? 'expert' : 'novice')}>
                Toggle Controls ({ui?.snapshot.controlMode === 'novice' ? 'Current: Novice' : 'Current: Expert'})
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
