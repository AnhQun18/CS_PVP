import type { PlayableUnitId } from '@cs-pvp/sim';

export interface ManifestSkeletonSize {
  width: number;
  height: number;
}

export interface ManifestEventRef {
  time: number;
  name: string;
  string: string;
}

export interface ManifestSpineBundle {
  dir: string;
  json: string;
  atlas: string;
  textures: string[];
  extraShaderTextures?: string[];
  skeletonSize: ManifestSkeletonSize;
  skins?: string[];
}

export interface ManifestSummonBundle extends ManifestSpineBundle {
  id: string;
  sourceCodename: string;
  animations: Record<string, number>;
  seActiveEvents?: Record<string, ManifestEventRef[]>;
}

export interface ManifestCutinBundle {
  dir: string;
  json: string;
  atlas: string;
  textures: string[];
  skeletonSize: ManifestSkeletonSize;
  animations: Record<string, number>;
}

export interface ManifestIllustBundle {
  dir: string;
  json: string;
  atlas: string;
  textures: string[];
  skeletonSize: ManifestSkeletonSize;
  skins: string[];
  preferredCardSkin: string;
  animations: Record<string, number>;
}

export interface ManifestEmoticonBundle {
  id: string;
  dir: string;
  json: string;
  atlas: string;
  textures: string[];
  skeletonSize: ManifestSkeletonSize;
  animations: Record<string, number>;
}

export interface ManifestUnitEntry {
  id: PlayableUnitId;
  displayName: string;
  variant: string;
  rarity: 'SSR' | 'ASSR';
  role: string;
  unitType: string;
  deployCost: number;
  targetType: string;
  sourceCodename: string;
  sourceRepo: string;
  assets: {
    spine: ManifestSpineBundle;
    summon?: ManifestSummonBundle;
    cutin?: ManifestCutinBundle;
    illust?: ManifestIllustBundle;
    emoticon?: ManifestEmoticonBundle;
  };
  animations: Record<string, number>;
  seActiveEvents?: Record<string, ManifestEventRef[]>;
  pvpKitNotes?: string;
}

export interface UnitsManifest {
  schemaVersion: number;
  sourceRepo: string;
  spineRuntime: {
    version: string;
    script: string;
    license: string;
    webglContextOptions: WebGLContextAttributes;
    drawSkeletonPremultipliedAlpha: boolean;
  };
  units: ManifestUnitEntry[];
}
