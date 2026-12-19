import { computeAiControl } from './ai';
import { AIRCRAFT_SPECS, ENEMY_CALLSIGNS, getEnemySpec, getPlayerSpec } from './aircraft';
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
import { getMissionById, MISSIONS } from './missions';
import { stepAircraftPhysics } from './physics';
import type {
  AircraftEntity,
  BulletEntity,
  ControlFrame,
  ControlMode,
  Difficulty,
  FactionId,
  GamePhase,
  HudSnapshot,
  MissileEntity,
  MissionDef,
  SimEvent,
  SpwType,
  SurfaceTargetEntity,
  TimeOfDay,
} from './types';
import { DIFFICULTY_SPECS, SPW_SPECS, WORLD_CONFIG } from './types';

export class GameSimulation {
  phase: GamePhase = 'menu';
  mission: MissionDef = MISSIONS[0];
  timeOfDay: TimeOfDay = MISSIONS[0].timeOfDay;
  faction: FactionId = 'cn';
  controlMode: ControlMode = 'novice';
  difficulty: Difficulty = 'normal';
  spwType: SpwType = 'qaam';
  aircrafts: AircraftEntity[] = [];
  surfaceTargets: SurfaceTargetEntity[] = [];
  bullets: BulletEntity[] = [];
  missiles: MissileEntity[] = [];
  events: SimEvent[] = [];

  timeElapsed = 0;
  kills = 0;
  totalTargets = 3;
  score = 0;
  selectedTargetId: string | null = null;
  radioMessage: { speaker: string; text: string; faction: FactionId | 'awacs'; ttl: number } | null =
    null;

  private nextProjId = 1;
  private lastSwitchPressed = false;
  private lastMissilePressed = false;
  private lastSpwPressed = false;
  private lastFlarePressed = false;

  constructor(faction: FactionId = 'cn') {
    this.setupMission(faction, 'menu', MISSIONS[0].id, 'qaam');
  }

