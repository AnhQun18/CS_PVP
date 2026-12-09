import type { EntityModelId, PlayableUnitId, UnitSpec } from './types';

export const PLAYABLE_UNIT_IDS: readonly PlayableUnitId[] = [
  'karin_wong',
  'karin_wong_awakened',
] as const;

export const UNIT_SPECS: Record<EntityModelId, UnitSpec> = {
  karin_wong: {
    id: 'karin_wong',
    displayName: 'Karin Wong',
    shortName: 'Karin',
    rarity: 'SSR',
    role: 'Sniper',
    deployCost: 4,
    isSummon: false,
    deployDurationSec: 2.17,
    deployTimeScale: 1.0,
    summonId: 'karin_wong_wall',
    summonTriggerSec: 0.85,
    summonOffsetX: 145,
    moveSpeed: 155,
    standoffRange: 480,
    visualScale: 0.25,
  },
  karin_wong_wall: {
    id: 'karin_wong_wall',
    displayName: 'Tường Chắn (Karin)',
    shortName: 'Wall',
    rarity: 'SUMMON',
    role: 'Summon',
    deployCost: 0,
    isSummon: true,
    deployDurationSec: 1.53,
    deployTimeScale: 1.0,
    moveSpeed: 0,
    standoffRange: 0,
    lifetimeSec: 35,
    visualScale: 0.25,
  },
  karin_wong_awakened: {
    id: 'karin_wong_awakened',
    displayName: 'Karin Wong (Awakened)',
    shortName: 'A. Karin',
    rarity: 'ASSR',
    role: 'Sniper',
    deployCost: 6,
    isSummon: false,
    deployDurationSec: 3.125, // 5.0s START animation played at 1.6x
    deployTimeScale: 1.6,
    summonId: 'karin_wong_awakened_summon',
    summonTriggerSec: 1.45,
    summonOffsetX: 165,
    moveSpeed: 145,
    standoffRange: 560,
    visualScale: 0.25,
  },
  karin_wong_awakened_summon: {
    id: 'karin_wong_awakened_summon',
    displayName: 'Khiên Trụ (A. Karin)',
    shortName: 'A. Shield',
    rarity: 'SUMMON',
    role: 'Summon',
    deployCost: 0,
    isSummon: true,
    deployDurationSec: 1.5,
    deployTimeScale: 1.0,
    moveSpeed: 0,
    standoffRange: 0,
    lifetimeSec: 35,
    visualScale: 0.25,
  },
};

export function isPlayableUnitId(value: string): value is PlayableUnitId {
  return value === 'karin_wong' || value === 'karin_wong_awakened';
}
