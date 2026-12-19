import { computeAiControl } from './ai';
import { ENEMY_CALLSIGNS, getEnemySpec, getPlayerSpec, AIRCRAFT_SPECS } from './aircraft';
import { findBestLockTarget, stepBullets, stepMissiles } from './combat';
import {
  addVec3,
  cloneQuat,
  cloneVec3,
  distanceVec3,
  forwardFromQuat,
  headingPitchRollFromQuat,
  quatFromEulerYXZ,
  scaleVec3,
} from './math';
import { stepAircraftPhysics } from './physics';
import type {
  AircraftEntity,
  BulletEntity,
  ControlFrame,
  ControlMode,
  FactionId,
  GamePhase,
  HudSnapshot,
  MissileEntity,
  SimEvent,
} from './types';
import { WORLD_CONFIG } from './types';

export class GameSimulation {
  phase: GamePhase = 'menu';
  faction: FactionId = 'cn';
  controlMode: ControlMode = 'novice';
  aircrafts: AircraftEntity[] = [];
  bullets: BulletEntity[] = [];
  missiles: MissileEntity[] = [];
  events: SimEvent[] = [];

  timeElapsed = 0;
  kills = 0;
  totalEnemies = 3;
  score = 0;
  selectedTargetId: string | null = null;
  radioMessage: { speaker: string; text: string; faction: FactionId | 'awacs'; ttl: number } | null =
    null;

  private nextProjId = 1;
  private lastSwitchPressed = false;
  private lastMissilePressed = false;
  private lastFlarePressed = false;

  constructor(faction: FactionId = 'cn') {
    this.setupMission(faction, 'menu');
  }

  setupMission(faction: FactionId, initialPhase: GamePhase = 'playing'): void {
    this.faction = faction;
    this.phase = initialPhase;
    this.aircrafts = [];
    this.bullets = [];
    this.missiles = [];
    this.events = [];
    this.timeElapsed = 0;
    this.kills = 0;
    this.score = 0;
    this.nextProjId = 1;
    this.lastFlarePressed = false;

    const playerSpec = getPlayerSpec(faction);
    const enemyFaction: FactionId = faction === 'cn' ? 'us' : 'cn';
    const enemySpec = getEnemySpec(faction);
    const callsigns = ENEMY_CALLSIGNS[faction];

    const player: AircraftEntity = {
      id: 'player',
      isPlayer: true,
      faction,
      specId: playerSpec.id,
      callsign: playerSpec.callsign,
      position: { x: 0, y: 520, z: 980 },
      orientation: quatFromEulerYXZ(0, 0, 0),
      velocity: { x: 0, y: 0, z: -playerSpec.cruiseSpeed },
      speed: playerSpec.cruiseSpeed,
      throttleValue: 0.5,
      afterburner: false,
      hp: playerSpec.maxHp,
      maxHp: playerSpec.maxHp,
      alive: true,
      missiles: playerSpec.maxMissiles,
      maxMissiles: playerSpec.maxMissiles,
      missileCooldown: 0,
      missileReloadTimer: 0,
      gunCooldown: 0,
      lockTargetId: null,
      lockProgress: 0,
      aiState: 'pursue',
      aiTimer: 0,
      targetId: null,
      isAce: false,
      gForce: 1,
      highG: false,
      flares: WORLD_CONFIG.maxFlares,
      maxFlares: WORLD_CONFIG.maxFlares,
      flareCooldown: 0,
      rollInputSmooth: 0,
      pitchInputSmooth: 0,
    };
    this.aircrafts.push(player);

    const spawns = [
      { x: -340, y: 560, z: -860, isAce: false },
      { x: 340, y: 540, z: -900, isAce: false },
      { x: 0, y: 690, z: -1240, isAce: true },
    ];

    spawns.forEach((sp, i) => {
      this.aircrafts.push({
        id: `enemy-${i + 1}`,
        isPlayer: false,
        faction: enemyFaction,
        specId: enemySpec.id,
        callsign: callsigns[i] ?? `BOGEY-${i + 1}`,
        position: { x: sp.x, y: sp.y, z: sp.z },
        orientation: quatFromEulerYXZ(Math.PI, 0, 0),
        velocity: { x: 0, y: 0, z: enemySpec.cruiseSpeed },
        speed: enemySpec.cruiseSpeed,
        throttleValue: 0.5,
        afterburner: false,
        hp: sp.isAce ? 130 : 85,
        maxHp: sp.isAce ? 130 : 85,
        alive: true,
        missiles: sp.isAce ? 6 : 4,
        maxMissiles: sp.isAce ? 6 : 4,
        missileCooldown: 3.5 + i,
        missileReloadTimer: 0,
        gunCooldown: 0,
        lockTargetId: null,
        lockProgress: 0,
        aiState: 'pursue',
        aiTimer: 1.5,
        targetId: 'player',
        isAce: sp.isAce,
        gForce: 1,
        highG: false,
        flares: 0,
        maxFlares: 0,
        flareCooldown: 0,
        rollInputSmooth: 0,
        pitchInputSmooth: 0,
      });
    });

    this.totalEnemies = spawns.length;
    this.selectedTargetId = 'enemy-1';

    if (initialPhase === 'playing') {
      const opening =
        faction === 'cn'
          ? { speaker: 'AWACS // KUNPENG', text: 'Long-1, three unidentified contacts closing on Sector 04. Weapons free.' }
          : { speaker: 'AWACS // OVERLORD', text: 'Reaper-1, three hostiles inbound Sector 04. Weapons free.' };
      this.pushRadio(opening.speaker, opening.text, 'awacs', 5.5);
    } else {
      this.radioMessage = null;
    }
  }

