import { clampNumber, computeDeployZone, validateDeployPoint } from './deployZone';
import { createRng, type SeededRng } from './prng';
import {
  DEFAULT_ARENA_CONFIG,
  type ArenaConfig,
  type BossFocusMode,
  type SimBoss,
  type SimCommand,
  type SimEntity,
  type SimEvent,
  type SimOptions,
  type SimSnapshot,
  type UnitSpec,
} from './types';
import { UNIT_SPECS, isPlayableUnitId } from './unitSpecs';

const BATTLEFIELD_WALK_MIN_X = 180;
const BATTLEFIELD_WALK_MAX_X = 1500;
const DYING_DURATION_SEC = 4.0;

function cloneEntity(entity: SimEntity): SimEntity {
  return { ...entity };
}

function cloneBoss(boss: SimBoss): SimBoss {
  return { ...boss };
}

function createDefaultBosses(): SimBoss[] {
  return [
    {
      id: 'boss_ground',
      displayName: 'C.O. Juggernaut (Mặt Đất)',
      elevation: 'ground',
      x: 1585,
      laneY: 305,
      altitude: 0,
      radius: 75,
      hp: 50000,
      maxHp: 50000,
      alive: true,
      hitFlashTimer: 0,
    },
    {
      id: 'boss_air',
      displayName: 'C.O. Seraph (Trên Trời)',
      elevation: 'air',
      x: 1615,
      laneY: 315,
      altitude: 245,
      radius: 65,
      hp: 40000,
      maxHp: 40000,
      alive: true,
      hitFlashTimer: 0,
    },
  ];
}