  setupMission(
    faction: FactionId,
    initialPhase: GamePhase = 'playing',
    missionId: string = this.mission.id,
    spwType: SpwType = this.spwType
  ): void {
    this.mission = getMissionById(missionId);
    this.timeOfDay = this.mission.timeOfDay;
    this.faction = faction;
    this.spwType = spwType;
    this.phase = initialPhase;
    this.aircrafts = [];
    this.surfaceTargets = [];
    this.bullets = [];
    this.missiles = [];
    this.events = [];
    this.timeElapsed = 0;
    this.kills = 0;
    this.score = 0;
    this.nextProjId = 1;
    this.lastFlarePressed = false;
    this.lastSpwPressed = false;

    const playerSpec = getPlayerSpec(faction);
    const spwSpec = SPW_SPECS[spwType];
    const enemyFaction: FactionId = faction === 'cn' ? 'us' : 'cn';
    const enemySpec = getEnemySpec(faction);
    const callsigns = ENEMY_CALLSIGNS[faction];

    const player: AircraftEntity = {
      id: 'player',
      isPlayer: true,
      faction,
      specId: playerSpec.id,
      callsign: playerSpec.callsign,
      position: { x: 0, y: 520, z: 1020 },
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
      spwAmmo: spwSpec.maxAmmo,
      maxSpwAmmo: spwSpec.maxAmmo,
      spwCooldown: 0,
      spwType,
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

    const airSpawns = [
      { x: -340, y: 560, z: -860 },
      { x: 340, y: 540, z: -900 },
      { x: 0, y: 690, z: -1240 },
      { x: -560, y: 640, z: -1380 },
    ];

    for (let i = 0; i < this.mission.enemyCount; i++) {
      const sp = airSpawns[i % airSpawns.length];
      const isAce = this.mission.hasAce && i === this.mission.enemyCount - 1;
      this.aircrafts.push({
        id: `enemy-${i + 1}`,
        isPlayer: false,
        faction: enemyFaction,
        specId: enemySpec.id,
        callsign: isAce
          ? faction === 'cn' ? 'VALKYRIE-0' : 'TIANLONG-0'
          : callsigns[i % callsigns.length] ?? `BOGEY-${i + 1}`,
        position: { x: sp.x, y: sp.y, z: sp.z },
        orientation: quatFromEulerYXZ(Math.PI, 0, 0),
        velocity: { x: 0, y: 0, z: enemySpec.cruiseSpeed },
        speed: enemySpec.cruiseSpeed,
        throttleValue: 0.5,
        afterburner: false,
        hp: isAce ? 140 : 85,
        maxHp: isAce ? 140 : 85,
        alive: true,
        missiles: isAce ? 6 : 4,
        maxMissiles: isAce ? 6 : 4,
        missileCooldown: 3.5 + i,
        missileReloadTimer: 0,
        spwAmmo: 0,
        maxSpwAmmo: 0,
        spwCooldown: 0,
        spwType: 'qaam',
        gunCooldown: 0,
        lockTargetId: null,
        lockProgress: 0,
        aiState: 'pursue',
        aiTimer: 1.5,
        targetId: 'player',
        isAce,
        gForce: 1,
        highG: false,
        flares: 0,
        maxFlares: 0,
        flareCooldown: 0,
        rollInputSmooth: 0,
        pitchInputSmooth: 0,
      });
    }

    const shipCoords = [
      { x: -620, z: -720 },
      { x: 620, z: -760 },
      { x: -240, z: -1380 },
      { x: 300, z: -1440 },
    ];
    for (let i = 0; i < this.mission.surfaceTargets; i++) {
      const sc = shipCoords[i % shipCoords.length];
      this.surfaceTargets.push({
        id: `ship-${i + 1}`,
        faction: enemyFaction,
        callsign: `DDG-${i + 1}`,
        position: { x: sc.x, y: 8, z: sc.z },
        hp: 120,
        maxHp: 120,
        alive: true,
      });
    }

    this.totalTargets = this.mission.enemyCount + this.mission.surfaceTargets;
    this.selectedTargetId =
      this.mission.surfaceTargets > 0 ? 'ship-1' : 'enemy-1';

    if (initialPhase === 'playing') {
      const speaker = faction === 'cn' ? 'AWACS // KUNPENG' : 'AWACS // OVERLORD';
      this.pushRadio(
        speaker,
        `${this.mission.code} ${this.mission.title}: ${this.mission.briefing}`,
        'awacs',
        5.8
      );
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
      if (this.phase === 'menu') {
        const player = this.getPlayer();
        if (player) {
          stepAircraftPhysics(
            player,
            AIRCRAFT_SPECS[player.specId],
            {
              pitch: 0.02,
              roll: 0.16,
              yaw: 0,
              throttle: 0.1,
              fireGun: false,
              fireMissile: false,
              fireSpw: false,
              switchTarget: false,
              deployFlare: false,
              source: 'keyboard',
            },
            'novice',
            dt
          );
        }
      }
      return;
    }

    this.timeElapsed += dt;
    const player = this.getPlayer();

    if (input.switchTarget && !this.lastSwitchPressed) {
      this.cycleTarget();
    }
    this.lastSwitchPressed = input.switchTarget;

    for (const a of this.aircrafts) {
      if (!a.alive) continue;
      const spec = AIRCRAFT_SPECS[a.specId];

      a.gunCooldown = Math.max(0, a.gunCooldown - dt);
      a.missileCooldown = Math.max(0, a.missileCooldown - dt);
      a.spwCooldown = Math.max(0, a.spwCooldown - dt);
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
          this.fireMissile(a, a.lockProgress >= 1 ? a.lockTargetId : null, false);
        }
        this.lastMissilePressed = input.fireMissile;

        if (input.fireSpw && !this.lastSpwPressed && a.spwAmmo > 0 && a.spwCooldown <= 0) {
          this.fireMissile(a, a.lockProgress >= 1 ? a.lockTargetId : this.selectedTargetId, true);
        }
        this.lastSpwPressed = input.fireSpw;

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
          this.fireMissile(a, player.id, false);
        }
      }
    }

    if (this.selectedTargetId) {
      const selAir = this.aircrafts.find((a) => a.id === this.selectedTargetId && a.alive);
      const selSurf = this.surfaceTargets.find((s) => s.id === this.selectedTargetId && s.alive);
      if (!selAir && !selSurf) {
        this.cycleTarget();
      }
    }

    this.bullets = stepBullets(
      this.bullets,
      this.aircrafts,
      dt,
      (b, target) => {
        const dmg = target.isPlayer
          ? DIFFICULTY_SPECS[this.difficulty].enemyGunDamage
          : WORLD_CONFIG.gunDamage;
        this.applyDamage(target, dmg, b.position, false);
      },
      this.surfaceTargets,
      (b, surf) => this.applySurfaceDamage(surf, WORLD_CONFIG.gunDamage * 1.1, b.position, false)
    );

    this.missiles = stepMissiles(
      this.missiles,
      this.aircrafts,
      dt,
      (m, target) => this.applyDamage(target, m.damage, m.position, true),
      this.surfaceTargets,
      (m, surf) => {
        const bonus = m.spwType === 'agm' ? 1.25 : 1.0;
        this.applySurfaceDamage(surf, m.damage * bonus, m.position, true);
      }
    );

    if (!player.alive) {
      this.phase = 'defeat';
      this.pushRadio(
        this.faction === 'cn' ? 'AWACS // KUNPENG' : 'AWACS // OVERLORD',
        this.faction === 'cn' ? 'Long-1 signal lost! Repeat, signal lost!' : 'Reaper-1 is down! Abort, abort!',
        'awacs',
        6
      );
    } else if (this.kills >= this.totalTargets) {
      this.phase = 'victory';
      this.score += Math.max(0, Math.round(1400 - this.timeElapsed * 5));
      this.pushRadio(
        this.faction === 'cn' ? 'AWACS // KUNPENG' : 'AWACS // OVERLORD',
        this.faction === 'cn' ? 'All targets destroyed. Airspace secured. RTB!' : 'All objectives cleared. Airspace secure. RTB.',
        'awacs',
        6
      );
    }
  }

  private cycleTarget(): void {
    const ids = [
      ...this.aircrafts.filter((a) => !a.isPlayer && a.alive).map((a) => a.id),
      ...this.surfaceTargets.filter((s) => s.alive).map((s) => s.id),
    ];
    if (ids.length === 0) {
      this.selectedTargetId = null;
      return;
    }
    const idx = ids.indexOf(this.selectedTargetId ?? '');
    this.selectedTargetId = ids[(idx + 1) % ids.length];
  }

  private updatePlayerLock(player: AircraftEntity, dt: number): void {
    const enemies = this.aircrafts.filter((a) => !a.isPlayer && a.alive);
    const best = findBestLockTarget(player, enemies, this.selectedTargetId, this.surfaceTargets);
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
    const spread = shooter.isPlayer ? 0 : 0.042;
    const dir = spread > 0
      ? {
          x: fwd.x + (Math.random() - 0.5) * spread,
          y: fwd.y + (Math.random() - 0.5) * spread,
          z: fwd.z + (Math.random() - 0.5) * spread,
        }
      : fwd;
    const spawnPos = addVec3(shooter.position, scaleVec3(fwd, 14));
    this.bullets.push({
      id: this.nextProjId++,
      ownerId: shooter.id,
      faction: shooter.faction,
      position: spawnPos,
      velocity: addVec3(scaleVec3(dir, WORLD_CONFIG.gunSpeed), scaleVec3(shooter.velocity, 0.25)),
      life: shooter.isPlayer ? WORLD_CONFIG.gunLife : WORLD_CONFIG.gunLife + 0.35,
    });
    this.events.push({ type: 'gun_fire', ownerId: shooter.id, position: cloneVec3(spawnPos) });
  }

  fireMissile(shooter: AircraftEntity, targetId: string | null, isSpw: boolean): void {
    if (isSpw) {
      const spw = SPW_SPECS[shooter.spwType];
      shooter.spwAmmo = Math.max(0, shooter.spwAmmo - 1);
      shooter.spwCooldown = spw.cooldownSec;
      const fwd = forwardFromQuat(shooter.orientation);
      const spawnPos = addVec3(shooter.position, scaleVec3(fwd, 12));
      this.missiles.push({
        id: this.nextProjId++,
        ownerId: shooter.id,
        faction: shooter.faction,
        targetId,
        position: spawnPos,
        orientation: cloneQuat(shooter.orientation),
        velocity: scaleVec3(fwd, spw.speed),
        speed: spw.speed,
        life: WORLD_CONFIG.missileLife + 1.5,
        turnRate: spw.turnRate,
        damage: spw.damage,
        isSpw: true,
        spwType: shooter.spwType,
      });
      this.events.push({
        type: 'missile_launch',
        ownerId: shooter.id,
        targetId,
        position: cloneVec3(spawnPos),
        isSpw: true,
      });
      return;
    }

    const diffSpec = DIFFICULTY_SPECS[this.difficulty];
    shooter.missiles = Math.max(0, shooter.missiles - 1);
    shooter.missileCooldown = shooter.isPlayer ? 0.55 : diffSpec.enemyMissileCooldown;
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
      damage: shooter.isPlayer ? WORLD_CONFIG.missileDamage : diffSpec.enemyMissileDamage,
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

    for (const m of this.missiles) {
      if (m.targetId === aircraft.id && distanceVec3(m.position, aircraft.position) < WORLD_CONFIG.flareBreakRange) {
        m.targetId = null;
      }
    }

    if (aircraft.isPlayer) {
      this.pushRadio(aircraft.callsign, 'Flares out! Breaking missile lock!', aircraft.faction, 2.4);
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
          `Splash one, ${target.callsign} down!${target.isAce ? ' Hostile ace eliminated.' : ''}`,
          this.faction,
          3.5
        );
      }
    }
  }

  private applySurfaceDamage(
    target: SurfaceTargetEntity,
    amount: number,
    hitPos: { x: number; y: number; z: number },
    isMissile: boolean
  ): void {
    if (!target.alive) return;
    target.hp = Math.max(0, target.hp - amount);
    this.events.push({ type: 'hit', targetId: target.id, position: cloneVec3(hitPos), isMissile });

    if (target.hp <= 0) {
      target.alive = false;
      this.kills++;
      this.score += 550;
      this.events.push({
        type: 'explosion',
        targetId: target.id,
        position: cloneVec3(target.position),
        isPlayer: false,
        isAce: false,
        isSurface: true,
      });
      this.pushRadio(
        this.faction === 'cn' ? 'LONG-1' : 'REAPER-1',
        `Direct hit! Surface target ${target.callsign} neutralized.`,
        this.faction,
        3.2
      );
    }
  }

  getSnapshot(inputSource: ControlFrame['source']): HudSnapshot {
    const player = this.getPlayer();
    const spec = AIRCRAFT_SPECS[player.specId];
    const spwSpec = SPW_SPECS[player.spwType];
    const hpr = headingPitchRollFromQuat(player.orientation);

    const airTargets = this.aircrafts
      .filter((a) => !a.isPlayer && a.alive)
      .map((e) => ({
        id: e.id,
        callsign: e.callsign,
        isAce: e.isAce,
        isSurface: false,
        hp: e.hp,
        maxHp: e.maxHp,
        distance: Math.round(distanceVec3(player.position, e.position)),
        position: cloneVec3(e.position),
        velocity: cloneVec3(e.velocity),
        isPrimary: e.id === this.selectedTargetId,
        isLocked: player.lockTargetId === e.id && player.lockProgress >= 1,
        lockProgress: player.lockTargetId === e.id ? player.lockProgress : 0,
      }));

    const surfTargets = this.surfaceTargets
      .filter((s) => s.alive)
      .map((s) => ({
        id: s.id,
        callsign: s.callsign,
        isAce: false,
        isSurface: true,
        hp: s.hp,
        maxHp: s.maxHp,
        distance: Math.round(distanceVec3(player.position, s.position)),
        position: cloneVec3(s.position),
        velocity: { x: 0, y: 0, z: 0 },
        isPrimary: s.id === this.selectedTargetId,
        isLocked: player.lockTargetId === s.id && player.lockProgress >= 1,
        lockProgress: player.lockTargetId === s.id ? player.lockProgress : 0,
      }));

    const targets = [...airTargets, ...surfTargets].sort((a, b) => a.distance - b.distance);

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
      missionId: this.mission.id,
      missionCode: this.mission.code,
      missionTitle: this.mission.title,
      missionType: this.mission.type,
      timeOfDay: this.timeOfDay,
      faction: this.faction,
      controlMode: this.controlMode,
      timeElapsed: this.timeElapsed,
      kills: this.kills,
      totalTargets: this.totalTargets,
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
        spwType: player.spwType,
        spwAmmo: player.spwAmmo,
        maxSpwAmmo: player.maxSpwAmmo,
        spwReady: player.spwAmmo > 0 && player.spwCooldown <= 0,
        spwCooldownPct:
          player.spwAmmo <= 0 ? 0 : 1 - Math.min(1, player.spwCooldown / spwSpec.cooldownSec),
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
