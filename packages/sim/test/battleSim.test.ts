import assert from 'node:assert/strict';
import test from 'node:test';
import { BattleSim, DEFAULT_ARENA_CONFIG, UNIT_SPECS, type SimEvent } from '../src/index.ts';

function stepSeconds(sim: BattleSim, seconds: number): SimEvent[] {
  const steps = Math.round(seconds / sim.config.fixedDt);
  const allEvents: SimEvent[] = [];
  for (let i = 0; i < steps; i++) {
    allEvents.push(...sim.step());
  }
  return allEvents;
}

test('initial DP, regen cap, deploy cost deduction, and insufficient DP rejection', () => {
  const sim = new BattleSim();
  let snap = sim.getSnapshot();
  assert.equal(snap.dp.blue, 7);
  assert.equal(snap.dp.red, 7);

  // Deploy Normal Karin (4 cost)
  const ev1 = sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong',
    x: 420,
    laneY: 300,
  });
  assert.equal(ev1.length, 1);
  assert.equal(ev1[0]?.type, 'UNIT_DEPLOYED');

  snap = sim.getSnapshot();
  assert.equal(snap.dp.blue, 3);
  assert.equal(snap.entities.length, 1);
  assert.equal(snap.entities[0]?.facing, 1);

  // Try deploying Awakened Karin (6 cost) with only 3 DP
  const ev2 = sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong_awakened',
    x: 450,
    laneY: 300,
  });
  assert.equal(ev2.length, 1);
  assert.deepEqual(ev2[0], {
    type: 'DEPLOY_REJECTED',
    team: 'blue',
    unitId: 'karin_wong_awakened',
    reason: 'INSUFFICIENT_DP',
  });

  // Regenerate for 12s -> capped at maxDp (10)
  stepSeconds(sim, 12);
  snap = sim.getSnapshot();
  assert.equal(snap.dp.blue, DEFAULT_ARENA_CONFIG.maxDp);
  assert.equal(snap.dp.red, DEFAULT_ARENA_CONFIG.maxDp);
});

test('out-of-zone deploy rejection and laneY clamping', () => {
  const sim = new BattleSim();

  // Outside Blue base maxX (820)
  const evReject = sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong',
    x: 950,
    laneY: 300,
  });
  assert.equal(evReject.length, 1);
  assert.equal(evReject[0]?.type, 'DEPLOY_REJECTED');
  if (evReject[0]?.type === 'DEPLOY_REJECTED') {
    assert.equal(evReject[0].reason, 'OUT_OF_ZONE');
  }

  // Valid X, out-of-range laneY -> clamped into [laneYMin, laneYMax]
  const evClamped = sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong',
    x: 400,
    laneY: 999,
  });
  assert.equal(evClamped.length, 1);
  assert.equal(evClamped[0]?.type, 'UNIT_DEPLOYED');
  if (evClamped[0]?.type === 'UNIT_DEPLOYED') {
    assert.equal(evClamped[0].entity.laneY, DEFAULT_ARENA_CONFIG.laneYMax);
  }
});

test('autoSummon spawns wall for karin_wong and shield for karin_wong_awakened', () => {
  const simAuto = new BattleSim({}, { unlimitedDp: true, autoSummon: true });
  simAuto.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong',
    x: 400,
    laneY: 280,
  });
  simAuto.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'red',
    unitId: 'karin_wong_awakened',
    x: 1300,
    laneY: 320,
  });

  const events = stepSeconds(simAuto, 2.0);
  const summons = events.filter((e) => e.type === 'SUMMON_SPAWNED');
  assert.equal(summons.length, 2);

  const snap = simAuto.getSnapshot();
  const blueWall = snap.entities.find((e) => e.modelId === 'karin_wong_wall');
  const redShield = snap.entities.find((e) => e.modelId === 'karin_wong_awakened_summon');
  assert.ok(blueWall, 'Blue Karin Wall summon should exist');
  assert.ok(redShield, 'Red Awakened Shield summon should exist');
  assert.equal(blueWall.x, 400 + (UNIT_SPECS.karin_wong.summonOffsetX ?? 145));
  assert.equal(blueWall.facing, 1);
  assert.equal(redShield.x, 1300 - (UNIT_SPECS.karin_wong_awakened.summonOffsetX ?? 165));
  assert.equal(redShield.facing, -1);

  // autoSummon = false produces no summons
  const simNoSummon = new BattleSim({}, { unlimitedDp: true, autoSummon: false });
  simNoSummon.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong',
    x: 400,
    laneY: 280,
  });
  const noSummonEvents = stepSeconds(simNoSummon, 3.0);
  assert.equal(noSummonEvents.filter((e) => e.type === 'SUMMON_SPAWNED').length, 0);
  assert.equal(simNoSummon.getSnapshot().entities.length, 1);
});

