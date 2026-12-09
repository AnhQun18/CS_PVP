import assert from 'node:assert/strict';
import test from 'node:test';
import { BattleSim, DEFAULT_ARENA_CONFIG, type SimEvent } from '../src/index.ts';

function stepSeconds(sim: BattleSim, seconds: number): SimEvent[] {
  const steps = Math.round(seconds / sim.config.fixedDt);
  const allEvents: SimEvent[] = [];
  for (let i = 0; i < steps; i++) {
    allEvents.push(...sim.step());
  }
  return allEvents;
}

test('boss mode initializes air and ground bosses, DP limits, and zone bounds', () => {
  const sim = new BattleSim();
  let snap = sim.getSnapshot();
  assert.equal(snap.bossMode, true);
  assert.equal(snap.bosses.length, 2);

  const ground = snap.bosses.find((b) => b.id === 'boss_ground');
  const air = snap.bosses.find((b) => b.id === 'boss_air');
  assert.ok(ground && ground.elevation === 'ground' && ground.altitude === 0);
  assert.ok(air && air.elevation === 'air' && air.altitude > 0);
  assert.equal(snap.dp.blue, 7);

  // Deploy Normal Karin (4 cost)
  const ev1 = sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong',
    x: 420,
    laneY: 300,
  });
  assert.equal(ev1[0]?.type, 'UNIT_DEPLOYED');
  snap = sim.getSnapshot();
  assert.equal(snap.dp.blue, 3);

  // Insufficient DP for Awakened Karin (6 cost)
  const ev2 = sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong_awakened',
    x: 450,
    laneY: 300,
  });
  assert.deepEqual(ev2[0], {
    type: 'DEPLOY_REJECTED',
    team: 'blue',
    unitId: 'karin_wong_awakened',
    reason: 'INSUFFICIENT_DP',
  });

  // Out of zone
  const ev3 = sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong',
    x: 1500,
    laneY: 300,
  });
  assert.equal(ev3[0]?.type, 'DEPLOY_REJECTED');
});

test('karin_wong wall drives straight forward right up to the ground boss face', () => {
  const sim = new BattleSim({}, { unlimitedDp: true, autoSummon: true });
  sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong',
    x: 420,
    laneY: 310,
  });

  // Wall spawns ~0.85s after deploy and finishes its START ~1.53s later
  stepSeconds(sim, 3.0);
  let wall = sim.getSnapshot().entities.find((e) => e.modelId === 'karin_wong_wall');
  assert.ok(wall, 'Wall summon should spawn during Karin deploy');
  assert.equal(wall.state, 'MOVING', 'Wall should drive forward toward boss');

  // Even after reaching full distance (~6s more), wall parks directly in front of Ground Boss (1585 - 110 = 1475)
  stepSeconds(sim, 7.0);
  const snap = sim.getSnapshot();
  wall = snap.entities.find((e) => e.modelId === 'karin_wong_wall');
  const groundBoss = snap.bosses.find((b) => b.id === 'boss_ground')!;
  assert.ok(wall);
  assert.equal(wall.state, 'IDLE');
  assert.ok(
    Math.abs(groundBoss.x - wall.x - 110) <= 5,
    `Expected wall right at boss face (dist ~110), got ${groundBoss.x - wall.x}`,
  );
});

test('karin_wong_awakened waits until target is in firing range, then summons shield right beside the enemy', () => {
  const sim = new BattleSim({}, { unlimitedDp: true, autoSummon: true });
  // Deploy Awakened Karin far back (x=350, dist to Ground Boss 1585 is 1235 > 640 standoffRange)
  sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong_awakened',
    x: 350,
    laneY: 300,
  });

  // Finish START (3.125s) + brief walk, still outside 640 range of 1585 (x ~ 350..500)
  const earlyEvents = stepSeconds(sim, 4.0);
  assert.equal(
    earlyEvents.filter((e) => e.type === 'SUMMON_SPAWNED').length,
    0,
    'Awakened Karin must NOT summon shield while Boss is out of firing range',
  );

  // Continue advancing until entering firing range (x >= 945, ~3.5s more)
  const laterEvents = stepSeconds(sim, 4.5);
  const summonEv = laterEvents.find((e) => e.type === 'SUMMON_SPAWNED');
  assert.ok(summonEv && summonEv.type === 'SUMMON_SPAWNED', 'Awakened shield must spawn once target enters firing range');

  const groundBoss = sim.getSnapshot().bosses.find((b) => b.id === 'boss_ground')!;
  assert.ok(
    Math.abs(groundBoss.x - summonEv.entity.x - 105) <= 2,
    `Awakened shield should summon right beside boss (x ~ ${groundBoss.x - 105}), got ${summonEv.entity.x}`,
  );
});

