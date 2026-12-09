import type { EntityModelId, PlayableUnitId } from '@cs-pvp/sim';
import type { ManifestUnitEntry, UnitsManifest } from '../types/manifest';

export interface LoadedSpineRig {
  id: string;
  skeletonData: spine.SkeletonData;
  stateData: spine.AnimationStateData;
  animations: string[];
  skins: string[];
}

export function stripRootTranslate(parsedJson: Record<string, unknown>): Record<string, unknown> {
  const anims = parsedJson.animations;
  if (!anims || typeof anims !== 'object') {
    return parsedJson;
  }

  for (const animValue of Object.values(anims as Record<string, unknown>)) {
    if (!animValue || typeof animValue !== 'object') continue;
    const bones = (animValue as Record<string, unknown>).bones;
    if (!bones || typeof bones !== 'object') continue;
    const rootTracks = (bones as Record<string, unknown>).root;
    if (rootTracks && typeof rootTracks === 'object') {
      delete (rootTracks as Record<string, unknown>).translate;
    }
  }
  return parsedJson;
}

export function waitForAssetManager(
  assetManager: spine.webgl.AssetManager,
  label: string,
  onProgress?: (loaded: number, total: number) => void,
  timeoutMs = 45000,
): Promise<void> {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const loaded = assetManager.getLoaded();
      const remaining = assetManager.getToLoad();
      const total = loaded + remaining;
      onProgress?.(loaded, total);

      if (assetManager.isLoadingComplete()) {
        if (assetManager.hasErrors()) {
          const errors = assetManager.getErrors();
          reject(new Error(`Lỗi tải Spine asset (${label}): ${JSON.stringify(errors)}`));
          return;
        }
        resolve();
        return;
      }

      if (Date.now() - startedAt > timeoutMs) {
        reject(
          new Error(
            `Quá thời gian chờ tải Spine asset (${label}, đã nạp ${loaded}/${Math.max(1, total)})`,
          ),
        );
        return;
      }

      window.setTimeout(check, 32);
    };
    window.setTimeout(check, 0);
  });
}

export class SpineAssetLoader {
  private readonly assetManager: spine.webgl.AssetManager;
  private readonly combatRigs = new Map<EntityModelId, LoadedSpineRig>();
  private readonly cutinRigs = new Map<PlayableUnitId, LoadedSpineRig>();
  private readonly cutinPromises = new Map<PlayableUnitId, Promise<LoadedSpineRig>>();

  constructor(gl: WebGLRenderingContext, baseUrl = '') {
    this.assetManager = new spine.webgl.AssetManager(gl, baseUrl);
  }

  public async preloadCombatRigs(
    manifest: UnitsManifest,
    onProgress?: (fraction: number, message: string) => void,
  ): Promise<void> {
    interface RigSource {
      id: EntityModelId;
      label: string;
      jsonPath: string;
      atlasPath: string;
    }

    const sources: RigSource[] = [];
    for (const unit of manifest.units) {
      sources.push({
        id: unit.id,
        label: unit.displayName,
        jsonPath: unit.assets.spine.json,
        atlasPath: unit.assets.spine.atlas,
      });
      if (unit.assets.summon) {
        sources.push({
          id: unit.assets.summon.id as EntityModelId,
          label: unit.assets.summon.id,
          jsonPath: unit.assets.summon.json,
          atlasPath: unit.assets.summon.atlas,
        });
      }
    }

    onProgress?.(0.1, `Đang tải ${sources.length} mô hình chiến đấu Spine 3.7.93...`);
    for (const src of sources) {
      this.assetManager.loadText(src.jsonPath);
      this.assetManager.loadTextureAtlas(src.atlasPath);
    }

    await waitForAssetManager(this.assetManager, 'combat-rigs', (loaded, total) => {
      const ratio = total > 0 ? loaded / total : 0;
      onProgress?.(
        0.1 + ratio * 0.72,
        `Đang tải tài nguyên chiến đấu (${loaded}/${Math.max(1, total)})...`,
      );
    });
    onProgress?.(0.86, 'Đang giải mã Skeleton & AnimationState...');

    for (const src of sources) {
      const rig = this.parseRig(src.id, src.jsonPath, src.atlasPath, 0.12, false);
      this.combatRigs.set(src.id, rig);
    }

    onProgress?.(1, 'Đã sẵn sàng các mô hình chiến đấu');
  }

  public getCombatRig(id: EntityModelId): LoadedSpineRig {
    const rig = this.combatRigs.get(id);
    if (!rig) {
      throw new Error(`Chưa nạp combat rig cho modelId="${id}"`);
    }
    return rig;
  }

  public async loadCutinRig(
    manifest: UnitsManifest,
    unitId: PlayableUnitId,
  ): Promise<LoadedSpineRig | null> {
    const cached = this.cutinRigs.get(unitId);
    if (cached) return cached;

    const pending = this.cutinPromises.get(unitId);
    if (pending) return pending;

    const unit: ManifestUnitEntry | undefined = manifest.units.find((u) => u.id === unitId);
    const cutin = unit?.assets.cutin;
    if (!cutin) return null;

    const promise = (async () => {
      this.assetManager.loadText(cutin.json);
      this.assetManager.loadTextureAtlas(cutin.atlas);
      await waitForAssetManager(this.assetManager, `cutin:${unitId}`);
      const rig = this.parseRig(`${unitId}:cutin`, cutin.json, cutin.atlas, 0, false);
      this.cutinRigs.set(unitId, rig);
      return rig;
    })();

    this.cutinPromises.set(unitId, promise);
    try {
      return await promise;
    } finally {
      this.cutinPromises.delete(unitId);
    }
  }

  private parseRig(
    id: string,
    jsonPath: string,
    atlasPath: string,
    defaultMix: number,
    removeRootTranslate: boolean,
  ): LoadedSpineRig {
    const atlas = this.assetManager.get(atlasPath) as spine.TextureAtlas | undefined;
    const rawJson = this.assetManager.get(jsonPath) as string | Record<string, unknown> | undefined;
    if (!atlas || !rawJson) {
      throw new Error(`Thiếu dữ liệu đã tải cho "${id}" (${jsonPath})`);
    }

    const parsed =
      typeof rawJson === 'string'
        ? (JSON.parse(rawJson) as Record<string, unknown>)
        : structuredClone(rawJson);

    if (removeRootTranslate) {
      stripRootTranslate(parsed);
    }

    const atlasLoader = new spine.AtlasAttachmentLoader(atlas);
    const skeletonJson = new spine.SkeletonJson(atlasLoader);
    const skeletonData = skeletonJson.readSkeletonData(parsed);

    const stateData = new spine.AnimationStateData(skeletonData);
    stateData.defaultMix = defaultMix;

    return {
      id,
      skeletonData,
      stateData,
      animations: skeletonData.animations.map((a) => a.name),
      skins: skeletonData.skins.map((s) => s.name),
    };
  }

  public dispose(): void {
    this.combatRigs.clear();
    this.cutinRigs.clear();
    this.assetManager.dispose();
  }
}
