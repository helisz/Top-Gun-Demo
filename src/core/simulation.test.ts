import { describe, expect, it } from 'vitest';
import { computeAiControl } from './ai';
import { AIRCRAFT_SPECS } from './aircraft';
import { findBestLockTarget, stepMissiles } from './combat';
import { applyDeadzone, applyStickCurve } from './input/InputManager';
import { FixedTimestepLoop } from './loop';
import { forwardFromQuat, quatFromEulerYXZ, quatIdentity, rightFromQuat, upFromQuat } from './math';
import { computeMissionRank, MISSIONS } from './missions';
import { stepAircraftPhysics } from './physics';
import { GameSimulation } from './simulation';
import type { ControlFrame, MissileEntity } from './types';

const neutralInput: ControlFrame = {
  pitch: 0,
  roll: 0,
  yaw: 0,
  throttle: 0,
  fireGun: false,
  fireMissile: false,
  fireSpw: false,
  switchTarget: false,
  deployFlare: false,
  source: 'keyboard',
};

describe('FixedTimestepLoop', () => {
  it('accumulates time and steps at fixed intervals', () => {
    const loop = new FixedTimestepLoop(60, 0.1);
    let ticks = 0;
    loop.advance(0.05, () => ticks++);
    expect(ticks).toBe(3);
  });
});

describe('Input deadzone & curve', () => {
  it('zeros small stick drift and scales remaining range', () => {
    expect(applyDeadzone(0.05, 0.14)).toBe(0);
    expect(applyDeadzone(-0.1, 0.14)).toBe(0);
    expect(applyDeadzone(1, 0.14)).toBeCloseTo(1, 5);
    expect(applyDeadzone(-0.57, 0.14)).toBeCloseTo(-0.5, 2);
  });

  it('applies gentle exponential curve near center and reaches full authority at 1', () => {
    expect(applyStickCurve(0.05, 0.1, 1.35)).toBe(0);
    const mid = applyStickCurve(0.55, 0.1, 1.35);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(0.5);
    expect(applyStickCurve(-1, 0.1, 1.35)).toBeCloseTo(-1, 5);
  });
});

describe('Flight physics', () => {
  it('moves forward along -Z at neutral orientation and accelerates with afterburner', () => {
    const sim = new GameSimulation('cn');
    sim.setupMission('cn', 'playing');
    const player = sim.getPlayer();
    const startZ = player.position.z;
    const startSpeed = player.speed;

    stepAircraftPhysics(
      player,
      AIRCRAFT_SPECS.long20,
      { ...neutralInput, throttle: 1 },
      'novice',
      0.5
    );

    expect(player.position.z).toBeLessThan(startZ);
    expect(player.speed).toBeGreaterThan(startSpeed);
    expect(player.afterburner).toBe(true);
  });

  it('banks right smoothly without oscillation in novice mode and auto-levels on release', () => {
    const sim = new GameSimulation('cn');
    sim.setupMission('cn', 'playing');
    const player = sim.getPlayer();
    player.orientation = quatIdentity();

    let prevRightY = 0;
    let signFlips = 0;
    for (let i = 0; i < 120; i++) {
      stepAircraftPhysics(
        player,
        AIRCRAFT_SPECS.long20,
        { ...neutralInput, roll: 1 },
        'novice',
        1 / 60
      );
      const r = rightFromQuat(player.orientation);
      const u = upFromQuat(player.orientation);
      expect(u.y).toBeGreaterThan(0.4); // never flips upside down
      if (i > 10 && Math.sign(r.y) !== Math.sign(prevRightY)) signFlips++;
      prevRightY = r.y;
    }

    // Right wing should be down (right.y < 0) with zero oscillation
    expect(rightFromQuat(player.orientation).y).toBeLessThan(-0.4);
    expect(signFlips).toBe(0);

    // Releasing roll smoothly levels the wings back to horizontal
    for (let i = 0; i < 120; i++) {
      stepAircraftPhysics(player, AIRCRAFT_SPECS.long20, neutralInput, 'novice', 1 / 60);
    }
    expect(Math.abs(rightFromQuat(player.orientation).y)).toBeLessThan(0.08);
  });

  it('supports expert 6DOF right roll without auto-leveling', () => {
    const sim = new GameSimulation('us');
    sim.setupMission('us', 'playing');
    const player = sim.getPlayer();
    player.orientation = quatIdentity();

    for (let i = 0; i < 20; i++) {
      stepAircraftPhysics(
        player,
        AIRCRAFT_SPECS.raptorX,
        { ...neutralInput, roll: 1 },
        'expert',
        1 / 60
      );
    }

    const fwd = forwardFromQuat(player.orientation);
    expect(fwd.z).toBeLessThan(-0.9);
    // Right wing drops on +roll input (right-hand rule around -Z)
    expect(rightFromQuat(player.orientation).y).toBeLessThan(-0.3);
  });
});