test('basic attacks hit air and ground bosses, deal damage, and support SET_BOSS_FOCUS & RESET_BOSSES', () => {
  const sim = new BattleSim({}, { unlimitedDp: true, autoSummon: false });
  sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong',
    x: 840,
    laneY: 300,
  });
  sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong_awakened',
    x: 840,
    laneY: 330,
  });

  // Run enough time for both to finish deploy, enter range, and fire multiple basic attacks
  const events = stepSeconds(sim, 8.0);
  const attacks = events.filter((e) => e.type === 'BASIC_ATTACK_FIRED');
  const airAttacks = attacks.filter(
    (e) => e.type === 'BASIC_ATTACK_FIRED' && e.elevation === 'air',
  );
  const groundAttacks = attacks.filter(
    (e) => e.type === 'BASIC_ATTACK_FIRED' && e.elevation === 'ground',
  );
  assert.ok(airAttacks.length > 0, 'Karin Normal should fire ATTACK1_AIR at Air Boss');
  assert.ok(groundAttacks.length > 0, 'Awakened Karin should fire ATTACK1 at Ground Boss');

  let snap = sim.getSnapshot();
  const airBoss = snap.bosses.find((b) => b.id === 'boss_air')!;
  const groundBoss = snap.bosses.find((b) => b.id === 'boss_ground')!;
  assert.ok(airBoss.hp < airBoss.maxHp, 'Air Boss HP should decrease');
  assert.ok(groundBoss.hp < groundBoss.maxHp, 'Ground Boss HP should decrease');

  // Force focus to 'air' -> Awakened Karin should also fire at Air Boss
  sim.dispatch({ type: 'SET_BOSS_FOCUS', focus: 'air' });
  const focusedEvents = stepSeconds(sim, 3.0);
  const awkAir = focusedEvents.filter(
    (e) =>
      e.type === 'BASIC_ATTACK_FIRED' &&
      e.attackerModelId === 'karin_wong_awakened' &&
      e.elevation === 'air',
  );
  assert.ok(awkAir.length > 0, 'Awakened Karin should switch to Air Boss when focused');

  // Reset bosses restores full HP
  sim.dispatch({ type: 'RESET_BOSSES' });
  snap = sim.getSnapshot();
  assert.equal(snap.bosses[0]?.hp, snap.bosses[0]?.maxHp);
  assert.equal(snap.bosses[1]?.hp, snap.bosses[1]?.maxHp);
});

test('holdPosition keeps unit stationary but allows firing if boss is in range, and CLEAR_FIELD resets arena', () => {
  const sim = new BattleSim({}, { unlimitedDp: true, autoSummon: false, holdPosition: true });
  sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong',
    x: 400,
    laneY: DEFAULT_ARENA_CONFIG.laneYMin,
  });
  stepSeconds(sim, 3.0);
  let snap = sim.getSnapshot();
  assert.equal(snap.entities[0]?.state, 'IDLE');
  assert.equal(snap.entities[0]?.x, 400);

  sim.dispatch({ type: 'CLEAR_FIELD' });
  snap = sim.getSnapshot();
  assert.equal(snap.entities.length, 0);
});

test('deterministic simulation produces identical snapshots across runs', () => {
  const runScenario = () => {
    const sim = new BattleSim({}, {}, 424242);
    sim.dispatch({ type: 'DEPLOY_UNIT', team: 'blue', unitId: 'karin_wong', x: 760, laneY: 280 });
    stepSeconds(sim, 4.5);
    sim.dispatch({
      type: 'DEPLOY_UNIT',
      team: 'blue',
      unitId: 'karin_wong_awakened',
      x: 780,
      laneY: 320,
    });
    stepSeconds(sim, 6.0);
    return sim.getSnapshot();
  };

  assert.deepEqual(runScenario(), runScenario());
});
