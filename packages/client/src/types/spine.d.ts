declare namespace spine {
  export class Vector2 {
    constructor(x?: number, y?: number);
    x: number;
    y: number;
    set(x: number, y: number): this;
  }

  export class Color {
    constructor(r?: number, g?: number, b?: number, a?: number);
    r: number;
    g: number;
    b: number;
    a: number;
    set(r: number, g: number, b: number, a: number): this;
  }

  export class TextureAtlas {
    constructor(atlasText: string, textureLoader: (path: string) => unknown);
    dispose(): void;
  }

  export class AtlasAttachmentLoader {
    constructor(atlas: TextureAtlas);
  }

  export class SkeletonJson {
    constructor(attachmentLoader: AtlasAttachmentLoader);
    scale: number;
    readSkeletonData(json: unknown): SkeletonData;
  }

  export interface Skin {
    name: string;
  }

  export interface Animation {
    name: string;
    duration: number;
  }

  export interface SkeletonData {
    name: string | null;
    width: number;
    height: number;
    animations: Animation[];
    skins: Skin[];
    findSkin(skinName: string): Skin | null;
    findAnimation(animationName: string): Animation | null;
  }

  export interface Bone {
    data: { name: string };
    x: number;
    y: number;
    worldX: number;
    worldY: number;
  }

  export class Skeleton {
    constructor(data: SkeletonData);
    data: SkeletonData;
    x: number;
    y: number;
    scaleX: number;
    scaleY: number;
    color: Color;
    bones: Bone[];
    setSkinByName(skinName: string): void;
    setSlotsToSetupPose(): void;
    setToSetupPose(): void;
    findBone(boneName: string): Bone | null;
    updateWorldTransform(): void;
    getBounds(offset: Vector2, size: Vector2, temp?: number[]): void;
  }

  export class AnimationStateData {
    constructor(skeletonData: SkeletonData);
    skeletonData: SkeletonData;
    defaultMix: number;
    setMix(fromName: string, toName: string, duration: number): void;
  }

  export interface EventData {
    name: string;
  }

  export interface Event {
    data: EventData;
    time: number;
    intValue: number;
    floatValue: number;
    stringValue: string;
  }

  export interface TrackEntry {
    animation: Animation;
    trackIndex: number;
    loop: boolean;
    timeScale: number;
    trackTime: number;
  }

  export interface AnimationStateListener2 {
    start?(entry: TrackEntry): void;
    interrupt?(entry: TrackEntry): void;
    end?(entry: TrackEntry): void;
    dispose?(entry: TrackEntry): void;
    complete?(entry: TrackEntry): void;
    event?(entry: TrackEntry, event: Event): void;
  }

  export class AnimationState {
    constructor(data: AnimationStateData);
    data: AnimationStateData;
    timeScale: number;
    setAnimation(trackIndex: number, animationName: string, loop: boolean): TrackEntry;
    addAnimation(trackIndex: number, animationName: string, loop: boolean, delay: number): TrackEntry;
    getCurrent(trackIndex: number): TrackEntry | null;
    addListener(listener: AnimationStateListener2): void;
    removeListener(listener: AnimationStateListener2): void;
    clearListeners(): void;
    update(delta: number): void;
    apply(skeleton: Skeleton): boolean;
  }

  export namespace webgl {
    export class Vector3 {
      constructor(x?: number, y?: number, z?: number);
      x: number;
      y: number;
      z: number;
      set(x: number, y: number, z: number): this;
    }

    export class OrthoCamera {
      constructor(viewportWidth: number, viewportHeight: number);
      position: Vector3;
      zoom: number;
      viewportWidth: number;
      viewportHeight: number;
      setViewport(viewportWidth: number, viewportHeight: number): void;
      update(): void;
    }

    export class AssetManager {
      constructor(context: WebGLRenderingContext, pathPrefix?: string);
      loadText(path: string): void;
      loadTextureAtlas(path: string): void;
      get(path: string): unknown;
      isLoadingComplete(): boolean;
      getLoaded(): number;
      getToLoad(): number;
      hasErrors(): boolean;
      getErrors(): Record<string, string>;
      dispose(): void;
    }

    export class SceneRenderer {
      constructor(canvas: HTMLCanvasElement, context: WebGLRenderingContext, twoColorTint?: boolean);
      camera: OrthoCamera;
      begin(): void;
      drawSkeleton(
        skeleton: Skeleton,
        premultipliedAlpha?: boolean,
        slotRangeStart?: number,
        slotRangeEnd?: number,
      ): void;
      end(): void;
      dispose(): void;
    }
  }
}