describe('Combat & lock-on', () => {
  it('acquires lock on an enemy inside forward cone and range', () => {
    const sim = new GameSimulation('cn');
    sim.setupMission('cn', 'playing');
    const player = sim.getPlayer();
    const enemies = sim.aircrafts.filter((a) => !a.isPlayer);
    enemies[0].position = { x: player.position.x, y: player.position.y, z: player.position.z - 800 };

    const best = findBestLockTarget(player, enemies, null);
    expect(best?.id).toBe(enemies[0].id);
  });

  it('guides missile into target aircraft and triggers hit callback', () => {
    const sim = new GameSimulation('cn');
    sim.setupMission('cn', 'playing');
    const player = sim.getPlayer();
    const target = sim.aircrafts[1];
    target.position = { x: 0, y: 500, z: -200 };
    target.velocity = { x: 0, y: 0, z: 0 };

    let missiles: MissileEntity[] = [
      {
        id: 1,
        ownerId: player.id,
        faction: player.faction,
        targetId: target.id,
        position: { x: 0, y: 500, z: 0 },
        orientation: quatFromEulerYXZ(0, 0, 0),
        velocity: { x: 0, y: 0, z: -430 },
        speed: 430,
        life: 5,
        turnRate: 3,
        damage: 65,
      },
    ];

    let hits = 0;
    for (let i = 0; i < 60; i++) {
      missiles = stepMissiles(missiles, sim.aircrafts, 1 / 60, () => {
        hits++;
      });
    }
    expect(hits).toBe(1);
  });
});

describe('Bot AI', () => {
  it('prioritizes pulling up when too close to ocean surface', () => {
    const sim = new GameSimulation('cn');
    sim.setupMission('cn', 'playing');
    const bot = sim.aircrafts[1];
    bot.position.y = 60;

    const cmd = computeAiControl(bot, sim.getPlayer(), [], 1 / 60);
    expect(bot.aiState).toBe('pullup');
    expect(cmd.pitch).toBeGreaterThan(0);
  });
});

describe('Mission lifecycle', () => {
  it('initializes both cn and us factions with opposing 3-ship flights', () => {
    const simCn = new GameSimulation('cn');
    expect(simCn.getPlayer().faction).toBe('cn');
    expect(simCn.aircrafts.filter((a) => !a.isPlayer)).toHaveLength(3);
    expect(simCn.aircrafts.filter((a) => !a.isPlayer).every((e) => e.faction === 'us')).toBe(true);

    const simUs = new GameSimulation('us');
    expect(simUs.getPlayer().faction).toBe('us');
    expect(simUs.aircrafts.filter((a) => !a.isPlayer).every((e) => e.faction === 'cn')).toBe(true);
  });

  it('engages High-G turn when braking into a hard turn and boosts G-load', () => {
    const sim = new GameSimulation('cn');
    sim.setupMission('cn', 'playing');
    const player = sim.getPlayer();
    const startSpeed = player.speed;

    for (let i = 0; i < 30; i++) {
      stepAircraftPhysics(
        player,
        AIRCRAFT_SPECS.long20,
        { ...neutralInput, throttle: -1, roll: 1 },
        'novice',
        1 / 60
      );
    }

    expect(player.highG).toBe(true);
    expect(player.speed).toBeLessThan(startSpeed);
    expect(player.gForce).toBeGreaterThan(3.5);
  });

  it('deploys flares that decrement stock and break incoming missile lock', () => {
    const sim = new GameSimulation('cn');
    sim.setupMission('cn', 'playing');
    const player = sim.getPlayer();
    const startFlares = player.flares;

    sim.missiles.push({
      id: 99,
      ownerId: 'enemy-1',
      faction: 'us',
      targetId: player.id,
      position: { x: player.position.x, y: player.position.y, z: player.position.z - 600 },
      orientation: quatFromEulerYXZ(Math.PI, 0, 0),
      velocity: { x: 0, y: 0, z: 320 },
      speed: 320,
      life: 5,
      turnRate: 2,
      damage: 22,
    });

    sim.deployFlares(player);
    expect(player.flares).toBe(startFlares - 1);
    expect(sim.missiles[0].targetId).toBeNull();
  });

  it('spawns naval surface targets for OP 02 strike mission and fires SPW', () => {
    const sim = new GameSimulation('us');
    sim.setupMission('us', 'playing', 'op02-strike', 'agm');
    expect(sim.surfaceTargets).toHaveLength(4);
    expect(sim.aircrafts.filter((a) => !a.isPlayer)).toHaveLength(2);
    expect(sim.totalTargets).toBe(6);

    const player = sim.getPlayer();
    const startSpw = player.spwAmmo;
    sim.fireMissile(player, 'ship-1', true);
    expect(player.spwAmmo).toBe(startSpw - 1);
    expect(sim.missiles[0].isSpw).toBe(true);
    expect(sim.missiles[0].spwType).toBe('agm');
  });

  it('computes S, A, B, and C mission ranks accurately', () => {
    const m = MISSIONS[0];
    expect(computeMissionRank(m, m.sRankScore + 500, m.parTimeSec - 10, 0.9)).toBe('S');
    expect(computeMissionRank(m, m.sRankScore, m.parTimeSec + 30, 0.8)).toBe('A');
    expect(computeMissionRank(m, m.sRankScore * 0.8, m.parTimeSec + 30, 0.8)).toBe('B');
    expect(computeMissionRank(m, 500, m.parTimeSec + 60, 0.2)).toBe('C');
  });

  it('lets player survive 2 enemy missiles on default normal difficulty', () => {
    const sim = new GameSimulation('cn');
    sim.setupMission('cn', 'playing');
    const player = sim.getPlayer();
    const enemy = sim.aircrafts[1];

    sim.fireMissile(enemy, player.id, false);
    const dmg = sim.missiles[0].damage;
    expect(sim.difficulty).toBe('normal');
    expect(player.maxHp - dmg * 2).toBeGreaterThan(0);
    expect(player.maxHp - dmg * 3).toBeLessThanOrEqual(0);
  });
});
