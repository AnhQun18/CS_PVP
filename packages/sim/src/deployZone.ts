import type { ArenaConfig, DeployZoneRange, SimEntity, TeamId } from './types';

export function clampNumber(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function computeDeployZone(
  team: TeamId,
  entities: readonly SimEntity[],
  config: ArenaConfig,
): DeployZoneRange {
  if (team === 'blue') {
    let forwardMax = config.blueBaseMaxX;
    for (const entity of entities) {
      if (entity.team === 'blue' && entity.state !== 'DYING') {
        const extended = entity.x + config.forwardExtendBonus;
        if (extended > forwardMax) {
          forwardMax = extended;
        }
      }
    }
    return {
      minX: config.blueBaseMinX,
      maxX: clampNumber(forwardMax, config.blueBaseMaxX, config.blueForwardCapX),
      laneYMin: config.laneYMin,
      laneYMax: config.laneYMax,
    };
  }

  let forwardMin = config.redBaseMinX;
  for (const entity of entities) {
    if (entity.team === 'red' && entity.state !== 'DYING') {
      const extended = entity.x - config.forwardExtendBonus;
      if (extended < forwardMin) {
        forwardMin = extended;
      }
    }
  }
  return {
    minX: clampNumber(forwardMin, config.redForwardCapX, config.redBaseMinX),
    maxX: config.redBaseMaxX,
    laneYMin: config.laneYMin,
    laneYMax: config.laneYMax,
  };
}

export interface DeployValidationResult {
  valid: boolean;
  x: number;
  laneY: number;
}

export function validateDeployPoint(
  _team: TeamId,
  x: number,
  laneY: number,
  zone: DeployZoneRange,
): DeployValidationResult {
  const valid = Number.isFinite(x) && Number.isFinite(laneY) && x >= zone.minX && x <= zone.maxX;
  return {
    valid,
    x,
    laneY: clampNumber(
      Number.isFinite(laneY) ? laneY : (zone.laneYMin + zone.laneYMax) * 0.5,
      zone.laneYMin,
      zone.laneYMax,
    ),
  };
}
