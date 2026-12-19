import React from 'react';
import { forwardFromQuat, rightFromQuat } from '../../core/math';
import { SPW_SPECS } from '../../core/types';
import type { EngineUiPayload } from '../../engine/GameEngine';
import { CockpitHudSvg } from './CockpitHudSvg';

interface FlightHudProps {
  ui: EngineUiPayload;
  uiScale: number;
  onTogglePause: () => void;
  onOrbitActive: (active: boolean) => void;
  onOrbitDelta: (dx: number, dy: number) => void;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const FlightHud: React.FC<FlightHudProps> = ({
  ui,
  uiScale,
  onTogglePause,
  onOrbitActive,
  onOrbitDelta,
}) => {
  const { snapshot, markers, leadPip, fps, cameraMode } = ui;
  const { player } = snapshot;
  const lookPointerRef = React.useRef<{ id: number; x: number; y: number } | null>(null);
  const [looking, setLooking] = React.useState(false);

  const handleLookDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPointerRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    setLooking(true);
    onOrbitActive(true);
  };

  const handleLookMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = lookPointerRef.current;
    if (!state || state.id !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const dx = e.clientX - state.x;
    const dy = e.clientY - state.y;
    state.x = e.clientX;
    state.y = e.clientY;
    onOrbitDelta(dx, dy);
  };

