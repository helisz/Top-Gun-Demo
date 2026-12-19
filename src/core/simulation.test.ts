import { describe, expect, it } from 'vitest';
import { computeAiControl } from './ai';
import { AIRCRAFT_SPECS } from './aircraft';
import { findBestLockTarget, stepMissiles } from './combat';
import { applyDeadzone } from './input/InputManager';
import { FixedTimestepLoop } from './loop';
import { forwardFromQuat, quatFromEulerYXZ, quatIdentity } from './math';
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
  switchTarget: false,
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

describe('Input deadzone', () => {
  it('zeros small stick drift and scales remaining range', () => {
    expect(applyDeadzone(0.05, 0.14)).toBe(0);
    expect(applyDeadzone(-0.1, 0.14)).toBe(0);
    expect(applyDeadzone(1, 0.14)).toBeCloseTo(1, 5);
    expect(applyDeadzone(-0.57, 0.14)).toBeCloseTo(-0.5, 2);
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

  it('supports expert 6DOF roll without auto-leveling', () => {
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
    // Roll angle should have rotated significantly
    expect(Math.abs(player.orientation.z)).toBeGreaterThan(0.2);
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
});
