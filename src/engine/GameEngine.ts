import * as THREE from 'three';
import { AIRCRAFT_SPECS } from '../core/aircraft';
import { InputManager, type TouchInputState } from '../core/input/InputManager';
import { FixedTimestepLoop } from '../core/loop';
import { GameSimulation } from '../core/simulation';
import type { CameraMode, ControlMode, Difficulty, FactionId, HudSnapshot, SpwType, TimeOfDay } from '../core/types';
import { AudioEngine } from './audio/AudioEngine';
import { loadJetModelWithFallback } from './models/gltfLoader';
import { createProceduralJet, type JetVisual } from './models/proceduralJet';
import { createProceduralShip } from './models/proceduralShip';
import { PostFxPipeline, type QualityTier } from './postfx/PostFxPipeline';
import { createPacificEnvironment, type EnvironmentObjects } from './scene/environment';
import { VfxPool } from './vfx/VfxPool';
import { WingtipTrails } from './vfx/WingtipTrails';

export interface ProjectedTargetMarker {
  id: string;
  callsign: string;
  isAce: boolean;
  isSurface: boolean;
  isPrimary: boolean;
  isLocked: boolean;
  lockProgress: number;
  distance: number;
  hpPct: number;
  x: number;
  y: number;
  inFront: boolean;
  onScreen: boolean;
  angleRad: number;
}

export interface EngineUiPayload {
  snapshot: HudSnapshot;
  markers: ProjectedTargetMarker[];
  leadPip: { x: number; y: number; visible: boolean } | null;
  fps: number;
  quality: QualityTier;
  cameraMode: CameraMode;
  hitMarkerTimer: number;
  hitMarkerType: 'gun' | 'missile' | 'kill' | null;
  damageFlash: number;
}

export class GameEngine {
  readonly sim: GameSimulation;
  readonly input = new InputManager();
  readonly audio = new AudioEngine();

  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private env: EnvironmentObjects;
  private postFx: PostFxPipeline;
  private vfx: VfxPool;
  private trails: WingtipTrails;
  private loop = new FixedTimestepLoop(60, 0.05);

  private jetVisuals = new Map<string, JetVisual>();
  private prevPos = new Map<string, THREE.Vector3>();
  private prevQuat = new Map<string, THREE.Quaternion>();
  private shipVisuals = new Map<string, THREE.Group>();
  private bulletMeshes = new Map<number, THREE.Mesh>();
  private missileMeshes = new Map<number, THREE.Object3D>();

