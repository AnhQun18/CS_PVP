export type TeamId = 'blue' | 'red';

export type ElevationType = 'ground' | 'air';

export type BossFocusMode = 'auto' | 'ground' | 'air';

export type BossId = 'boss_ground' | 'boss_air';

export type PlayableUnitId = 'karin_wong' | 'karin_wong_awakened';

export type EntityModelId =
  | 'karin_wong'
  | 'karin_wong_wall'
  | 'karin_wong_awakened'
  | 'karin_wong_awakened_summon';

export type SimUnitState = 'DEPLOYING' | 'MOVING' | 'ATTACKING' | 'IDLE' | 'DYING';

export interface ArenaConfig {
  readonly width: number;
  readonly height: number;
  readonly allyShipX: number;
  readonly enemyShipX: number;
  readonly laneYMin: number;
  readonly laneYMax: number;
  readonly blueBaseMinX: number;
  readonly blueBaseMaxX: number;
  readonly blueForwardCapX: number;
  readonly redBaseMinX: number;
  readonly redBaseMaxX: number;
  readonly redForwardCapX: number;
  readonly forwardExtendBonus: number;
  readonly maxEntities: number;
  readonly maxDp: number;
  readonly initialDp: number;
  readonly dpRegenPerSec: number;
  readonly fixedDt: number;
}

export const DEFAULT_ARENA_CONFIG: ArenaConfig = {
  width: 1800,
  height: 1012.5,
  allyShipX: 120,
  enemyShipX: 1680,
  laneYMin: 230,
  laneYMax: 400,
  blueBaseMinX: 220,
  blueBaseMaxX: 860,
  blueForwardCapX: 1380,
  redBaseMinX: 980,
  redBaseMaxX: 1580,
  redForwardCapX: 340,
  forwardExtendBonus: 180,
  maxEntities: 24,
  maxDp: 10,
  initialDp: 7,
  dpRegenPerSec: 1.0,
  fixedDt: 1 / 60,
};

export interface UnitSpec {
  readonly id: EntityModelId;
  readonly displayName: string;
  readonly shortName: string;
  readonly rarity: 'SSR' | 'ASSR' | 'SUMMON';
  readonly role: string;
  readonly deployCost: number;
  readonly isSummon: boolean;
  readonly deployDurationSec: number;
  readonly deployTimeScale: number;
  readonly summonId?: EntityModelId;
  readonly summonTriggerMode?: 'on_deploy' | 'on_target_in_range';
  readonly summonTriggerSec?: number;
  readonly summonOffsetX?: number;
  readonly summonEnemyOffsetX?: number;
  readonly summonCooldownSec?: number;
  readonly moveSpeed: number;
  readonly standoffRange: number;
  readonly alwaysAdvance?: boolean;
  readonly attackDamage: number;
  readonly critChance: number;
  readonly attackCycleSec: number;
  readonly attackHitTimes: readonly number[];
  readonly preferredElevation?: ElevationType;
  readonly lifetimeSec?: number;
  readonly visualScale: number;
}

export interface SimBoss {
  id: BossId;
  displayName: string;
  elevation: ElevationType;
  x: number;
  laneY: number;
  altitude: number;
  radius: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  hitFlashTimer: number;
}

export interface SimEntity {
  uid: number;
  modelId: EntityModelId;
  team: TeamId;
  isSummon: boolean;
  ownerUid?: number;
  x: number;
  laneY: number;
  facing: 1 | -1;
  state: SimUnitState;
  stateTime: number;
  age: number;
  lifetimeSec?: number;
  summonSpawned: boolean;
  summonCooldown: number;
  targetBossId?: BossId;
  attackElevation?: ElevationType;
  attackCycleSeq: number;
  attackShotIndex: number;
  manualAnim?: string;
  manualAnimSeq: number;
}

export interface DeployZoneRange {
  minX: number;
  maxX: number;
  laneYMin: number;
  laneYMax: number;
}

export interface SimOptions {
  unlimitedDp: boolean;
  holdPosition: boolean;
  autoSummon: boolean;
}

export type SimCommand =
  | {
      type: 'DEPLOY_UNIT';
      team: TeamId;
      unitId: PlayableUnitId;
      x: number;
      laneY: number;
    }
  | {
      type: 'REMOVE_ENTITY';
      uid: number;
    }
  | {
      type: 'TRIGGER_ANIM';
      uid: number;
      animName: string;
    }
  | {
      type: 'CLEAR_FIELD';
    }
  | {
      type: 'SET_BOSS_FOCUS';
      focus: BossFocusMode;
    }
  | {
      type: 'RESET_BOSSES';
    }
  | {
      type: 'SET_OPTIONS';
      unlimitedDp?: boolean;
      holdPosition?: boolean;
      autoSummon?: boolean;
    };

export type DeployRejectReason =
  | 'INSUFFICIENT_DP'
  | 'OUT_OF_ZONE'
  | 'UNIT_CAP'
  | 'INVALID_UNIT';

export type SimEvent =
  | {
      type: 'UNIT_DEPLOYED';
      entity: SimEntity;
    }
  | {
      type: 'SUMMON_SPAWNED';
      entity: SimEntity;
      ownerUid: number;
      targetBossId?: BossId;
    }
  | {
      type: 'BASIC_ATTACK_FIRED';
      attackerUid: number;
      attackerModelId: EntityModelId;
      team: TeamId;
      elevation: ElevationType;
      shotIndex: number;
      fromX: number;
      fromLaneY: number;
      targetBossId: BossId;
      targetX: number;
      targetY: number;
      damage: number;
      isCrit: boolean;
      bossHpAfter: number;
    }
  | {
      type: 'BOSS_DEFEATED';
      bossId: BossId;
    }
  | {
      type: 'ALL_BOSSES_DEFEATED';
    }
  | {
      type: 'DEPLOY_REJECTED';
      team: TeamId;
      unitId: PlayableUnitId;
      reason: DeployRejectReason;
    }
  | {
      type: 'ENTITY_REMOVED';
      uid: number;
      reason: 'expired' | 'manual' | 'clear';
    }
  | {
      type: 'ANIM_TRIGGERED';
      uid: number;
      animName: string;
    };

export interface SimSnapshot {
  tick: number;
  elapsedSec: number;
  bossMode: true;
  bossFocus: BossFocusMode;
  bosses: SimBoss[];
  allBossesDefeated: boolean;
  dp: {
    blue: number;
    red: number;
  };
  maxDp: number;
  options: SimOptions;
  deployZones: {
    blue: DeployZoneRange;
    red: DeployZoneRange;
  };
  entities: SimEntity[];
  counts: {
    blue: number;
    red: number;
  };
}