  getPlayer(): AircraftEntity {
    return this.aircrafts[0];
  }

  pushRadio(speaker: string, text: string, faction: FactionId | 'awacs', ttl = 4.2): void {
    this.radioMessage = { speaker, text, faction, ttl };
    this.events.push({ type: 'radio', speaker, text, faction });
  }

  consumeEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  step(input: ControlFrame, dt: number): void {
    if (this.radioMessage) {
      this.radioMessage.ttl -= dt;
      if (this.radioMessage.ttl <= 0) this.radioMessage = null;
    }

    if (this.phase !== 'playing') {
      // Gentle cinematic cruise during menu
      if (this.phase === 'menu') {
        const player = this.getPlayer();
        if (player) {
          stepAircraftPhysics(
            player,
            AIRCRAFT_SPECS[player.specId],
            { pitch: 0.02, roll: 0.16, yaw: 0, throttle: 0.1, fireGun: false, fireMissile: false, switchTarget: false, deployFlare: false, source: 'keyboard' },
            'novice',
            dt
          );
        }
      }
      return;
    }

    this.timeElapsed += dt;
    const player = this.getPlayer();

    // Target switching edge detection
    if (input.switchTarget && !this.lastSwitchPressed) {
      this.cycleTarget();
    }
    this.lastSwitchPressed = input.switchTarget;

    // Update each aircraft
    for (const a of this.aircrafts) {
      if (!a.alive) continue;
      const spec = AIRCRAFT_SPECS[a.specId];

      a.gunCooldown = Math.max(0, a.gunCooldown - dt);
      a.missileCooldown = Math.max(0, a.missileCooldown - dt);
      a.flareCooldown = Math.max(0, a.flareCooldown - dt);
      if (a.missiles < a.maxMissiles) {
        a.missileReloadTimer += dt;
        if (a.missileReloadTimer >= spec.missileReloadSec) {
          a.missileReloadTimer = 0;
          a.missiles++;
        }
      }

      if (a.isPlayer) {
        stepAircraftPhysics(a, spec, input, this.controlMode, dt);
        this.updatePlayerLock(a, dt);

        if (input.fireGun && a.gunCooldown <= 0) {
          this.fireGun(a, spec.gunCooldownSec);
        }
        if (input.fireMissile && !this.lastMissilePressed && a.missiles > 0 && a.missileCooldown <= 0) {
          this.fireMissile(a, a.lockProgress >= 1 ? a.lockTargetId : null);
        }
        this.lastMissilePressed = input.fireMissile;

        if (input.deployFlare && !this.lastFlarePressed && a.flares > 0 && a.flareCooldown <= 0) {
          this.deployFlares(a);
        }
        this.lastFlarePressed = input.deployFlare;
      } else {
        const aiInput = computeAiControl(a, player, this.missiles, dt);
        stepAircraftPhysics(a, spec, aiInput, 'expert', dt);
        if (aiInput.fireGun && a.gunCooldown <= 0) {
          this.fireGun(a, spec.gunCooldownSec * 1.9);
        }
        if (aiInput.fireMissile && a.missiles > 0 && a.missileCooldown <= 0) {
          this.fireMissile(a, player.id);
        }
      }
    }

    // Ensure selected target is alive
    if (this.selectedTargetId) {
      const sel = this.aircrafts.find((a) => a.id === this.selectedTargetId && a.alive);
      if (!sel) {
        this.cycleTarget();
      }
    }

    // Step projectiles
    this.bullets = stepBullets(this.bullets, this.aircrafts, dt, (b, target) => {
      this.applyDamage(target, WORLD_CONFIG.gunDamage, b.position, false);
    });

    this.missiles = stepMissiles(this.missiles, this.aircrafts, dt, (m, target) => {
      this.applyDamage(target, m.damage, m.position, true);
    });

    // Check win / loss
    if (!player.alive) {
      this.phase = 'defeat';
      this.pushRadio(
        this.faction === 'cn' ? 'AWACS // KUNPENG' : 'AWACS // OVERLORD',
        this.faction === 'cn' ? 'Long-1 signal lost! Repeat, signal lost!' : 'Reaper-1 is down! Abort, abort!',
        'awacs',
        6
      );
    } else if (this.kills >= this.totalEnemies) {
      this.phase = 'victory';
      this.score += Math.max(0, Math.round(1200 - this.timeElapsed * 5));
      this.pushRadio(
        this.faction === 'cn' ? 'AWACS // KUNPENG' : 'AWACS // OVERLORD',
        this.faction === 'cn' ? 'All hostiles splashed. Airspace secured. RTB!' : 'All bandits splashed. Airspace clear. RTB.',
        'awacs',
        6
      );
    }
  }

