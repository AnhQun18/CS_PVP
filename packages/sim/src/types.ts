export type TeamId = 'blue' | 'red';

export type PlayableUnitId = 'karin_wong' | 'karin_wong_awakened';

export type EntityModelId =
  | 'karin_wong'
  | 'karin_wong_wall'
  | 'karin_wong_awakened'
  | 'karin_wong_awakened_summon';

export type SimUnitState = 'DEPLOYING' | 'MOVING' | 'IDLE' | 'DYING';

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
  blueBaseMaxX: 820,
  blueForwardCapX: 1460,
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
  readonly summonTriggerSec?: number;
  readonly summonOffsetX?: number;
  readonly moveSpeed: number;
  readonly standoffRange: number;
  readonly lifetimeSec?: number;
  readonly visualScale: number;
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
