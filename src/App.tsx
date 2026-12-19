import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AIRCRAFT_SPECS } from './core/aircraft';
import type { TouchInputState } from './core/input/InputManager';
import { computeMissionRank, getMissionById, MISSIONS } from './core/missions';
import { loadSaveData, saveMissionResult, savePrefs, type SaveData } from './core/storage';
import type { ControlMode, Difficulty, FactionId, SpwType, TimeOfDay } from './core/types';
import { SPW_SPECS } from './core/types';
import { GameEngine, type EngineUiPayload } from './engine/GameEngine';
import type { QualityTier } from './engine/postfx/PostFxPipeline';
import { FlightHud } from './ui/hud/FlightHud';
import { OptionsPanel } from './ui/menus/OptionsPanel';
import { TouchControls } from './ui/touch/TouchControls';

const QUALITY_ORDER: QualityTier[] = ['low', 'medium', 'high'];
const TIME_ORDER: TimeOfDay[] = ['day', 'sunset'];
const DIFFICULTY_ORDER: Difficulty[] = ['easy', 'normal', 'hard'];

type MenuScreen = 'title' | 'mission' | 'hangar' | 'options';

export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const recordedVictoryRef = useRef<string | null>(null);

  const initialSave = useMemo(() => loadSaveData(), []);
  const [saveData, setSaveData] = useState<SaveData>(initialSave);

  const [ui, setUi] = useState<EngineUiPayload | null>(null);
  const [menuScreen, setMenuScreen] = useState<MenuScreen>('title');
  const [pauseOptionsOpen, setPauseOptionsOpen] = useState(false);

  const [selectedFaction, setSelectedFaction] = useState<FactionId>(initialSave.prefs.faction ?? 'cn');
  const [selectedMode, setSelectedMode] = useState<ControlMode>(initialSave.prefs.controlMode ?? 'novice');
  const [difficulty, setDifficulty] = useState<Difficulty>(initialSave.prefs.difficulty ?? 'normal');
  const [selectedMissionId, setSelectedMissionId] = useState<string>(initialSave.prefs.missionId ?? MISSIONS[0].id);
  const [selectedSpw, setSelectedSpw] = useState<SpwType>(initialSave.prefs.spw ?? 'qaam');
  const [muted, setMuted] = useState(initialSave.prefs.muted ?? false);
  const [sensitivity, setSensitivity] = useState(initialSave.prefs.sensitivity ?? 0.85);
  const [uiScale, setUiScale] = useState(initialSave.prefs.uiScale ?? 0.9);
  const [fov, setFov] = useState(initialSave.prefs.fov ?? 52);
  const [invertPitch, setInvertPitch] = useState(initialSave.prefs.invertPitch ?? false);
  const [mouseSteering, setMouseSteering] = useState(initialSave.prefs.mouseSteering ?? false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showTouch, setShowTouch] = useState(() => {
    if (initialSave.prefs.showTouch !== undefined) return initialSave.prefs.showTouch;
    return (
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 768)
    );
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const engine = new GameEngine(el, (payload) => setUi(payload));
    const prefs = initialSave.prefs;

    // Restore all persisted preferences into the engine on mount
    engine.setSensitivity(prefs.sensitivity ?? 0.85);
    engine.setInvertPitch(prefs.invertPitch ?? false);
    engine.setMouseSteering(prefs.mouseSteering ?? false);
    engine.setBaseFov(prefs.fov ?? 52);
    engine.setDifficulty(prefs.difficulty ?? 'normal');
    engine.setControlMode(prefs.controlMode ?? 'novice');
    engine.setMuted(prefs.muted ?? false);
    if (prefs.cameraMode) engine.setCameraMode(prefs.cameraMode);
    if (prefs.quality) engine.setQuality(prefs.quality);
    if (prefs.timeOfDay === 'day' || prefs.timeOfDay === 'sunset') {
      engine.setTimeOfDay(prefs.timeOfDay);
    }

    engineRef.current = engine;

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        setPauseOptionsOpen(false);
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
  }, [initialSave.prefs]);

  const phase = ui?.snapshot.phase ?? 'menu';

  // Persist victory rank once per sortie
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

  const handleSelectMission = useCallback((id: string) => {
    setSelectedMissionId(id);
    savePrefs({ missionId: id });
  }, []);

  const handleSelectFaction = useCallback((f: FactionId) => {
    setSelectedFaction(f);
    savePrefs({ faction: f });
  }, []);

  const handleSelectSpw = useCallback((spw: SpwType) => {
    setSelectedSpw(spw);
    savePrefs({ spw });
  }, []);

  const handleStart = useCallback(
    (missionOverride?: string) => {
      const mId = missionOverride ?? selectedMissionId;
      recordedVictoryRef.current = null;
      setPauseOptionsOpen(false);
      savePrefs({
        missionId: mId,
        faction: selectedFaction,
        controlMode: selectedMode,
        difficulty,
        spw: selectedSpw,
      });
      setSelectedMissionId(mId);
      engineRef.current?.setDifficulty(difficulty);
      engineRef.current?.startGame(selectedFaction, selectedMode, mId, selectedSpw);
    },
    [difficulty, selectedFaction, selectedMissionId, selectedMode, selectedSpw]
  );

  const handleReturnToTitle = useCallback(() => {
    setPauseOptionsOpen(false);
    setMenuScreen('title');
    engineRef.current?.returnToMenu();
  }, []);

  const handleReturnToMissionSelect = useCallback(() => {
    setPauseOptionsOpen(false);
    setMenuScreen('mission');
    engineRef.current?.returnToMenu();
  }, []);

  const handleTouchChange = useCallback((partial: Partial<TouchInputState>) => {
    engineRef.current?.setTouchInput(partial);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      savePrefs({ muted: next });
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

  const handleFovChange = useCallback((value: number) => {
    const clamped = Math.max(40, Math.min(90, Math.round(value)));
    setFov(clamped);
    savePrefs({ fov: clamped });
    engineRef.current?.setBaseFov(clamped);
  }, []);

  const handleCycleDifficulty = useCallback(() => {
    setDifficulty((prev) => {
      const next = DIFFICULTY_ORDER[(DIFFICULTY_ORDER.indexOf(prev) + 1) % DIFFICULTY_ORDER.length];
      savePrefs({ difficulty: next });
      engineRef.current?.setDifficulty(next);
      return next;
    });
  }, []);

  const handleToggleControlMode = useCallback(() => {
    setSelectedMode((prev) => {
      const next: ControlMode = prev === 'novice' ? 'expert' : 'novice';
      savePrefs({ controlMode: next });
      engineRef.current?.setControlMode(next);
      return next;
    });
  }, []);

  const handleToggleInvertPitch = useCallback(() => {
    setInvertPitch((prev) => {
      const next = !prev;
      savePrefs({ invertPitch: next });
      engineRef.current?.setInvertPitch(next);
      return next;
    });
  }, []);

  const handleToggleCameraMode = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !ui) return;
    const next = ui.cameraMode === 'cockpit' ? 'chase' : 'cockpit';
    savePrefs({ cameraMode: next });
    engine.setCameraMode(next);
  }, [ui]);

  const handleToggleMouseSteering = useCallback(() => {
    setMouseSteering((prev) => {
      const next = !prev;
      savePrefs({ mouseSteering: next });
      engineRef.current?.setMouseSteering(next);
      return next;
    });
  }, []);

  const handleToggleTouch = useCallback(() => {
    setShowTouch((prev) => {
      const next = !prev;
      savePrefs({ showTouch: next });
      return next;
    });
  }, []);

  const handleCycleQuality = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !ui) return;
    const next = QUALITY_ORDER[(QUALITY_ORDER.indexOf(ui.quality) + 1) % QUALITY_ORDER.length];
    savePrefs({ quality: next });
    engine.setQuality(next);
  }, [ui]);

  const handleCycleTime = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !ui) return;
    const next = TIME_ORDER[(TIME_ORDER.indexOf(ui.snapshot.timeOfDay) + 1) % TIME_ORDER.length];
    savePrefs({ timeOfDay: next });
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

  const selectedMission = useMemo(
    () => getMissionById(selectedMissionId),
    [selectedMissionId]
  );

  const nextMission = useMemo(() => {
    const idx = MISSIONS.findIndex((m) => m.id === (ui?.snapshot.missionId ?? selectedMissionId));
    if (idx < 0 || idx >= MISSIONS.length - 1) return null;
    return MISSIONS[idx + 1];
  }, [selectedMissionId, ui?.snapshot.missionId]);

  const overlayStyle = { ['--ui-scale' as string]: uiScale } as React.CSSProperties;

  return (
    <div className="app-shell">
      <div className="viewport" ref={containerRef} />

      {ui && phase === 'playing' && (
        <FlightHud
          ui={ui}
          uiScale={uiScale}
          onTogglePause={() => {
            setPauseOptionsOpen(false);
            engineRef.current?.togglePause();
          }}
          onOrbitActive={(active) => engineRef.current?.setOrbitActive(active)}
          onOrbitDelta={(dx, dy) => engineRef.current?.addOrbitDelta(dx, dy)}
        />
      )}

      {phase === 'playing' && showTouch && (
        <TouchControls onChange={handleTouchChange} />
      )}

      {/* ===== MENU FLOW: Title -> Mission -> Hangar / Options ===== */}
      {phase === 'menu' && (
        <div className={`overlay ${menuScreen === 'title' ? 'title-overlay' : ''}`} style={overlayStyle}>
          <div className="overlay-inner">
            {menuScreen === 'title' && (
              <div className="title-screen">
                <div className="eyebrow">SECTOR 04 // 2032 FICTIONAL PACIFIC CONFLICT</div>
                <h1 className="title">PACIFIC SKIES</h1>
                <p className="subtitle">TOP GUN DEMO</p>
                <div className="title-actions">
                  <button className="btn btn-primary" onClick={() => setMenuScreen('mission')}>
                    START
                  </button>
                  <button className="btn btn-secondary" onClick={() => setMenuScreen('options')}>
                    OPTIONS
                  </button>
                </div>
                <div className="menu-version">{__BUILD_VERSION__}</div>
              </div>
            )}

            {menuScreen === 'options' && ui && (
              <OptionsPanel
                sensitivity={sensitivity}
                uiScale={uiScale}
                fov={fov}
                difficulty={difficulty}
                controlMode={selectedMode}
                invertPitch={invertPitch}
                cameraMode={ui.cameraMode}
                timeOfDay={ui.snapshot.timeOfDay}
                quality={ui.quality}
                mouseSteering={mouseSteering}
                showTouch={showTouch}
                muted={muted}
                isFullscreen={isFullscreen}
                onSensitivityChange={handleSensitivityChange}
                onUiScaleChange={handleUiScaleChange}
                onFovChange={handleFovChange}
                onCycleDifficulty={handleCycleDifficulty}
                onToggleControlMode={handleToggleControlMode}
                onToggleInvertPitch={handleToggleInvertPitch}
                onToggleCameraMode={handleToggleCameraMode}
                onCycleTime={handleCycleTime}
                onCycleQuality={handleCycleQuality}
                onToggleMouseSteering={handleToggleMouseSteering}
                onToggleTouch={handleToggleTouch}
                onToggleMute={handleToggleMute}
                onToggleFullscreen={() => void handleToggleFullscreen()}
                onBack={() => setMenuScreen('title')}
              />
            )}

            {menuScreen === 'mission' && (
              <div className="panel menu-panel">
                <div className="eyebrow">SORTIE 01 // SELECT OPERATION</div>
                <h2 className="panel-heading">MISSION SELECT</h2>

                <div className="mission-grid">
                  {MISSIONS.map((m) => {
                    const best = saveData.bestRanks[m.id];
                    return (
                      <button
                        key={m.id}
                        className={`choice-card mission-card ${selectedMissionId === m.id ? 'active' : ''}`}
                        onClick={() => handleSelectMission(m.id)}
                      >
                        <div className="card-top">
                          <span>{m.code}</span>
                          {best && <span className={`rank-pill r-${best}`}>{best}</span>}
                        </div>
                        <div className="card-title">{m.title}</div>
                        <div className="card-meta">{m.type.toUpperCase()} · {m.timeOfDay.toUpperCase()}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="briefing-box">
                  <div className="section-label" style={{ marginTop: 0 }}>BRIEFING — {selectedMission.code}</div>
                  <p className="body-text">{selectedMission.briefing}</p>
                </div>

                <div className="action-row two-col" style={{ marginTop: 14 }}>
                  <button className="btn btn-secondary" onClick={() => setMenuScreen('title')}>
                    BACK
                  </button>
                  <button className="btn btn-primary" onClick={() => setMenuScreen('hangar')}>
                    NEXT: AIRCRAFT
                  </button>
                </div>
              </div>
            )}

            {menuScreen === 'hangar' && (
              <div className="panel menu-panel">
                <div className="eyebrow">{selectedMission.code} // {selectedMission.title}</div>
                <h2 className="panel-heading">AIRCRAFT &amp; LOADOUT</h2>

                <div className="section-label">FACTION / AIRCRAFT</div>
                <div className="choice-grid">
                  <button
                    className={`choice-card ${selectedFaction === 'cn' ? 'active cn' : ''}`}
                    onClick={() => handleSelectFaction('cn')}
                  >
                    <div className="card-title">{AIRCRAFT_SPECS.long20.name}</div>
                    <div className="card-meta">{AIRCRAFT_SPECS.long20.squadron}</div>
                    <div className="card-sub">Fast Interceptor · Canard Delta</div>
                  </button>
                  <button
                    className={`choice-card ${selectedFaction === 'us' ? 'active us' : ''}`}
                    onClick={() => handleSelectFaction('us')}
                  >
                    <div className="card-title">{AIRCRAFT_SPECS.raptorX.name}</div>
                    <div className="card-meta">{AIRCRAFT_SPECS.raptorX.squadron}</div>
                    <div className="card-sub">Agile Dogfighter · Rapid Cannon</div>
                  </button>
                </div>

                <div className="section-label">SPECIAL WEAPON (SPW)</div>
                <div className="choice-grid">
                  {(['qaam', 'agm'] as SpwType[]).map((spw) => (
                    <button
                      key={spw}
                      className={`choice-card ${selectedSpw === spw ? 'active spw-active' : ''}`}
                      onClick={() => handleSelectSpw(spw)}
                    >
                      <div className="card-title">{SPW_SPECS[spw].name} ×{SPW_SPECS[spw].maxAmmo}</div>
                      <div className="card-meta">{SPW_SPECS[spw].label}</div>
                      <div className="card-sub">{SPW_SPECS[spw].desc}</div>
                    </button>
                  ))}
                </div>

                <div className="section-label">FLIGHT CONTROL MODE</div>
                <div className="action-row two-col">
                  <button
                    className={`btn btn-secondary ${selectedMode === 'novice' ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedMode('novice');
                      savePrefs({ controlMode: 'novice' });
                    }}
                  >
                    NOVICE (AUTO-LEVEL)
                  </button>
                  <button
                    className={`btn btn-secondary ${selectedMode === 'expert' ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedMode('expert');
                      savePrefs({ controlMode: 'expert' });
                    }}
                  >
                    EXPERT (FULL 6DOF)
                  </button>
                </div>

                <div className="action-row two-col" style={{ marginTop: 14 }}>
                  <button className="btn btn-secondary" onClick={() => setMenuScreen('mission')}>
                    BACK
                  </button>
                  <button className="btn btn-primary" onClick={() => handleStart()}>
                    LAUNCH SORTIE
                  </button>
                </div>

                <p className="controls-hint">
                  WASD Steer · Shift AB · C+Turn High-G · Space Gun · F MSL · G SPW · X Flare · V View · T Target · P Pause
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===== PAUSE MENU ===== */}
      {phase === 'paused' && ui && (
        <div className="overlay" style={overlayStyle}>
          <div className="overlay-inner">
            {pauseOptionsOpen ? (
              <OptionsPanel
                sensitivity={sensitivity}
                uiScale={uiScale}
                fov={fov}
                difficulty={difficulty}
                controlMode={ui.snapshot.controlMode}
                invertPitch={invertPitch}
                cameraMode={ui.cameraMode}
                timeOfDay={ui.snapshot.timeOfDay}
                quality={ui.quality}
                mouseSteering={mouseSteering}
                showTouch={showTouch}
                muted={muted}
                isFullscreen={isFullscreen}
                onSensitivityChange={handleSensitivityChange}
                onUiScaleChange={handleUiScaleChange}
                onFovChange={handleFovChange}
                onCycleDifficulty={handleCycleDifficulty}
                onToggleControlMode={handleToggleControlMode}
                onToggleInvertPitch={handleToggleInvertPitch}
                onToggleCameraMode={handleToggleCameraMode}
                onCycleTime={handleCycleTime}
                onCycleQuality={handleCycleQuality}
                onToggleMouseSteering={handleToggleMouseSteering}
                onToggleTouch={handleToggleTouch}
                onToggleMute={handleToggleMute}
                onToggleFullscreen={() => void handleToggleFullscreen()}
                onBack={() => setPauseOptionsOpen(false)}
              />
            ) : (
              <div className="panel small-panel">
                <div className="eyebrow">{ui.snapshot.missionCode} // {ui.snapshot.missionTitle}</div>
                <h2 className="panel-heading">PAUSED</h2>
                <div className="action-row" style={{ marginTop: 14 }}>
                  <button className="btn btn-primary" onClick={() => engineRef.current?.togglePause()}>
                    RESUME SORTIE
                  </button>
                  <button className="btn btn-secondary" onClick={() => setPauseOptionsOpen(true)}>
                    OPTIONS
                  </button>
                  <button className="btn btn-secondary" onClick={() => handleStart()}>
                    RESTART MISSION
                  </button>
                  <button className="btn btn-secondary" onClick={handleReturnToTitle}>
                    MAIN MENU
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===== RESULT SCREEN ===== */}
      {ui && (phase === 'victory' || phase === 'defeat') && (
        <div className="overlay" style={overlayStyle}>
          <div className="overlay-inner">
            <div className="panel small-panel">
              <div className={`result-tag ${phase}`}>
                {phase === 'victory' ? 'MISSION ACCOMPLISHED' : 'SIGNAL LOST'}
              </div>
              <h2 className="panel-heading">
                {phase === 'victory' ? ui.snapshot.missionTitle : 'AIRCRAFT DESTROYED'}
              </h2>
              {currentRank && (
                <div className={`rank-badge r-${currentRank}`}>RANK {currentRank}</div>
              )}
              <div className="result-stats">
                <div><span>TARGETS</span><strong>{ui.snapshot.kills}/{ui.snapshot.totalTargets}</strong></div>
                <div><span>SCORE</span><strong>{ui.snapshot.score}</strong></div>
                <div><span>TIME</span><strong>{Math.round(ui.snapshot.timeElapsed)}s</strong></div>
              </div>
              <div className="action-row" style={{ marginTop: 14 }}>
                {phase === 'victory' && nextMission && (
                  <button className="btn btn-primary" onClick={() => handleStart(nextMission.id)}>
                    NEXT: {nextMission.code}
                  </button>
                )}
                <button
                  className={phase === 'victory' && nextMission ? 'btn btn-secondary' : 'btn btn-primary'}
                  onClick={() => handleStart()}
                >
                  FLY AGAIN
                </button>
                <button className="btn btn-secondary" onClick={handleReturnToMissionSelect}>
                  MISSION SELECT
                </button>
                <button className="btn btn-secondary" onClick={handleReturnToTitle}>
                  MAIN MENU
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