  private cycleTarget(): void {
    const enemies = this.aircrafts.filter((a) => !a.isPlayer && a.alive);
    if (enemies.length === 0) {
      this.selectedTargetId = null;
      return;
    }
    const idx = enemies.findIndex((e) => e.id === this.selectedTargetId);
    this.selectedTargetId = enemies[(idx + 1) % enemies.length].id;
  }

  private updatePlayerLock(player: AircraftEntity, dt: number): void {
    const enemies = this.aircrafts.filter((a) => !a.isPlayer && a.alive);
    const best = findBestLockTarget(player, enemies, this.selectedTargetId);
    if (best) {
      if (player.lockTargetId !== best.id) {
        player.lockTargetId = best.id;
        player.lockProgress = 0.25;
      }
      this.selectedTargetId = best.id;
      const wasLocked = player.lockProgress >= 1;
      player.lockProgress = Math.min(1, player.lockProgress + dt / WORLD_CONFIG.missileLockTime);
      if (!wasLocked && player.lockProgress >= 1) {
        this.events.push({ type: 'lock_acquired', targetId: best.id });
      }
    } else {
      player.lockTargetId = null;
      player.lockProgress = Math.max(0, player.lockProgress - dt * 2.5);
    }
  }

  private fireGun(shooter: AircraftEntity, cooldown: number): void {
    shooter.gunCooldown = cooldown;
    const fwd = forwardFromQuat(shooter.orientation);
    const spawnPos = addVec3(shooter.position, scaleVec3(fwd, 14));
    this.bullets.push({
      id: this.nextProjId++,
      ownerId: shooter.id,
      faction: shooter.faction,
      position: spawnPos,
      velocity: addVec3(scaleVec3(fwd, WORLD_CONFIG.gunSpeed), scaleVec3(shooter.velocity, 0.25)),
      life: WORLD_CONFIG.gunLife,
    });
    this.events.push({ type: 'gun_fire', ownerId: shooter.id, position: cloneVec3(spawnPos) });
  }

  private fireMissile(shooter: AircraftEntity, targetId: string | null): void {
    shooter.missiles = Math.max(0, shooter.missiles - 1);
    shooter.missileCooldown = shooter.isPlayer ? 0.55 : 4.2;
    const fwd = forwardFromQuat(shooter.orientation);
    const spawnPos = addVec3(shooter.position, scaleVec3(fwd, 12));
    this.missiles.push({
      id: this.nextProjId++,
      ownerId: shooter.id,
      faction: shooter.faction,
      targetId,
      position: spawnPos,
      orientation: cloneQuat(shooter.orientation),
      velocity: scaleVec3(fwd, WORLD_CONFIG.missileSpeed),
      speed: shooter.isPlayer ? WORLD_CONFIG.missileSpeed : WORLD_CONFIG.missileSpeed * 0.72,
      life: WORLD_CONFIG.missileLife,
      turnRate: shooter.isPlayer ? WORLD_CONFIG.missileTurnRate : WORLD_CONFIG.missileTurnRate * 0.62,
      damage: shooter.isPlayer ? WORLD_CONFIG.missileDamage : 22,
    });
    this.events.push({
      type: 'missile_launch',
      ownerId: shooter.id,
      targetId,
      position: cloneVec3(spawnPos),
    });
  }

  deployFlares(aircraft: AircraftEntity): void {
    aircraft.flares = Math.max(0, aircraft.flares - 1);
    aircraft.flareCooldown = WORLD_CONFIG.flareCooldownSec;
    this.events.push({
      type: 'flare',
      ownerId: aircraft.id,
      position: cloneVec3(aircraft.position),
    });

    // Break tracking of incoming enemy missiles within range
    for (const m of this.missiles) {
      if (m.targetId === aircraft.id && distanceVec3(m.position, aircraft.position) < WORLD_CONFIG.flareBreakRange) {
        m.targetId = null;
      }
    }

    if (aircraft.isPlayer) {
      this.pushRadio(
        aircraft.callsign,
        'Flares out! Breaking missile lock!',
        aircraft.faction,
        2.4
      );
    }
  }