  private bulletGeoPlayer = new THREE.BoxGeometry(0.42, 0.42, 8.5);
  private bulletGeoEnemy = new THREE.BoxGeometry(0.55, 0.55, 12.0);
  private bulletMatPlayer = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  private bulletMatEnemy = new THREE.MeshBasicMaterial({
    color: 0xff5533,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  private missileGeo = new THREE.CylinderGeometry(0.24, 0.3, 4.4, 8);
  private missileMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.4, roughness: 0.3 });
  private spwMissileMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0x92400e,
    emissiveIntensity: 0.35,
    metalness: 0.5,
    roughness: 0.25,
  });
  private missilePlumeOuterGeo = new THREE.ConeGeometry(0.36, 4.2, 8);
  private missilePlumeOuterMat = new THREE.MeshBasicMaterial({
    color: 0xff7b29,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private missilePlumeInnerGeo = new THREE.ConeGeometry(0.17, 2.5, 8);
  private missilePlumeInnerMat = new THREE.MeshBasicMaterial({
    color: 0xfffbe6,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  private camPos = new THREE.Vector3(0, 540, 1020);
  private camLook = new THREE.Vector3(0, 520, 940);
  private camDist = 23.0;
  private camHeight = 3.8;
  private baseFov = 52;
  private playerRenderPos = new THREE.Vector3();
  private playerRenderQuat = new THREE.Quaternion();
  private cameraMode: CameraMode = 'chase';
  private orbitActive = false;
  private orbitYaw = 0;
  private orbitPitch = 0;
  private shakeIntensity = 0;
  private hitMarkerTimer = 0;
  private hitMarkerType: 'gun' | 'missile' | 'kill' | null = null;
  private damageFlash = 0;
  private lastPhase = 'menu';

  private rafId = 0;
  private lastTime = 0;
  private hudEmitAccum = 0;
  private trailTimer = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private lowFpsStreak = 0;
  private disposed = false;

  private onUpdate: (payload: EngineUiPayload) => void;
  private boundResize: () => void;

  constructor(container: HTMLElement, onUpdate: (payload: EngineUiPayload) => void) {
    this.container = container;
    this.onUpdate = onUpdate;
    this.missileGeo.rotateX(Math.PI / 2);
    this.missilePlumeOuterGeo.rotateX(Math.PI / 2);
    this.missilePlumeOuterGeo.translate(0, 0, 4.1);
    this.missilePlumeInnerGeo.rotateX(Math.PI / 2);
    this.missilePlumeInnerGeo.translate(0, 0, 3.25);

    this.sim = new GameSimulation('cn');

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.baseFov, width / height, 1.5, 16000);

    this.env = createPacificEnvironment(this.scene, this.sim.timeOfDay, this.renderer);
    this.vfx = new VfxPool(this.scene);
    this.trails = new WingtipTrails(this.scene);

    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const defaultQuality: QualityTier = isMobile ? 'low' : 'medium';
    this.postFx = new PostFxPipeline(this.renderer, this.scene, this.camera, defaultQuality);

    this.input.attach(this.renderer.domElement);
    this.rebuildWorldVisuals();

    this.boundResize = () => this.handleResize();
    window.addEventListener('resize', this.boundResize);

    this.lastTime = performance.now();
    this.tick(this.lastTime);
  }

  startGame(
    faction: FactionId,
    controlMode: ControlMode,
    missionId: string = this.sim.mission.id,
    spwType: SpwType = this.sim.spwType
  ): void {
    this.audio.unlock();
    this.input.reset();
    this.sim.controlMode = controlMode;
    this.sim.setupMission(faction, 'playing', missionId, spwType);
    this.env.applyTimeOfDay(this.sim.timeOfDay);
    this.clearProjectiles();
    this.rebuildWorldVisuals();
    this.shakeIntensity = 0;
    this.orbitActive = false;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.hitMarkerTimer = 0;
    this.hitMarkerType = null;
    this.damageFlash = 0;
    this.lastPhase = 'playing';

    const player = this.sim.getPlayer();
    this.camPos.set(player.position.x, player.position.y + 12, player.position.z + 36);
    this.camLook.set(player.position.x, player.position.y + 2, player.position.z - 40);
    this.camera.up.set(0, 1, 0);
    this.emitUi();
  }

  returnToMenu(): void {
    this.input.reset();
    this.orbitActive = false;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.sim.setupMission(this.sim.faction, 'menu', this.sim.mission.id, this.sim.spwType);
    this.env.applyTimeOfDay(this.sim.timeOfDay);
    this.clearProjectiles();
    this.rebuildWorldVisuals();
    this.lastPhase = 'menu';
    this.emitUi();
  }

  togglePause(): void {
    if (this.sim.phase === 'playing') {
      this.sim.phase = 'paused';
      this.orbitActive = false;
      this.orbitYaw = 0;
      this.orbitPitch = 0;
      this.input.reset();
    } else if (this.sim.phase === 'paused') {
      this.sim.phase = 'playing';
      this.input.reset();
    }
    this.emitUi();
  }

  setOrbitActive(active: boolean): void {
    this.orbitActive = active;
  }

  addOrbitDelta(dxPx: number, dyPx: number): void {
    const sens = 0.0085;
    this.orbitYaw -= dxPx * sens;
    this.orbitPitch = Math.max(-1.25, Math.min(1.35, this.orbitPitch + dyPx * sens));
  }

  setControlMode(mode: ControlMode): void {
    this.sim.controlMode = mode;
    this.emitUi();
  }

  setTimeOfDay(mode: TimeOfDay): void {
    this.sim.timeOfDay = mode;
    this.env.applyTimeOfDay(mode);
    this.emitUi();
  }

  setQuality(tier: QualityTier): void {
    this.postFx.setQuality(tier);
    this.emitUi();
  }

  setSensitivity(value: number): void {
    this.input.setSensitivity(value);
  }

  setInvertPitch(enabled: boolean): void {
    this.input.setInvertPitch(enabled);
  }

  setMouseSteering(enabled: boolean): void {
    this.input.setMouseSteering(enabled);
  }

  setBaseFov(fov: number): void {
    this.baseFov = Math.max(40, Math.min(90, fov));
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  setDifficulty(difficulty: Difficulty): void {
    this.sim.difficulty = difficulty;
    this.emitUi();
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.emitUi();
  }

  toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'chase' ? 'cockpit' : 'chase';
    this.emitUi();
  }

  setTouchInput(partial: Partial<TouchInputState>): void {
    this.input.setTouchState(partial);
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  private rebuildWorldVisuals(): void {
    for (const v of this.jetVisuals.values()) this.scene.remove(v.root);
    this.jetVisuals.clear();
    this.prevPos.clear();
    this.prevQuat.clear();
    this.trails.clear();
    for (const s of this.shipVisuals.values()) this.scene.remove(s);
    this.shipVisuals.clear();

    for (const a of this.sim.aircrafts) {
      this.prevPos.set(a.id, new THREE.Vector3(a.position.x, a.position.y, a.position.z));
      this.prevQuat.set(a.id, new THREE.Quaternion(a.orientation.x, a.orientation.y, a.orientation.z, a.orientation.w));

      const spec = AIRCRAFT_SPECS[a.specId];
      const visual = createProceduralJet(spec, a.isAce);
      visual.root.position.set(a.position.x, a.position.y, a.position.z);
      visual.root.quaternion.set(a.orientation.x, a.orientation.y, a.orientation.z, a.orientation.w);
      this.scene.add(visual.root);
      this.jetVisuals.set(a.id, visual);

      // Asynchronously upgrade to optimized external GLB model when configured
      void loadJetModelWithFallback(spec, undefined, a.isAce).then((glbVisual) => {
        if (!glbVisual || this.disposed) return;
        const current = this.jetVisuals.get(a.id);
        if (current !== visual) return; // replaced by newer mission rebuild
        glbVisual.root.position.copy(current.root.position);
        glbVisual.root.quaternion.copy(current.root.quaternion);
        glbVisual.root.visible = current.root.visible;
        this.scene.remove(current.root);
        this.scene.add(glbVisual.root);
        this.jetVisuals.set(a.id, glbVisual);
      });
    }

    for (const s of this.sim.surfaceTargets) {
      const ship = createProceduralShip();
      ship.position.set(s.position.x, 0, s.position.z);
      ship.rotation.y = (s.position.x * 0.01) % Math.PI;
      this.scene.add(ship);
      this.shipVisuals.set(s.id, ship);
    }
  }

  private clearProjectiles(): void {
    for (const m of this.bulletMeshes.values()) this.scene.remove(m);
    this.bulletMeshes.clear();
    for (const m of this.missileMeshes.values()) this.scene.remove(m);
    this.missileMeshes.clear();
  }

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.postFx.resize(w, h);
  }

  private tick = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);

    const rawDt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;

      // Gentle adaptive quality guard to keep web/mobile frame rates smooth
      if (this.sim.phase === 'playing' && this.currentFps < 26) {
        this.lowFpsStreak += 1;
        if (this.lowFpsStreak >= 6) {
          this.lowFpsStreak = 0;
          const q = this.postFx.getQuality();
          if (q === 'high') this.postFx.setQuality('medium');
          else if (q === 'medium') this.postFx.setQuality('low');
        }
      } else {
        this.lowFpsStreak = 0;
      }
    }

    const control = this.input.poll(rawDt);

    this.loop.advance(rawDt, (dt) => {
      for (const a of this.sim.aircrafts) {
        let pp = this.prevPos.get(a.id);
        if (!pp) {
          pp = new THREE.Vector3();
          this.prevPos.set(a.id, pp);
        }
        pp.set(a.position.x, a.position.y, a.position.z);

        let pq = this.prevQuat.get(a.id);
        if (!pq) {
          pq = new THREE.Quaternion();
          this.prevQuat.set(a.id, pq);
        }
        pq.set(a.orientation.x, a.orientation.y, a.orientation.z, a.orientation.w);
      }
      this.sim.step(control, dt);
      this.processSimEvents();
    });

    if (this.lastPhase !== 'victory' && this.sim.phase === 'victory') {
      this.audio.playVictorySting();
    }
    this.lastPhase = this.sim.phase;

    const timeSec = now * 0.001;
    const alpha = this.loop.alpha;
    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - rawDt);
      if (this.hitMarkerTimer === 0) this.hitMarkerType = null;
    }
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - rawDt * 2.2);
    }

    this.env.update(timeSec);
    this.syncVisuals(rawDt, timeSec, alpha);
    this.updateCamera(rawDt);
    this.vfx.update(rawDt);
    this.postFx.render();

    const player = this.sim.getPlayer();
    const snap = this.sim.getSnapshot(control.source);
    this.audio.updateFlightAudio(
      this.sim.phase === 'playing' && player.alive,
      player.throttleValue,
      player.afterburner,
      snap.incomingMissileWarning,
      rawDt
    );

    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 0.04) {
      this.hudEmitAccum = 0;
      this.emitUi(snap);
    }
  };

  private processSimEvents(): void {
    const events = this.sim.consumeEvents();
    for (const ev of events) {
      if (ev.type === 'gun_fire' && ev.ownerId === 'player') {
        this.audio.playGunShot();
      } else if (ev.type === 'missile_launch') {
        if (ev.ownerId === 'player') {
          this.audio.playMissileLaunch(Boolean(ev.isSpw));
          this.input.vibrate(ev.isSpw ? 170 : 120, 0.25, ev.isSpw ? 0.55 : 0.35);
          this.shakeIntensity = Math.max(this.shakeIntensity, ev.isSpw ? 1.8 : 1.3);
        }
        this.vfx.spawnSmoke(ev.position, ev.isSpw ? 2.4 : 1.9, 0.55, 0xf1f5f9, 0.34);
      } else if (ev.type === 'flare') {
        this.vfx.spawnFlareBurst(ev.position);
        if (ev.ownerId === 'player') {
          this.audio.playFlare();
          this.input.vibrate(90, 0.3, 0.15);
        }
      } else if (ev.type === 'lock_acquired') {
        this.audio.playLockAcquired();
      } else if (ev.type === 'radio') {
        this.audio.playRadioChirp();
      } else if (ev.type === 'hit') {
        this.vfx.spawnHitSpark(ev.position, ev.isMissile);
        if (ev.targetId === 'player') {
          this.audio.playPlayerDamage(ev.isMissile);
          this.damageFlash = Math.max(this.damageFlash, ev.isMissile ? 1.0 : 0.45);
          this.input.vibrate(ev.isMissile ? 260 : 90, 0.4, ev.isMissile ? 0.85 : 0.3);
          this.shakeIntensity = Math.max(this.shakeIntensity, ev.isMissile ? 5.2 : 2.1);
        } else {
          this.audio.playHitConfirm(false);
          if (this.hitMarkerType !== 'kill') {
            this.hitMarkerType = ev.isMissile ? 'missile' : 'gun';
            this.hitMarkerTimer = Math.max(this.hitMarkerTimer, ev.isMissile ? 0.28 : 0.18);
          }
          if (ev.isMissile) {
            this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);
          }
        }
      } else if (ev.type === 'explosion') {
        this.vfx.spawnExplosion(ev.position);
        this.audio.playExplosion();
        if (!ev.isPlayer) {
          this.audio.playHitConfirm(true);
          this.hitMarkerType = 'kill';
          this.hitMarkerTimer = 0.45;
        }
        this.input.vibrate(ev.isPlayer ? 400 : 200, 0.5, ev.isPlayer ? 1.0 : 0.6);
        this.shakeIntensity = Math.max(this.shakeIntensity, ev.isPlayer ? 6 : ev.isSurface ? 3.5 : 2.8);
      }
    }
  }

  private syncVisuals(dt: number, timeSec: number, alpha: number): void {
    this.trailTimer += dt;
    const emitTrail = this.trailTimer >= 0.06;
    if (emitTrail) this.trailTimer = 0;

    const currPos = new THREE.Vector3();
    const currQuat = new THREE.Quaternion();

    for (const a of this.sim.aircrafts) {
      const v = this.jetVisuals.get(a.id);
      if (!v) continue;
      v.root.visible = a.alive;
      if (!a.alive) continue;

      currPos.set(a.position.x, a.position.y, a.position.z);
      currQuat.set(a.orientation.x, a.orientation.y, a.orientation.z, a.orientation.w);

      const pp = this.prevPos.get(a.id) ?? currPos;
      const pq = this.prevQuat.get(a.id) ?? currQuat;

      v.root.position.lerpVectors(pp, currPos, alpha);
      v.root.quaternion.slerpQuaternions(pq, currQuat, alpha);

      if (a.isPlayer) {
        this.playerRenderPos.copy(v.root.position);
        this.playerRenderQuat.copy(v.root.quaternion);
      }

      v.updateBurner(timeSec, a.throttleValue, a.afterburner);

      const wingHalf = a.specId === 'long20' ? 6.1 : 6.6;
      const tailZ = a.specId === 'long20' ? 4.4 : 3.2;
      const showTrail = a.alive && !(a.isPlayer && this.sim.phase === 'playing' && this.cameraMode === 'cockpit');
      this.trails.updateAircraft(
        a.id,
        v.root.position,
        v.root.quaternion,
        wingHalf,
        tailZ,
        a.gForce,
        a.afterburner,
        showTrail,
        dt
      );
    }

    for (const s of this.sim.surfaceTargets) {
      const mesh = this.shipVisuals.get(s.id);
      if (mesh) mesh.visible = s.alive;
    }

    const activeBullets = new Set<number>();
    for (const b of this.sim.bullets) {
      activeBullets.add(b.id);
      let mesh = this.bulletMeshes.get(b.id);
      if (!mesh) {
        const isPlayerBullet = b.ownerId === 'player';
        mesh = new THREE.Mesh(
          isPlayerBullet ? this.bulletGeoPlayer : this.bulletGeoEnemy,
          isPlayerBullet ? this.bulletMatPlayer : this.bulletMatEnemy
        );
        this.scene.add(mesh);
        this.bulletMeshes.set(b.id, mesh);
      }
      mesh.position.set(b.position.x, b.position.y, b.position.z);
      mesh.lookAt(b.position.x + b.velocity.x, b.position.y + b.velocity.y, b.position.z + b.velocity.z);
    }
    for (const [id, mesh] of this.bulletMeshes.entries()) {
      if (!activeBullets.has(id)) {
        this.scene.remove(mesh);
        this.bulletMeshes.delete(id);
      }
    }

    const activeMissiles = new Set<number>();
    for (const m of this.sim.missiles) {
      activeMissiles.add(m.id);
      let mesh = this.missileMeshes.get(m.id);
      if (!mesh) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(this.missileGeo, m.isSpw ? this.spwMissileMat : this.missileMat);
        const plumeOuter = new THREE.Mesh(this.missilePlumeOuterGeo, this.missilePlumeOuterMat);
        const plumeInner = new THREE.Mesh(this.missilePlumeInnerGeo, this.missilePlumeInnerMat);
        g.add(body);
        g.add(plumeOuter);
        g.add(plumeInner);
        this.scene.add(g);
        this.missileMeshes.set(m.id, g);
        mesh = g;
      }
      mesh.position.set(m.position.x, m.position.y, m.position.z);
      mesh.quaternion.set(m.orientation.x, m.orientation.y, m.orientation.z, m.orientation.w);
      if (emitTrail) {
        this.vfx.spawnSmoke(
          m.position,
          m.isSpw ? 1.15 : 0.85,
          0.42,
          m.isSpw ? 0xfef3c7 : 0xe2e8f0,
          0.19
        );
      }
    }
    for (const [id, mesh] of this.missileMeshes.entries()) {
      if (!activeMissiles.has(id)) {
        this.scene.remove(mesh);
        this.missileMeshes.delete(id);
      }
    }
  }

  private updateCamera(dt: number): void {
    const player = this.sim.getPlayer();
    const pPos = this.playerRenderPos;
    const pQuat = this.playerRenderQuat;

    let desiredUp = new THREE.Vector3(0, 1, 0);

    const isOrbiting =
      this.sim.phase === 'playing' &&
      (this.orbitActive || Math.abs(this.orbitYaw) > 0.004 || Math.abs(this.orbitPitch) > 0.004);

    if (!this.orbitActive) {
      const spring = Math.exp(-8.5 * dt);
      this.orbitYaw *= spring;
      this.orbitPitch *= spring;
      if (Math.abs(this.orbitYaw) <= 0.004) this.orbitYaw = 0;
      if (Math.abs(this.orbitPitch) <= 0.004) this.orbitPitch = 0;
    }

    const playerVisual = this.jetVisuals.get('player');
    if (playerVisual) {
      playerVisual.root.visible =
        player.alive && (this.sim.phase !== 'playing' || this.cameraMode === 'chase' || isOrbiting);
    }

    if (this.sim.phase === 'menu') {
      const orbitOffset = new THREE.Vector3(24, 9, 28).applyQuaternion(pQuat);
      this.camPos.copy(pPos).add(orbitOffset);
      this.camLook.copy(pPos);
      this.camera.up.lerp(desiredUp, 1 - Math.exp(-5.0 * dt)).normalize();
    } else if (isOrbiting) {
      const targetDist = 23.5;
      this.camDist += (targetDist - this.camDist) * (1 - Math.exp(-8.0 * dt));
      const baseElev = 0.16;
      const elev = Math.max(-1.25, Math.min(1.42, baseElev + this.orbitPitch));
      const cosE = Math.cos(elev);
      const localOffset = new THREE.Vector3(
        Math.sin(this.orbitYaw) * cosE * this.camDist,
        Math.sin(elev) * this.camDist,
        Math.cos(this.orbitYaw) * cosE * this.camDist
      ).applyQuaternion(pQuat);
      this.camPos.copy(pPos).add(localOffset);
      const focusOffset = new THREE.Vector3(0, 0.8, 0).applyQuaternion(pQuat);
      this.camLook.copy(pPos).add(focusOffset);
      const jetUp = new THREE.Vector3(0, 1, 0).applyQuaternion(pQuat);
      desiredUp = jetUp.lerp(new THREE.Vector3(0, 1, 0), 0.35).normalize();
      this.camera.up.lerp(desiredUp, 1 - Math.exp(-8.0 * dt)).normalize();
    } else if (this.cameraMode === 'cockpit') {
      const cockpitOffset = new THREE.Vector3(0, 1.2, -5.6).applyQuaternion(pQuat);
      this.camPos.copy(pPos).add(cockpitOffset);
      const lookOffset = new THREE.Vector3(0, 1.0, -120).applyQuaternion(pQuat);
      this.camLook.copy(pPos).add(lookOffset);
      desiredUp = new THREE.Vector3(0, 1, 0).applyQuaternion(pQuat).normalize();
      this.camera.up.copy(desiredUp);
    } else {
      // Ace Combat 7 reference chase framing (~30% screen width, lower-center third)
      const targetDist = player.afterburner ? 26.5 : 23.0;
      const targetHeight = player.highG ? 3.3 : 3.8;
      const offsetAlpha = 1 - Math.exp(-5.0 * dt);
      this.camDist += (targetDist - this.camDist) * offsetAlpha;
      this.camHeight += (targetHeight - this.camHeight) * offsetAlpha;

      const chaseOffset = new THREE.Vector3(0, this.camHeight, this.camDist).applyQuaternion(pQuat);
      this.camPos.copy(pPos).add(chaseOffset);
      const lookOffset = new THREE.Vector3(0, 3.0, -75).applyQuaternion(pQuat);
      this.camLook.copy(pPos).add(lookOffset);

      const jetUp = new THREE.Vector3(0, 1, 0).applyQuaternion(pQuat);
      if (this.sim.controlMode === 'novice') {
        desiredUp = jetUp.lerp(new THREE.Vector3(0, 1, 0), 0.72).normalize();
      } else {
        desiredUp = jetUp.lerp(new THREE.Vector3(0, 1, 0), 0.25).normalize();
      }
      this.camera.up.lerp(desiredUp, 1 - Math.exp(-6.0 * dt)).normalize();
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.01) {
      shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity *= Math.exp(-6.5 * dt);
    }

    this.camera.position.set(this.camPos.x + shakeX, Math.max(8, this.camPos.y + shakeY), this.camPos.z);
    this.camera.lookAt(this.camLook);

    const targetFov = Math.max(
      38,
      Math.min(98, this.baseFov + (player.afterburner ? 8 : player.highG ? -3 : 0))
    );
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-5 * dt));
      this.camera.updateProjectionMatrix();
    }
  }

  private emitUi(existingSnap?: HudSnapshot): void {
    const snap = existingSnap ?? this.sim.getSnapshot('keyboard');
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const halfW = w * 0.5;
    const halfH = h * 0.5;

    const markers: ProjectedTargetMarker[] = snap.targets.map((t) => {
      const world = new THREE.Vector3(t.position.x, t.position.y, t.position.z);
      const projected = world.clone().project(this.camera);
      const inFront = projected.z >= -1 && projected.z <= 1;
      let sx = (projected.x * halfW) + halfW;
      let sy = (-projected.y * halfH) + halfH;
      if (!inFront) {
        sx = w - sx;
        sy = h - sy;
      }
      const onScreen = inFront && sx >= 24 && sx <= w - 24 && sy >= 24 && sy <= h - 24;
      const angleRad = Math.atan2(sy - halfH, sx - halfW);

      return {
        id: t.id,
        callsign: t.callsign,
        isAce: t.isAce,
        isSurface: t.isSurface,
        isPrimary: t.isPrimary,
        isLocked: t.isLocked,
        lockProgress: t.lockProgress,
        distance: t.distance,
        hpPct: t.maxHp > 0 ? t.hp / t.maxHp : 0,
        x: sx,
        y: sy,
        inFront,
        onScreen,
        angleRad,
      };
    });

    let leadPip: EngineUiPayload['leadPip'] = null;
    const primary = snap.targets.find((t) => t.isPrimary && !t.isSurface);
    if (primary && primary.distance < 1300) {
      const tFlight = primary.distance / 980;
      const lead = new THREE.Vector3(
        primary.position.x + primary.velocity.x * tFlight,
        primary.position.y + primary.velocity.y * tFlight,
        primary.position.z + primary.velocity.z * tFlight
      );
      lead.project(this.camera);
      if (lead.z >= -1 && lead.z <= 1) {
        leadPip = {
          x: lead.x * halfW + halfW,
          y: -lead.y * halfH + halfH,
          visible: true,
        };
      }
    }

    this.onUpdate({
      snapshot: snap,
      markers,
      leadPip,
      fps: this.currentFps,
      quality: this.postFx.getQuality(),
      cameraMode: this.cameraMode,
      hitMarkerTimer: this.hitMarkerTimer,
      hitMarkerType: this.hitMarkerType,
      damageFlash: this.damageFlash,
    });
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.boundResize);
    this.input.detach();
    this.audio.dispose();
    this.vfx.dispose();
    this.trails.dispose();
    this.env.dispose();
    this.postFx.dispose();
    this.bulletGeoPlayer.dispose();
    this.bulletGeoEnemy.dispose();
    this.bulletMatPlayer.dispose();
    this.bulletMatEnemy.dispose();
    this.missileGeo.dispose();
    this.missileMat.dispose();
    this.spwMissileMat.dispose();
    this.missilePlumeOuterGeo.dispose();
    this.missilePlumeOuterMat.dispose();
    this.missilePlumeInnerGeo.dispose();
    this.missilePlumeInnerMat.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