export class BattleSim {
  public readonly config: ArenaConfig;
  private readonly initialSeed: number;
  private rng: SeededRng;
  private tick = 0;
  private elapsedSec = 0;
  private nextUid = 1;
  private bossFocus: BossFocusMode = 'auto';
  private bosses: SimBoss[] = createDefaultBosses();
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
    this.bossFocus = 'auto';
    this.bosses = createDefaultBosses();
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
          summonCooldown: 0,
          attackCycleSeq: 0,
          attackShotIndex: 0,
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
        this.bosses = createDefaultBosses();
        this.dp = {
          blue: this.options.unlimitedDp ? this.config.maxDp : this.config.initialDp,
          red: this.options.unlimitedDp ? this.config.maxDp : this.config.initialDp,
        };
        return events;
      }

      case 'SET_BOSS_FOCUS': {
        this.bossFocus = cmd.focus;
        return events;
      }

      case 'RESET_BOSSES': {
        this.bosses = createDefaultBosses();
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

    for (const boss of this.bosses) {
      if (boss.hitFlashTimer > 0) {
        boss.hitFlashTimer = Math.max(0, boss.hitFlashTimer - dt);
      }
    }

    const existing = [...this.entities];
    const removedUids = new Set<number>();

    for (const entity of existing) {
      const spec = UNIT_SPECS[entity.modelId];
      entity.age += dt;
      entity.stateTime += dt;
      if (entity.summonCooldown > 0) {
        entity.summonCooldown = Math.max(0, entity.summonCooldown - dt);
      }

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
          spec.summonTriggerMode === 'on_deploy' &&
          spec.summonId &&
          !entity.summonSpawned &&
          spec.summonTriggerSec !== undefined &&
          entity.stateTime >= spec.summonTriggerSec
        ) {
          entity.summonSpawned = true;
          if (this.entities.length < this.config.maxEntities) {
            const summonSpec = UNIT_SPECS[spec.summonId];
            const summonX = clampNumber(
              entity.x + entity.facing * (spec.summonOffsetX ?? 135),
              BATTLEFIELD_WALK_MIN_X,
              1480,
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
              summonCooldown: 0,
              attackCycleSeq: 0,
              attackShotIndex: 0,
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
          this.enterPostDeployState(entity, spec);
        }
      } else if (entity.state === 'MOVING') {
        const target = this.pickBossTarget(spec);
        if (!target) {
          entity.state = 'IDLE';
          entity.stateTime = 0;
        } else {
          const dist = Math.abs(target.x - entity.x);
          if (this.options.holdPosition && !spec.alwaysAdvance) {
            if (spec.attackDamage > 0 && dist <= spec.standoffRange) {
              this.enterAttackingState(entity, target);
            } else {
              entity.state = 'IDLE';
              entity.stateTime = 0;
            }
          } else if (dist <= spec.standoffRange) {
            if (spec.attackDamage > 0) {
              this.enterAttackingState(entity, target);
            } else {
              entity.state = 'IDLE';
              entity.stateTime = 0;
            }
          } else {
            const nextX = clampNumber(
              entity.x + entity.facing * spec.moveSpeed * dt,
              BATTLEFIELD_WALK_MIN_X,
              BATTLEFIELD_WALK_MAX_X,
            );
            const blockedAtEdge = nextX === entity.x;
            entity.x = nextX;
            const newDist = Math.abs(target.x - entity.x);
            if (blockedAtEdge || newDist <= spec.standoffRange) {
              if (spec.attackDamage > 0) {
                this.enterAttackingState(entity, target);
              } else {
                entity.state = 'IDLE';
                entity.stateTime = 0;
              }
            }
          }
        }
      } else if (entity.state === 'ATTACKING') {
        let target = this.pickBossTarget(spec);
        if (!target) {
          entity.state = 'IDLE';
          entity.stateTime = 0;
        } else {
          const dist = Math.abs(target.x - entity.x);
          if (dist > spec.standoffRange + 15) {
            entity.state =
              !this.options.holdPosition && spec.moveSpeed > 0 ? 'MOVING' : 'IDLE';
            entity.stateTime = 0;
          } else {
            const targetChanged =
              entity.targetBossId !== target.id || entity.attackElevation !== target.elevation;
            if (targetChanged && entity.attackShotIndex === 0) {
              entity.targetBossId = target.id;
              entity.attackElevation = target.elevation;
              entity.stateTime = 0;
              entity.attackShotIndex = 0;
              entity.attackCycleSeq += 1;
            } else if (targetChanged) {
              // Previous target boss died mid-burst; seamlessly retarget immediately
              const currentAlive =
                entity.targetBossId !== undefined &&
                this.bosses.some((b) => b.id === entity.targetBossId && b.alive);
              if (!currentAlive) {
                entity.targetBossId = target.id;
                entity.attackElevation = target.elevation;
                entity.stateTime = 0;
                entity.attackShotIndex = 0;
                entity.attackCycleSeq += 1;
              }
            }

            while (
              entity.attackShotIndex < spec.attackHitTimes.length &&
              entity.stateTime >= spec.attackHitTimes[entity.attackShotIndex]!
            ) {
              const activeBoss =
                this.bosses.find((b) => b.id === entity.targetBossId && b.alive) ?? target;
              if (!activeBoss || !activeBoss.alive) {
                break;
              }

              const shotIdx = entity.attackShotIndex;
              entity.attackShotIndex += 1;
              const isCrit = this.rng() < spec.critChance;
              const damage = Math.round(spec.attackDamage * (isCrit ? 1.5 : 1));
              activeBoss.hp = Math.max(0, activeBoss.hp - damage);
              activeBoss.hitFlashTimer = 0.16;

              const targetY =
                activeBoss.laneY +
                activeBoss.altitude +
                (activeBoss.elevation === 'ground' ? 115 : 0);

              events.push({
                type: 'BASIC_ATTACK_FIRED',
                attackerUid: entity.uid,
                attackerModelId: entity.modelId,
                team: entity.team,
                elevation: activeBoss.elevation,
                shotIndex: shotIdx,
                fromX: entity.x,
                fromLaneY: entity.laneY,
                targetBossId: activeBoss.id,
                targetX: activeBoss.x - 18,
                targetY,
                damage,
                isCrit,
                bossHpAfter: activeBoss.hp,
              });

              if (activeBoss.hp === 0 && activeBoss.alive) {
                activeBoss.alive = false;
                events.push({ type: 'BOSS_DEFEATED', bossId: activeBoss.id });
                if (this.bosses.every((b) => !b.alive)) {
                  events.push({ type: 'ALL_BOSSES_DEFEATED' });
                }
                break;
              }
            }

            if (entity.stateTime >= spec.attackCycleSec) {
              entity.stateTime -= spec.attackCycleSec;
              entity.attackShotIndex = 0;
              target = this.pickBossTarget(spec);
              if (target) {
                entity.targetBossId = target.id;
                entity.attackElevation = target.elevation;
                entity.attackCycleSeq += 1;
              } else {
                entity.state = 'IDLE';
                entity.stateTime = 0;
              }
            }
          }
        }
      } else if (entity.state === 'IDLE') {
        const target = this.pickBossTarget(spec);
        if (target) {
          const dist = Math.abs(target.x - entity.x);
          if (spec.attackDamage > 0 && dist <= spec.standoffRange) {
            this.enterAttackingState(entity, target);
          } else if (
            (!this.options.holdPosition || spec.alwaysAdvance) &&
            spec.moveSpeed > 0 &&
            dist > spec.standoffRange + 8 &&
            entity.x < BATTLEFIELD_WALK_MAX_X
          ) {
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

      // Awakened Karin: summon shield right beside enemy once an enemy enters firing range
      if (
        entity.state !== 'DEPLOYING' &&
        entity.state !== 'DYING' &&
        this.options.autoSummon &&
        spec.summonTriggerMode === 'on_target_in_range' &&
        spec.summonId
      ) {
        const target = this.pickBossTarget(spec);
        if (target && target.alive && Math.abs(target.x - entity.x) <= spec.standoffRange) {
          const hasLivingOwnedSummon = this.entities.some(
            (e) => e.ownerUid === entity.uid && e.state !== 'DYING',
          );
          const readyToSummon = !entity.summonSpawned || entity.summonCooldown <= 0;
          if (
            !hasLivingOwnedSummon &&
            readyToSummon &&
            this.entities.length < this.config.maxEntities
          ) {
            const summonSpec = UNIT_SPECS[spec.summonId];
            const summonX = clampNumber(
              target.x - entity.facing * (spec.summonEnemyOffsetX ?? 105),
              220,
              1520,
            );
            const summonLaneY = clampNumber(
              target.laneY,
              this.config.laneYMin,
              this.config.laneYMax,
            );
            const summon: SimEntity = {
              uid: this.nextUid++,
              modelId: summonSpec.id,
              team: entity.team,
              isSummon: true,
              ownerUid: entity.uid,
              x: summonX,
              laneY: summonLaneY,
              facing: entity.facing,
              state: 'DEPLOYING',
              stateTime: 0,
              age: 0,
              lifetimeSec: summonSpec.lifetimeSec,
              summonSpawned: false,
              summonCooldown: 0,
              attackCycleSeq: 0,
              attackShotIndex: 0,
              manualAnimSeq: 0,
            };
            entity.summonSpawned = true;
            entity.summonCooldown = spec.summonCooldownSec ?? 18;
            this.entities.push(summon);
            events.push({
              type: 'SUMMON_SPAWNED',
              entity: cloneEntity(summon),
              ownerUid: entity.uid,
              targetBossId: target.id,
            });
          }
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
      bossMode: true,
      bossFocus: this.bossFocus,
      bosses: this.bosses.map(cloneBoss),
      allBossesDefeated: this.bosses.every((b) => !b.alive),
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

  private enterPostDeployState(entity: SimEntity, spec: UnitSpec): void {
    const target = this.pickBossTarget(spec);
    if (target) {
      const dist = Math.abs(target.x - entity.x);
      if (spec.attackDamage > 0 && dist <= spec.standoffRange) {
        this.enterAttackingState(entity, target);
        return;
      }
      if ((!this.options.holdPosition || spec.alwaysAdvance) && spec.moveSpeed > 0 && dist > spec.standoffRange) {
        entity.state = 'MOVING';
        entity.stateTime = 0;
        return;
      }
    }
    entity.state = 'IDLE';
    entity.stateTime = 0;
  }

  private enterAttackingState(entity: SimEntity, target: SimBoss): void {
    entity.state = 'ATTACKING';
    entity.stateTime = 0;
    entity.targetBossId = target.id;
    entity.attackElevation = target.elevation;
    entity.attackShotIndex = 0;
    entity.attackCycleSeq += 1;
  }

  private pickBossTarget(spec: UnitSpec): SimBoss | null {
    const ground = this.bosses.find((b) => b.id === 'boss_ground' && b.alive) ?? null;
    const air = this.bosses.find((b) => b.id === 'boss_air' && b.alive) ?? null;

    if (!ground && !air) {
      return null;
    }

    // Non-attacking vanguard summons (karin_wong_wall) march straight to the Ground Boss's face
    if (spec.attackDamage <= 0) {
      return ground ?? air;
    }

    if (this.bossFocus === 'air' && air) {
      return air;
    }
    if (this.bossFocus === 'ground' && ground) {
      return ground;
    }

    if (spec.preferredElevation === 'air') {
      return air ?? ground;
    }
    return ground ?? air;
  }
}