  private applyDamage(
    target: AircraftEntity,
    amount: number,
    hitPos: { x: number; y: number; z: number },
    isMissile: boolean
  ): void {
    if (!target.alive) return;
    target.hp = Math.max(0, target.hp - amount);
    this.events.push({ type: 'hit', targetId: target.id, position: cloneVec3(hitPos), isMissile });

    if (target.hp <= 0) {
      target.alive = false;
      this.events.push({
        type: 'explosion',
        targetId: target.id,
        position: cloneVec3(target.position),
        isPlayer: target.isPlayer,
        isAce: target.isAce,
      });
      if (!target.isPlayer) {
        this.kills++;
        this.score += target.isAce ? 1200 : 600;
        this.pushRadio(
          this.faction === 'cn' ? 'LONG-1' : 'REAPER-1',
          this.faction === 'cn'
            ? `Splash one, ${target.callsign} down!${target.isAce ? ' Hostile ace eliminated.' : ''}`
            : `Splash one, ${target.callsign} down!${target.isAce ? ' Hostile ace eliminated.' : ''}`,
          this.faction,
          3.5
        );
      }
    }
  }

  getSnapshot(inputSource: ControlFrame['source']): HudSnapshot {
    const player = this.getPlayer();
    const spec = AIRCRAFT_SPECS[player.specId];
    const hpr = headingPitchRollFromQuat(player.orientation);

    const targets = this.aircrafts
      .filter((a) => !a.isPlayer && a.alive)
      .map((e) => ({
        id: e.id,
        callsign: e.callsign,
        isAce: e.isAce,
        hp: e.hp,
        maxHp: e.maxHp,
        distance: Math.round(distanceVec3(player.position, e.position)),
        position: cloneVec3(e.position),
        velocity: cloneVec3(e.velocity),
        isPrimary: e.id === this.selectedTargetId,
        isLocked: player.lockTargetId === e.id && player.lockProgress >= 1,
        lockProgress: player.lockTargetId === e.id ? player.lockProgress : 0,
      }))
      .sort((a, b) => a.distance - b.distance);

    let incomingMissileWarning = false;
    let incomingMissileDistance = Infinity;
    for (const m of this.missiles) {
      if (m.targetId === player.id) {
        const d = distanceVec3(m.position, player.position);
        if (d < incomingMissileDistance) {
          incomingMissileDistance = d;
          incomingMissileWarning = true;
        }
      }
    }

    const distXZ = Math.hypot(player.position.x, player.position.z);

    return {
      phase: this.phase,
      faction: this.faction,
      controlMode: this.controlMode,
      timeElapsed: this.timeElapsed,
      kills: this.kills,
      totalEnemies: this.totalEnemies,
      score: this.score,
      player: {
        callsign: player.callsign,
        speedKts: Math.round(player.speed * 1.94384),
        altitudeM: Math.round(player.position.y),
        headingDeg: Math.round(hpr.headingDeg),
        pitchDeg: Math.round(hpr.pitchDeg),
        rollDeg: Math.round(hpr.rollDeg),
        hp: Math.round(player.hp),
        maxHp: player.maxHp,
        missiles: player.missiles,
        maxMissiles: player.maxMissiles,
        missileReady: player.missiles > 0 && player.missileCooldown <= 0,
        missileReloadPct:
          player.missiles < player.maxMissiles ? player.missileReloadTimer / spec.missileReloadSec : 1,
        flares: player.flares,
        maxFlares: player.maxFlares,
        flareReady: player.flares > 0 && player.flareCooldown <= 0,
        flareCooldownPct:
          player.flares <= 0 ? 0 : 1 - Math.min(1, player.flareCooldown / WORLD_CONFIG.flareCooldownSec),
        afterburner: player.afterburner,
        highG: player.highG,
        gForce: Number(player.gForce.toFixed(1)),
        position: cloneVec3(player.position),
        orientation: cloneQuat(player.orientation),
        velocity: cloneVec3(player.velocity),
      },
      targets,
      incomingMissileWarning,
      incomingMissileDistance: incomingMissileWarning ? Math.round(incomingMissileDistance) : 0,
      lowAltitudeWarning: player.position.y < 120,
      outOfBoundsWarning: distXZ > WORLD_CONFIG.theaterRadius * 0.88,
      stallWarning: player.speed < spec.minSpeed * 1.02,
      lockProgress: player.lockProgress,
      lockedTargetId: player.lockProgress >= 1 ? player.lockTargetId : null,
      radioMessage: this.radioMessage ? { ...this.radioMessage } : null,
      inputSource,
    };
  }
}
