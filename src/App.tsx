import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AIRCRAFT_SPECS } from './core/aircraft';
import type { TouchInputState } from './core/input/InputManager';
import { computeMissionRank, getMissionById, MISSIONS } from './core/missions';
import { loadSaveData, saveMissionResult, savePrefs, type SaveData } from './core/storage';
import type { ControlMode, FactionId, SpwType, TimeOfDay } from './core/types';
import { SPW_SPECS } from './core/types';
import { GameEngine, type EngineUiPayload } from './engine/GameEngine';
import type { QualityTier } from './engine/postfx/PostFxPipeline';
import { FlightHud } from './ui/hud/FlightHud';
import { TouchControls } from './ui/touch/TouchControls';

const QUALITY_ORDER: QualityTier[] = ['low', 'medium', 'high'];
const TIME_ORDER: TimeOfDay[] = ['day', 'sunset', 'night'];

export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const recordedVictoryRef = useRef<string | null>(null);

  const initialSave = useMemo(() => loadSaveData(), []);
  const [saveData, setSaveData] = useState<SaveData>(initialSave);

  const [ui, setUi] = useState<EngineUiPayload | null>(null);
  const [selectedFaction, setSelectedFaction] = useState<FactionId>(initialSave.prefs.faction ?? 'cn');
  const [selectedMode, setSelectedMode] = useState<ControlMode>(initialSave.prefs.controlMode ?? 'novice');
  const [selectedMissionId, setSelectedMissionId] = useState<string>(MISSIONS[0].id);
  const [selectedSpw, setSelectedSpw] = useState<SpwType>(initialSave.prefs.spw ?? 'qaam');
  const [muted, setMuted] = useState(false);
  const [sensitivity, setSensitivity] = useState(initialSave.prefs.sensitivity ?? 0.85);
  const [uiScale, setUiScale] = useState(initialSave.prefs.uiScale ?? 0.9);
  const [invertPitch, setInvertPitch] = useState(initialSave.prefs.invertPitch ?? false);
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
    engine.setSensitivity(initialSave.prefs.sensitivity ?? 0.85);
    engine.setInvertPitch(initialSave.prefs.invertPitch ?? false);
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
  }, [initialSave.prefs.invertPitch, initialSave.prefs.sensitivity]);

  // Persist victory rank once per sortie
  const phase = ui?.snapshot.phase ?? 'menu';
  useEffect(() => {
    if (!ui || phase !== 'victory') return;
    const key = `${ui.snapshot.missionId}-${ui.snapshot.score}-${Math.round(ui.snapshot.timeElapsed)}`;
    if (recordedVictoryRef.current === key) return;
    recordedVictoryRef.current = key;
    const m = getMissionById(ui.snapshot.missionId);
    const rank = computeMissionRank(
      m,
      ui.snapshot.score,
      ui.snapshot.timeElapsed,
      ui.snapshot.player.hp / ui.snapshot.player.maxHp
    );
    const updated = saveMissionResult(m.id, rank, ui.snapshot.score);
    setSaveData(updated);
  }, [phase, ui]);

  const handleStart = useCallback(
    (missionOverride?: string) => {
      const mId = missionOverride ?? selectedMissionId;
      recordedVictoryRef.current = null;
      savePrefs({ faction: selectedFaction, controlMode: selectedMode, spw: selectedSpw });
      setSelectedMissionId(mId);
      engineRef.current?.startGame(selectedFaction, selectedMode, mId, selectedSpw);
    },
    [selectedFaction, selectedMissionId, selectedMode, selectedSpw]
  );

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
    savePrefs({ sensitivity: clamped });
    engineRef.current?.setSensitivity(clamped);
  }, []);

  const handleUiScaleChange = useCallback((value: number) => {
    const clamped = Math.max(0.7, Math.min(1.3, value));
    setUiScale(clamped);
    savePrefs({ uiScale: clamped });
  }, []);

  const handleToggleInvertPitch = useCallback(() => {
    setInvertPitch((prev) => {
      const next = !prev;
      savePrefs({ invertPitch: next });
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
    engine.setQuality(QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length]);
  }, [ui]);

  const handleCycleTime = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !ui) return;
    const idx = TIME_ORDER.indexOf(ui.snapshot.timeOfDay);
    const next = TIME_ORDER[(idx + 1) % TIME_ORDER.length];
    engine.setTimeOfDay(next);
  }, [ui]);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if browser blocks fullscreen
    }
  }, []);

  const currentRank =
    ui && phase === 'victory'
      ? computeMissionRank(
          getMissionById(ui.snapshot.missionId),
          ui.snapshot.score,
          ui.snapshot.timeElapsed,
          ui.snapshot.player.hp / ui.snapshot.player.maxHp
        )
      : null;

  const nextMission = useMemo(() => {
    const idx = MISSIONS.findIndex((m) => m.id === (ui?.snapshot.missionId ?? selectedMissionId));
    if (idx < 0 || idx >= MISSIONS.length - 1) return null;
    return MISSIONS[idx + 1];
  }, [selectedMissionId, ui?.snapshot.missionId]);

  return (
    <div className="app-shell">
      <div className="viewport" ref={containerRef} />

      {ui && phase === 'playing' && (
        <FlightHud
          ui={ui}
          uiScale={uiScale}
          onTogglePause={() => engineRef.current?.togglePause()}
        />
      )}

      {phase === 'playing' && showTouch && (
        <TouchControls onChange={handleTouchChange} />
      )}

      {phase === 'menu' && (
        <div className="overlay" style={{ ['--ui-scale' as string]: uiScale } as React.CSSProperties}>
          <div className="overlay-inner">
            <div className="panel menu-panel">
              <div className="eyebrow">SECTOR 04 // 2032 FICTIONAL PACIFIC CONFLICT</div>
              <h1 className="title">PACIFIC SKIES</h1>
              <p className="subtitle">TOP GUN DEMO — AIR COMBAT</p>

              <div className="section-label">SELECT OPERATION</div>
              <div className="mission-grid">
                {MISSIONS.map((m) => {
                  const best = saveData.bestRanks[m.id];
                  return (
                    <button
                      key={m.id}
                      className={`mission-card ${selectedMissionId === m.id ? 'active' : ''}`}
                      onClick={() => setSelectedMissionId(m.id)}
                    >
                      <div className="mission-top">
                        <span>{m.code}</span>
                        {best && <span className={`rank-pill r-${best}`}>{best}</span>}
                      </div>
                      <div className="mission-title">{m.title}</div>
                      <div className="mission-meta">{m.type.toUpperCase()} · {m.timeOfDay.toUpperCase()}</div>
                    </button>
                  );
                })}
              </div>

              <div className="section-label">FACTION / AIRCRAFT &amp; SPW LOADOUT</div>
              <div className="choice-grid">
                <button
                  className={`choice-card ${selectedFaction === 'cn' ? 'active cn' : ''}`}
                  onClick={() => setSelectedFaction('cn')}
                >
                  <div className="choice-title">{AIRCRAFT_SPECS.long20.name}</div>
                  <div className="choice-sub">{AIRCRAFT_SPECS.long20.squadron}</div>
                  <div className="choice-meta">Fast Interceptor · Canard Delta</div>
                </button>
                <button
                  className={`choice-card ${selectedFaction === 'us' ? 'active us' : ''}`}
                  onClick={() => setSelectedFaction('us')}
                >
                  <div className="choice-title">{AIRCRAFT_SPECS.raptorX.name}</div>
                  <div className="choice-sub">{AIRCRAFT_SPECS.raptorX.squadron}</div>
                  <div className="choice-meta">Agile Dogfighter · Rapid Cannon</div>
                </button>
              </div>

              <div className="choice-grid" style={{ marginTop: 7 }}>
                {(['qaam', 'agm'] as SpwType[]).map((spw) => (
                  <button
                    key={spw}
                    className={`spw-card ${selectedSpw === spw ? 'active' : ''}`}
                    onClick={() => setSelectedSpw(spw)}
                  >
                    <strong>{SPW_SPECS[spw].name}</strong> ×{SPW_SPECS[spw].maxAmmo}
                    <span>{SPW_SPECS[spw].desc}</span>
                  </button>
                ))}
              </div>

              <div className="section-label">FLIGHT CONTROL MODE</div>
              <div className="mode-row two-col">
                <button
                  className={`mode-btn ${selectedMode === 'novice' ? 'active' : ''}`}
                  onClick={() => setSelectedMode('novice')}
                >
                  Novice (Auto-level)
                </button>
                <button
                  className={`mode-btn ${selectedMode === 'expert' ? 'active' : ''}`}
                  onClick={() => setSelectedMode('expert')}
                >
                  Expert (Full 6DOF)
                </button>
              </div>

              <button className="launch-btn" onClick={() => handleStart()}>
                LAUNCH SORTIE
              </button>

              <div className="controls-hint">
                <span><strong>Keys:</strong> WASD Steer · Shift AB · C Brake (+Turn High-G) · Space Gun · F MSL · G SPW · X Flare · V View · T Target · P Pause</span>
                <span><strong>Settings:</strong> UI Scale, Invert Y, Sensitivity, Lighting, Graphics &amp; Fullscreen inside Pause Menu</span>
              </div>
            </div>
            <div className="menu-version">{__BUILD_VERSION__}</div>
          </div>
        </div>
      )}

      {phase === 'paused' && ui && (
        <div className="overlay" style={{ ['--ui-scale' as string]: uiScale } as React.CSSProperties}>
          <div className="overlay-inner">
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

                <div className="slider-row" style={{ marginTop: 10 }}>
                  <label htmlFor="uiscale-slider">UI SCALE</label>
                  <span>{Math.round(uiScale * 100)}%</span>
                </div>
                <input
                  id="uiscale-slider"
                  className="hud-slider"
                  type="range"
                  min={0.7}
                  max={1.3}
                  step={0.05}
                  value={uiScale}
                  onChange={(e) => handleUiScaleChange(Number(e.target.value))}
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
              <button className="mode-btn" onClick={handleCycleTime}>
                Lighting: {ui.snapshot.timeOfDay.toUpperCase()}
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
              <button className="mode-btn full-span" onClick={() => void handleToggleFullscreen()}>
                {isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              </button>
            </div>

            <div className="mode-row" style={{ marginTop: 12 }}>
              <button className="launch-btn" style={{ marginTop: 0 }} onClick={() => engineRef.current?.togglePause()}>
                RESUME SORTIE
              </button>
              <button className="mode-btn" onClick={() => handleStart()}>
                RESTART MISSION
              </button>
              <button className="mode-btn" onClick={() => engineRef.current?.returnToMenu()}>
                RETURN TO HANGAR
              </button>
            </div>
          </div>
          </div>
        </div>
      )}

      {ui && (phase === 'victory' || phase === 'defeat') && (
        <div className="overlay" style={{ ['--ui-scale' as string]: uiScale } as React.CSSProperties}>
          <div className="overlay-inner">
            <div className="panel small-panel">
              <div className={`result-tag ${phase}`}>
                {phase === 'victory' ? 'MISSION ACCOMPLISHED' : 'SIGNAL LOST'}
              </div>
              <h2>{phase === 'victory' ? ui.snapshot.missionTitle : 'AIRCRAFT DESTROYED'}</h2>
              {currentRank && (
                <div className={`rank-badge r-${currentRank}`}>RANK {currentRank}</div>
              )}
              <div className="result-stats">
                <div><span>TARGETS</span><strong>{ui.snapshot.kills}/{ui.snapshot.totalTargets}</strong></div>
                <div><span>SCORE</span><strong>{ui.snapshot.score}</strong></div>
                <div><span>TIME</span><strong>{Math.round(ui.snapshot.timeElapsed)}s</strong></div>
              </div>
              <div className="mode-row" style={{ marginTop: 14 }}>
                {phase === 'victory' && nextMission && (
                  <button className="launch-btn" style={{ marginTop: 0 }} onClick={() => handleStart(nextMission.id)}>
                    NEXT: {nextMission.code} {nextMission.title}
                  </button>
                )}
                <button className={phase === 'victory' && nextMission ? 'mode-btn' : 'launch-btn'} style={{ marginTop: 0 }} onClick={() => handleStart()}>
                  FLY AGAIN
                </button>
                <button className="mode-btn" onClick={() => engineRef.current?.returnToMenu()}>
                  RETURN TO HANGAR
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
