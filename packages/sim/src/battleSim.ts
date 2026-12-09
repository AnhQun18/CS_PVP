import { clampNumber, computeDeployZone, validateDeployPoint } from './deployZone';
import { createRng, type SeededRng } from './prng';
import {
  DEFAULT_ARENA_CONFIG,
  type ArenaConfig,
  type SimCommand,
  type SimEntity,
  type SimEvent,
  type SimOptions,
  type SimSnapshot,
} from './types';
import { UNIT_SPECS, isPlayableUnitId } from './unitSpecs';

const BATTLEFIELD_WALK_MIN_X = 180;
const BATTLEFIELD_WALK_MAX_X = 1620;
const DYING_DURATION_SEC = 4.0;

function cloneEntity(entity: SimEntity): SimEntity {
  return { ...entity };
}

export class BattleSim {
  public readonly config: ArenaConfig;
  private readonly initialSeed: number;
  private rng: SeededRng;
  private tick = 0;
  private elapsedSec = 0;
  private nextUid = 1;
  private dp: { blue: number; red: number };
  private options: SimOptions;
  private entities: SimEntity[] = [];

  constructor(
    config: Partial<ArenaConfig> = {},
    initialOptions: Partial<SimOptions> = {},
    seed = 20261209,
  ) {
    this.config = { ...DEFAULT_ARENA_CONFIG, ...config };
    this.initialSeed = seed;
    this.rng = createRng(seed);
    this.options = {
      unlimitedDp: initialOptions.unlimitedDp ?? false,
      holdPosition: initialOptions.holdPosition ?? false,
      autoSummon: initialOptions.autoSummon ?? true,
    };
    this.dp = {
      blue: this.options.unlimitedDp ? this.config.maxDp : this.config.initialDp,
      red: this.options.unlimitedDp ? this.config.maxDp : this.config.initialDp,
    };
  }

  public reset(): void {
    this.rng = createRng(this.initialSeed);
    this.tick = 0;
    this.elapsedSec = 0;
    this.nextUid = 1;
    this.entities = [];
    this.dp = {
      blue: this.options.unlimitedDp ? this.config.maxDp : this.config.initialDp,
      red: this.options.unlimitedDp ? this.config.maxDp : this.config.initialDp,
    };
  }

  public nextRandom(): number {
    return this.rng();
  }