test('post-deploy movement transitions to IDLE at standoff range, supports holdPosition, and expands forward deploy zones', () => {
  const sim = new BattleSim({}, { unlimitedDp: true, autoSummon: false, holdPosition: false });
  sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong',
    x: 780,
    laneY: 290,
  });

  // Immediately after deploy: DEPLOYING
  let snap = sim.getSnapshot();
  assert.equal(snap.entities[0]?.state, 'DEPLOYING');
  assert.equal(snap.deployZones.blue.maxX, 780 + DEFAULT_ARENA_CONFIG.forwardExtendBonus);

  // After deploy duration (2.17s) -> MOVING toward enemy ship (x=1680)
  stepSeconds(sim, 2.3);
  snap = sim.getSnapshot();
  assert.equal(snap.entities[0]?.state, 'MOVING');
  assert.ok(snap.entities[0]!.x > 780);

  // Continue advancing until within standoffRange (480 of ship at 1680 -> x >= 1200)
  stepSeconds(sim, 4.0);
  snap = sim.getSnapshot();
  assert.equal(snap.entities[0]?.state, 'IDLE');
  assert.ok(snap.entities[0]!.x >= 1200 - 1);
  assert.equal(
    snap.deployZones.blue.maxX,
    Math.min(
      DEFAULT_ARENA_CONFIG.blueForwardCapX,
      snap.entities[0]!.x + DEFAULT_ARENA_CONFIG.forwardExtendBonus,
    ),
  );

  // Red unit expands red forward zone leftward
  sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'red',
    unitId: 'karin_wong_awakened',
    x: 1020,
    laneY: 310,
  });
  snap = sim.getSnapshot();
  assert.equal(snap.deployZones.red.minX, 1020 - DEFAULT_ARENA_CONFIG.forwardExtendBonus);

  // holdPosition forces unit straight to IDLE after deploy
  const simHold = new BattleSim({}, { unlimitedDp: true, autoSummon: false, holdPosition: true });
  simHold.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong',
    x: 400,
    laneY: 290,
  });
  stepSeconds(simHold, 2.5);
  snap = simHold.getSnapshot();
  assert.equal(snap.entities[0]?.state, 'IDLE');
  assert.equal(snap.entities[0]?.x, 400);
});

test('unlimitedDp, summon lifetime expiry, and CLEAR_FIELD reset', () => {
  const sim = new BattleSim({}, { unlimitedDp: true, autoSummon: true });
  sim.dispatch({
    type: 'DEPLOY_UNIT',
    team: 'blue',
    unitId: 'karin_wong_awakened',
    x: 500,
    laneY: 280,
  });
  assert.equal(sim.getSnapshot().dp.blue, DEFAULT_ARENA_CONFIG.maxDp);

  // Run past summon trigger + 35s lifetime + 4s dying animation
  stepSeconds(sim, 42);
  const snapAfterExpiry = sim.getSnapshot();
  assert.equal(
    snapAfterExpiry.entities.some((e) => e.isSummon),
    false,
    'Expired summon should be removed after DYING finishes',
  );

  sim.dispatch({ type: 'CLEAR_FIELD' });
  const cleared = sim.getSnapshot();
  assert.equal(cleared.entities.length, 0);
  assert.equal(cleared.dp.blue, DEFAULT_ARENA_CONFIG.maxDp);
});

test('deterministic simulation produces identical snapshots for identical commands and seed', () => {
  const runScenario = () => {
    const sim = new BattleSim({}, {}, 998877);
    const cmds = [
      { type: 'DEPLOY_UNIT' as const, team: 'blue' as const, unitId: 'karin_wong' as const, x: 440, laneY: 270 },
      { type: 'DEPLOY_UNIT' as const, team: 'red' as const, unitId: 'karin_wong_awakened' as const, x: 1240, laneY: 340 },
    ];
    sim.dispatch(cmds[0]!);
    stepSeconds(sim, 1.25);
    sim.dispatch(cmds[1]!);
    stepSeconds(sim, 4.5);
    return sim.getSnapshot();
  };

  assert.deepEqual(runScenario(), runScenario());
});