  const endLook = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = lookPointerRef.current;
    if (!state || state.id !== e.pointerId) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture was already released
    }
    lookPointerRef.current = null;
    setLooking(false);
    onOrbitActive(false);
  };

  const fwd = forwardFromQuat(player.orientation);
  const right = rightFromQuat(player.orientation);
  const lowHull = player.hp / player.maxHp < 0.32;
  const isCockpit = cameraMode === 'cockpit';

  return (
    <div
      className="hud-root"
      style={{ ['--ui-scale' as string]: uiScale } as React.CSSProperties}
    >
      {/* Subtle G-force / Afterburner / Low-Hull Screen Edge FX */}
      <div
        className={`hud-vignette ${player.afterburner ? 'ab' : ''} ${lowHull ? 'danger' : ''}`}
      />
      {ui.damageFlash > 0.01 && (
        <div
          className="hud-damage-flash"
          style={{ opacity: Math.min(1, ui.damageFlash) }}
        />
      )}
      {ui.hitMarkerTimer > 0 && ui.hitMarkerType && (
        <div
          className={`hud-hitmarker ${ui.hitMarkerType}`}
          style={{ opacity: Math.min(1, ui.hitMarkerTimer * (ui.hitMarkerType === 'kill' ? 4 : 6)) }}
        >
          <span className="hm-arm a1" />
          <span className="hm-arm a2" />
          <span className="hm-arm a3" />
          <span className="hm-arm a4" />
        </div>
      )}
      <div className="portrait-tip">ROTATE TO LANDSCAPE FOR BEST VIEW</div>
      {/* Projected Target Boxes & Offscreen Arrows */}
      <div className="hud-markers">
        {markers.map((m) => {
          if (m.onScreen) {
            const boxClass = m.isLocked
              ? 'target-box locked'
              : m.isPrimary
                ? 'target-box primary'
                : m.isSurface
                  ? 'target-box surface'
                  : 'target-box';
            return (
              <div
                key={m.id}
                className={boxClass}
                style={{ left: `${m.x}px`, top: `${m.y}px` }}
              >
                <div className="target-rect" />
                <div className="target-label">
                  <span>{m.isAce ? '★ ' : m.isSurface ? '■ ' : ''}{m.callsign}</span>
                  <span>{m.distance}m</span>
                </div>
                {m.lockProgress > 0 && !m.isLocked && (
                  <div className="target-lock-bar">
                    <div style={{ width: `${Math.round(m.lockProgress * 100)}%` }} />
                  </div>
                )}
              </div>
            );
          }

          const radius = Math.min(window.innerWidth, window.innerHeight) * 0.38;
          const ax = window.innerWidth * 0.5 + Math.cos(m.angleRad) * radius;
          const ay = window.innerHeight * 0.5 + Math.sin(m.angleRad) * radius;
          return (
            <div
              key={m.id}
              className={`target-arrow ${m.isPrimary ? 'primary' : ''}`}
              style={{
                left: `${ax}px`,
                top: `${ay}px`,
                transform: `translate(-50%, -50%) rotate(${m.angleRad}rad)`,
              }}
            />
          );
        })}

        {leadPip?.visible && (
          <div
            className="lead-pip"
            style={{ left: `${leadPip.x}px`, top: `${leadPip.y}px` }}
          />
        )}
      </div>

      {/* First-Person Dynamic SVG Pitch Ladder & Heading Tape */}
      {isCockpit && (
        <div className="cockpit-hud-layer">
          <CockpitHudSvg
            pitchDeg={player.pitchDeg}
            rollDeg={player.rollDeg}
            headingDeg={player.headingDeg}
            locked={Boolean(snapshot.lockedTargetId)}
            lockProgress={snapshot.lockProgress}
          />
        </div>
      )}

      {/* Left / Right Transparent Speed & Altitude Tapes (No center crosshair in chase view) */}
      <div className={`hud-center ${isCockpit ? 'cockpit' : 'chase'}`}>
        <div className="hud-tape left">
          <div className="tape-label">SPD KTS</div>
          <div className="tape-value">{player.speedKts}</div>
          <div className="tape-sub">{player.afterburner ? 'AB ON' : 'MIL'}</div>
        </div>

        <div className="hud-center-gap">
          {!isCockpit && snapshot.lockProgress > 0 && (
            <div className="chase-lock-text">
              {snapshot.lockedTargetId ? 'LOCK // SHOOT' : `LOCK ${Math.round(snapshot.lockProgress * 100)}%`}
            </div>
          )}
        </div>

        <div className="hud-tape right">
          <div className="tape-label">ALT M</div>
          <div className="tape-value">{player.altitudeM}</div>
          <div className="tape-sub">{player.highG ? 'HIGH-G' : `${player.gForce.toFixed(1)}G`}</div>
        </div>
      </div>

      {/* Heading Bar */}
      <div className="hud-heading">
        <span>{snapshot.missionCode}</span>
        <span className="sep">|</span>
        <span>HDG {String(player.headingDeg).padStart(3, '0')}°</span>
        <span className="sep">|</span>
        <span>TGT {snapshot.kills}/{snapshot.totalTargets}</span>
      </div>

      {/* Top Left Mission Telemetry */}
      <div className="hud-top-left">
        <div className="stat-row">
          <span>SCORE</span>
          <strong>{snapshot.score}</strong>
        </div>
        <div className="stat-row">
          <span>TIME</span>
          <strong>{formatTime(snapshot.timeElapsed)}</strong>
        </div>
        <div className="stat-row dim">
          <span>{snapshot.controlMode === 'novice' ? 'NOVICE' : 'EXPERT'}</span>
          <span>{ui.cameraMode === 'cockpit' ? 'HUD' : 'CHASE'}</span>
          <span>{fps} FPS</span>
        </div>
      </div>

      {/* Top Right: Orbit LOOK + Pause */}
      <div className="hud-top-right">
        <button
          type="button"
          className={`hud-chip look ${looking ? 'active' : ''}`}
          aria-label="Hold and drag to look around aircraft"
          onPointerDown={handleLookDown}
          onPointerMove={handleLookMove}
          onPointerUp={endLook}
          onPointerCancel={endLook}
          onLostPointerCapture={endLook}
        >
          LOOK
        </button>
        <button type="button" className="hud-chip" onClick={onTogglePause}>
          PAUSE
        </button>
      </div>

      {/* Center Alerts */}
      <div className="hud-alerts">
        {snapshot.incomingMissileWarning && (
          <div className="alert-badge danger">
            MISSILE ALERT · {snapshot.incomingMissileDistance}m
          </div>
        )}
        {snapshot.lowAltitudeWarning && (
          <div className="alert-badge warn">PULL UP // LOW ALTITUDE</div>
        )}
        {snapshot.outOfBoundsWarning && (
          <div className="alert-badge warn">RETURN TO COMBAT AREA</div>
        )}
        {snapshot.stallWarning && (
          <div className="alert-badge warn">STALL WARNING</div>
        )}
      </div>

      {/* Bottom Left Tactical Radar */}
      <div className="hud-radar">
        <div className="radar-ring r1" />
        <div className="radar-ring r2" />
        <div className="radar-line-h" />
        <div className="radar-line-v" />
        <div className="radar-self" />
        {snapshot.targets.map((t) => {
          const dx = t.position.x - player.position.x;
          const dz = t.position.z - player.position.z;
          const relRight = dx * right.x + dz * right.z;
          const relFwd = dx * fwd.x + dz * fwd.z;
          const range = 2600;
          const px = Math.max(-40, Math.min(40, (relRight / range) * 40));
          const py = Math.max(-40, Math.min(40, (-relFwd / range) * 40));
          return (
            <div
              key={t.id}
              className={`radar-blip ${t.isPrimary ? 'primary' : ''} ${t.isAce ? 'ace' : ''} ${t.isSurface ? 'surface' : ''}`}
              style={{
                left: `calc(50% + ${px}px)`,
                top: `calc(50% + ${py}px)`,
              }}
            />
          );
        })}
      </div>

      {/* Bottom Center Radio Message */}
      {snapshot.radioMessage && (
        <div className="hud-radio">
          <div className="radio-speaker">{snapshot.radioMessage.speaker}</div>
          <div className="radio-text">{snapshot.radioMessage.text}</div>
        </div>
      )}

      {/* Bottom Right Weapons & Hull (Single Horizontal Green-Bordered Row) */}
      <div className="hud-bottom-right">
        <div className="hud-stat-cell">
          <div className="weapon-row">
            <span className="label">MSL</span>
            <span className={`value ${player.missileReady ? 'ready' : ''}`}>
              {player.missiles}/{player.maxMissiles}
            </span>
          </div>
          <div className="bar">
            <div className="bar-fill msl" style={{ width: `${Math.round(player.missileReloadPct * 100)}%` }} />
          </div>
        </div>
        <div className="hud-stat-divider" />
        <div className="hud-stat-cell">
          <div className="weapon-row">
            <span className="label">{SPW_SPECS[player.spwType].name}</span>
            <span className={`value ${player.spwReady ? 'ready' : ''}`}>
              {player.spwAmmo}/{player.maxSpwAmmo}
            </span>
          </div>
          <div className="bar">
            <div className="bar-fill spw" style={{ width: `${Math.round(player.spwCooldownPct * 100)}%` }} />
          </div>
        </div>
        <div className="hud-stat-divider" />
        <div className="hud-stat-cell">
          <div className="weapon-row">
            <span className="label">FLR</span>
            <span className={`value ${player.flareReady ? 'ready' : ''}`}>
              {player.flares}/{player.maxFlares}
            </span>
          </div>
          <div className="bar">
            <div className="bar-fill flr" style={{ width: `${Math.round(player.flareCooldownPct * 100)}%` }} />
          </div>
        </div>
        <div className="hud-stat-divider" />
        <div className="hud-stat-cell">
          <div className="weapon-row">
            <span className="label">HP</span>
            <span className={`value ${player.hp < 35 ? 'danger-txt' : ''}`}>{player.hp}%</span>
          </div>
          <div className="bar">
            <div
              className={`bar-fill ${player.hp < 35 ? 'danger' : 'hull'}`}
              style={{ width: `${Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100))}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