  public dispatch(cmd: SimCommand): SimEvent[] {
    const events: SimEvent[] = [];

    switch (cmd.type) {
      case 'DEPLOY_UNIT': {
        if (!isPlayableUnitId(cmd.unitId)) {
          events.push({
            type: 'DEPLOY_REJECTED',
            team: cmd.team,
            unitId: cmd.unitId,
            reason: 'INVALID_UNIT',
          });
          return events;
        }

        const spec = UNIT_SPECS[cmd.unitId];
        if (this.entities.length >= this.config.maxEntities) {
          events.push({
            type: 'DEPLOY_REJECTED',
            team: cmd.team,
            unitId: cmd.unitId,
            reason: 'UNIT_CAP',
          });
          return events;
        }

        if (!this.options.unlimitedDp && this.dp[cmd.team] + 1e-9 < spec.deployCost) {
          events.push({
            type: 'DEPLOY_REJECTED',
            team: cmd.team,
            unitId: cmd.unitId,
            reason: 'INSUFFICIENT_DP',
          });
          return events;
        }

        const zone = computeDeployZone(cmd.team, this.entities, this.config);
        const point = validateDeployPoint(cmd.team, cmd.x, cmd.laneY, zone);
        if (!point.valid) {
          events.push({
            type: 'DEPLOY_REJECTED',
            team: cmd.team,
            unitId: cmd.unitId,
            reason: 'OUT_OF_ZONE',
          });
          return events;
        }

        if (!this.options.unlimitedDp) {
          this.dp[cmd.team] = Math.max(0, this.dp[cmd.team] - spec.deployCost);
        }

        const entity: SimEntity = {
          uid: this.nextUid++,
          modelId: spec.id,
          team: cmd.team,
          isSummon: false,
          x: point.x,
          laneY: point.laneY,
          facing: cmd.team === 'blue' ? 1 : -1,
          state: 'DEPLOYING',
          stateTime: 0,
          age: 0,
          lifetimeSec: spec.lifetimeSec,
          summonSpawned: false,
          manualAnimSeq: 0,
        };
        this.entities.push(entity);
        events.push({
          type: 'UNIT_DEPLOYED',
          entity: cloneEntity(entity),
        });
        return events;
      }

      case 'REMOVE_ENTITY': {
        const index = this.entities.findIndex((e) => e.uid === cmd.uid);
        if (index >= 0) {
          this.entities.splice(index, 1);
          events.push({
            type: 'ENTITY_REMOVED',
            uid: cmd.uid,
            reason: 'manual',
          });
        }
        return events;
      }

      case 'TRIGGER_ANIM': {
        const entity = this.entities.find((e) => e.uid === cmd.uid);
        if (entity) {
          entity.manualAnim = cmd.animName;
          entity.manualAnimSeq += 1;
          events.push({
            type: 'ANIM_TRIGGERED',
            uid: entity.uid,
            animName: cmd.animName,
          });
        }
        return events;
      }

      case 'CLEAR_FIELD': {
        for (const entity of this.entities) {
          events.push({
            type: 'ENTITY_REMOVED',
            uid: entity.uid,
            reason: 'clear',
          });
        }
        this.entities = [];
        this.dp = {
          blue: this.options.unlimitedDp ? this.config.maxDp : this.config.initialDp,
          red: this.options.unlimitedDp ? this.config.maxDp : this.config.initialDp,
        };
        return events;
      }

      case 'SET_OPTIONS': {
        if (cmd.unlimitedDp !== undefined) {
          this.options.unlimitedDp = cmd.unlimitedDp;
          if (this.options.unlimitedDp) {
            this.dp.blue = this.config.maxDp;
            this.dp.red = this.config.maxDp;
          }
        }
        if (cmd.holdPosition !== undefined) {
          this.options.holdPosition = cmd.holdPosition;
        }
        if (cmd.autoSummon !== undefined) {
          this.options.autoSummon = cmd.autoSummon;
        }
        return events;
      }
    }
  }

  public step(dt = this.config.fixedDt): SimEvent[] {
    const events: SimEvent[] = [];
    this.tick += 1;
    this.elapsedSec += dt;

    if (this.options.unlimitedDp) {
      this.dp.blue = this.config.maxDp;
      this.dp.red = this.config.maxDp;
    } else {
      this.dp.blue = Math.min(this.config.maxDp, this.dp.blue + this.config.dpRegenPerSec * dt);
      this.dp.red = Math.min(this.config.maxDp, this.dp.red + this.config.dpRegenPerSec * dt);
    }

    const existing = [...this.entities];
    const removedUids = new Set<number>();

    for (const entity of existing) {
      const spec = UNIT_SPECS[entity.modelId];
      entity.age += dt;
      entity.stateTime += dt;

      if (
        entity.lifetimeSec !== undefined &&
        entity.age >= entity.lifetimeSec &&
        entity.state !== 'DYING'
      ) {
        entity.state = 'DYING';
        entity.stateTime = 0;
        continue;
      }

      if (entity.state === 'DEPLOYING') {
        if (
          this.options.autoSummon &&
          spec.summonId &&
          !entity.summonSpawned &&
          spec.summonTriggerSec !== undefined &&
          entity.stateTime >= spec.summonTriggerSec
        ) {
          entity.summonSpawned = true;
          if (this.entities.length < this.config.maxEntities) {
            const summonSpec = UNIT_SPECS[spec.summonId];
            const summonX = clampNumber(
              entity.x + entity.facing * (spec.summonOffsetX ?? 145),
              BATTLEFIELD_WALK_MIN_X,
              BATTLEFIELD_WALK_MAX_X,
            );
            const summon: SimEntity = {
              uid: this.nextUid++,
              modelId: summonSpec.id,
              team: entity.team,
              isSummon: true,
              ownerUid: entity.uid,
              x: summonX,
              laneY: entity.laneY,
              facing: entity.facing,
              state: 'DEPLOYING',
              stateTime: 0,
              age: 0,
              lifetimeSec: summonSpec.lifetimeSec,
              summonSpawned: false,
              manualAnimSeq: 0,
            };
            this.entities.push(summon);
            events.push({
              type: 'SUMMON_SPAWNED',
              entity: cloneEntity(summon),
              ownerUid: entity.uid,
            });
          }
        }

        if (entity.stateTime >= spec.deployDurationSec) {
          entity.state = this.options.holdPosition || spec.moveSpeed === 0 ? 'IDLE' : 'MOVING';
          entity.stateTime = 0;
        }
      } else if (entity.state === 'MOVING') {
        if (this.options.holdPosition || spec.moveSpeed === 0) {
          entity.state = 'IDLE';
          entity.stateTime = 0;
        } else {
          const targetX = this.findNearestOpposingTargetX(entity);
          const dist = Math.abs(targetX - entity.x);
          if (dist > spec.standoffRange) {
            const nextX = clampNumber(
              entity.x + entity.facing * spec.moveSpeed * dt,
              BATTLEFIELD_WALK_MIN_X,
              BATTLEFIELD_WALK_MAX_X,
            );
            const blockedAtEdge = nextX === entity.x;
            entity.x = nextX;
            if (blockedAtEdge || Math.abs(targetX - entity.x) <= spec.standoffRange) {
              entity.state = 'IDLE';
              entity.stateTime = 0;
            }
          } else {
            entity.state = 'IDLE';
            entity.stateTime = 0;
          }
        }
      } else if (entity.state === 'IDLE') {
        if (!this.options.holdPosition && spec.moveSpeed > 0) {
          const targetX = this.findNearestOpposingTargetX(entity);
          const dist = Math.abs(targetX - entity.x);
          const canAdvance =
            entity.facing === 1
              ? entity.x < BATTLEFIELD_WALK_MAX_X
              : entity.x > BATTLEFIELD_WALK_MIN_X;
          if (canAdvance && dist > spec.standoffRange + 20) {
            entity.state = 'MOVING';
            entity.stateTime = 0;
          }
        }
      } else if (entity.state === 'DYING') {
        if (entity.stateTime >= DYING_DURATION_SEC) {
          removedUids.add(entity.uid);
          events.push({
            type: 'ENTITY_REMOVED',
            uid: entity.uid,
            reason: 'expired',
          });
        }
      }
    }

    if (removedUids.size > 0) {
      this.entities = this.entities.filter((e) => !removedUids.has(e.uid));
    }

    return events;
  }

  public getSnapshot(): SimSnapshot {
    let blueCount = 0;
    let redCount = 0;
    for (const entity of this.entities) {
      if (entity.team === 'blue') blueCount += 1;
      else redCount += 1;
    }

    return {
      tick: this.tick,
      elapsedSec: this.elapsedSec,
      dp: {
        blue: this.dp.blue,
        red: this.dp.red,
      },
      maxDp: this.config.maxDp,
      options: { ...this.options },
      deployZones: {
        blue: computeDeployZone('blue', this.entities, this.config),
        red: computeDeployZone('red', this.entities, this.config),
      },
      entities: this.entities.map(cloneEntity),
      counts: {
        blue: blueCount,
        red: redCount,
      },
    };
  }

  private findNearestOpposingTargetX(entity: SimEntity): number {
    const fallbackShipX =
      entity.team === 'blue' ? this.config.enemyShipX : this.config.allyShipX;

    let bestTargetX = fallbackShipX;
    let bestDist = Math.abs(fallbackShipX - entity.x);

    for (const other of this.entities) {
      if (other.team === entity.team || other.state === 'DYING') {
        continue;
      }
      const isAhead = entity.facing === 1 ? other.x >= entity.x : other.x <= entity.x;
      if (!isAhead) {
        continue;
      }
      const dist = Math.abs(other.x - entity.x);
      if (dist < bestDist) {
        bestDist = dist;
        bestTargetX = other.x;
      }
    }

    return bestTargetX;
  }
}
