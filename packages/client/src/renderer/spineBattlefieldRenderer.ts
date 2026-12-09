import {
  UNIT_SPECS,
  type ElevationType,
  type EntityModelId,
  type SimEntity,
  type SimSnapshot,
} from '@cs-pvp/sim';
import type { CameraViewport } from './camera';
import type { LoadedSpineRig } from './spineLoader';
import { SpineAssetLoader } from './spineLoader';

export interface SeActiveLogEntry {
  uid: number;
  modelId: EntityModelId;
  animation: string;
  eventName: string;
  stringValue: string;
  time: number;
}

interface SpineActor {
  uid: number;
  modelId: EntityModelId;
  skeleton: spine.Skeleton;
  state: spine.AnimationState;
  lastSimState: SimEntity['state'];
  lastAttackCycleSeq: number;
  lastAttackElevation?: ElevationType;
  lastManualAnimSeq: number;
  manualOverrideActive: boolean;
  laneY: number;
  timeScale: number;
}

interface CutinState {
  skeleton: spine.Skeleton;
  state: spine.AnimationState;
  centerOffsetX: number;
  centerOffsetY: number;
  scaleFactor: number;
  label: string;
  done: boolean;
}

const LOOPING_MANUAL_ANIMS = new Set([
  'ASTAND',
  'RUN',
  'DAMAGE_STUN',
  'PASSIVE_LOOP',
  'IDLE',
]);

function animForSimEntity(entity: SimEntity): { name: string; loop: boolean } {
  switch (entity.state) {
    case 'DEPLOYING':
      return { name: 'START', loop: false };
    case 'MOVING':
      return { name: 'RUN', loop: true };
    case 'ATTACKING':
      return {
        name: entity.attackElevation === 'air' ? 'ATTACK1_AIR' : 'ATTACK1',
        loop: false,
      };
    case 'IDLE':
      return { name: 'ASTAND', loop: true };
    case 'DYING':
      return { name: 'DAMAGE_DIE', loop: false };
  }
}

export class SpineBattlefieldRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGLRenderingContext;
  private readonly sceneRenderer: spine.webgl.SceneRenderer;
  public readonly loader: SpineAssetLoader;
  private readonly actors = new Map<number, SpineActor>();
  private cutin: CutinState | null = null;
  private onSeActive?: (entry: SeActiveLogEntry) => void;
  private onCutinComplete?: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
    });
    if (!gl) {
      throw new Error('Trình duyệt không hỗ trợ WebGL cho Spine 3.7.93');
    }
    this.gl = gl;
    this.sceneRenderer = new spine.webgl.SceneRenderer(canvas, gl);
    this.loader = new SpineAssetLoader(gl, '');
  }

  public getGl(): WebGLRenderingContext {
    return this.gl;
  }

  public getSceneRenderer(): spine.webgl.SceneRenderer {
    return this.sceneRenderer;
  }

  public setSeActiveListener(listener: (entry: SeActiveLogEntry) => void): void {
    this.onSeActive = listener;
  }

  public isCutinPlaying(): boolean {
    return this.cutin !== null && !this.cutin.done;
  }

  public getActiveCutinLabel(): string | null {
    return this.cutin && !this.cutin.done ? this.cutin.label : null;
  }

  public getMuzzleWorldPosition(
    uid: number,
    modelId: EntityModelId,
    elevation: ElevationType,
    fallbackX: number,
    fallbackLaneY: number,
    facing: 1 | -1,
  ): { x: number; y: number } {
    const actor = this.actors.get(uid);
    if (actor) {
      const boneName = modelId === 'karin_wong' ? 'fx_fire' : 'FX_glow';
      const bone = actor.skeleton.findBone(boneName);
      if (bone && Math.hypot(bone.worldX - fallbackX, bone.worldY - fallbackLaneY) > 40) {
        return { x: bone.worldX, y: bone.worldY };
      }
    }

    if (modelId === 'karin_wong_awakened') {
      return elevation === 'air'
        ? { x: fallbackX + facing * 126, y: fallbackLaneY + 244 }
        : { x: fallbackX + facing * 153, y: fallbackLaneY + 171 };
    }

    return elevation === 'air'
      ? { x: fallbackX + facing * 86, y: fallbackLaneY + 208 }
      : { x: fallbackX + facing * 102, y: fallbackLaneY + 171 };
  }

  public playCutin(rig: LoadedSpineRig, label: string, onComplete?: () => void): void {
    const skeleton = new spine.Skeleton(rig.skeletonData);
    skeleton.setToSetupPose();
    skeleton.x = 0;
    skeleton.y = 0;
    skeleton.scaleX = 1;
    skeleton.scaleY = 1;

    const state = new spine.AnimationState(rig.stateData);
    const animName = rig.animations.includes('BASE') ? 'BASE' : rig.animations[0] ?? 'IDLE';
    state.setAnimation(0, animName, false);
    state.update(0.35);
    state.apply(skeleton);
    skeleton.updateWorldTransform();

    const offset = new spine.Vector2();
    const size = new spine.Vector2();
    skeleton.getBounds(offset, size);

    skeleton.setToSetupPose();
    const playState = new spine.AnimationState(rig.stateData);
    playState.setAnimation(0, animName, false);

    const safeW = Number.isFinite(size.x) && size.x > 100 ? size.x : rig.skeletonData.width || 5120;
    const safeH = Number.isFinite(size.y) && size.y > 100 ? size.y : rig.skeletonData.height || 5120;
    const centerOffsetX = Number.isFinite(offset.x) ? offset.x + safeW * 0.5 : 0;
    const centerOffsetY = Number.isFinite(offset.y) ? offset.y + safeH * 0.5 : 0;

    this.onCutinComplete = onComplete;
    const cutinObj: CutinState = {
      skeleton,
      state: playState,
      centerOffsetX,
      centerOffsetY,
      scaleFactor: Math.min(760 / safeH, 1120 / safeW),
      label,
      done: false,
    };

    playState.addListener({
      complete: () => {
        cutinObj.done = true;
        this.cutin = null;
        this.onCutinComplete?.();
        this.onCutinComplete = undefined;
      },
    });

    this.cutin = cutinObj;
  }

  public resize(cssWidth: number, cssHeight: number, dpr: number): void {
    const pixelW = Math.max(1, Math.round(cssWidth * dpr));
    const pixelH = Math.max(1, Math.round(cssHeight * dpr));
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
    }
  }

  public render(cam: CameraViewport, snapshot: SimSnapshot, dt: number): void {
    this.syncActors(snapshot);

    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.gl.clearColor(0, 0, 0, 0);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);

    this.sceneRenderer.camera.setViewport(cam.worldWidth, cam.worldHeight);
    this.sceneRenderer.camera.position.x = cam.centerX;
    this.sceneRenderer.camera.position.y = cam.centerY;
    this.sceneRenderer.camera.zoom = 1;

    const entityByUid = new Map<number, SimEntity>();
    for (const entity of snapshot.entities) {
      entityByUid.set(entity.uid, entity);
    }

    // 2.5D Depth Sort: higher laneY (farther back) draws first
    const sortedActors = [...this.actors.values()].sort((a, b) => b.laneY - a.laneY);

    this.sceneRenderer.begin();

    for (const actor of sortedActors) {
      const entity = entityByUid.get(actor.uid);
      if (!entity) continue;

      const spec = UNIT_SPECS[entity.modelId];
      const animScale =
        !actor.manualOverrideActive && entity.state === 'DEPLOYING' ? actor.timeScale : 1;

      actor.state.update(dt * animScale);
      actor.state.apply(actor.skeleton);

      actor.skeleton.x = entity.x;
      actor.skeleton.y = entity.laneY;
      actor.skeleton.scaleX = entity.facing * spec.visualScale;
      actor.skeleton.scaleY = spec.visualScale;

      const fadeAlpha =
        entity.state === 'DYING'
          ? Math.max(0, 1 - Math.max(0, entity.stateTime - 3.5) / 0.5)
          : 1;
      actor.skeleton.color.a = fadeAlpha;

      actor.skeleton.updateWorldTransform();
      this.sceneRenderer.drawSkeleton(actor.skeleton, true);
    }

    if (this.cutin && !this.cutin.done) {
      const c = this.cutin;
      c.state.update(dt);
      c.state.apply(c.skeleton);
      const s = c.scaleFactor;
      c.skeleton.scaleX = s;
      c.skeleton.scaleY = s;
      c.skeleton.x = cam.centerX - c.centerOffsetX * s;
      c.skeleton.y = cam.centerY - c.centerOffsetY * s;
      c.skeleton.updateWorldTransform();
      this.sceneRenderer.drawSkeleton(c.skeleton, true);
    }

    this.sceneRenderer.end();
  }

  private syncActors(snapshot: SimSnapshot): void {
    const activeUids = new Set<number>();

    for (const entity of snapshot.entities) {
      activeUids.add(entity.uid);
      let actor = this.actors.get(entity.uid);

      if (!actor) {
        actor = this.createActor(entity);
        this.actors.set(entity.uid, actor);
      }

      actor.laneY = entity.laneY;

      if (entity.manualAnimSeq !== actor.lastManualAnimSeq && entity.manualAnim) {
        actor.lastManualAnimSeq = entity.manualAnimSeq;
        if (actor.skeleton.data.findAnimation(entity.manualAnim)) {
          actor.manualOverrideActive = true;
          const shouldLoop = LOOPING_MANUAL_ANIMS.has(entity.manualAnim);
          actor.state.setAnimation(0, entity.manualAnim, shouldLoop);
        }
      }

      const stateChanged = entity.state !== actor.lastSimState;
      const attackCycleChanged =
        entity.state === 'ATTACKING' &&
        (entity.attackCycleSeq !== actor.lastAttackCycleSeq ||
          entity.attackElevation !== actor.lastAttackElevation);

      if (stateChanged || attackCycleChanged) {
        actor.lastSimState = entity.state;
        actor.lastAttackCycleSeq = entity.attackCycleSeq;
        actor.lastAttackElevation = entity.attackElevation;
        actor.manualOverrideActive = false;

        const target = animForSimEntity(entity);
        if (actor.skeleton.data.findAnimation(target.name)) {
          actor.state.setAnimation(0, target.name, target.loop);
        }
      }
    }

    for (const uid of this.actors.keys()) {
      if (!activeUids.has(uid)) {
        this.actors.delete(uid);
      }
    }
  }

  private createActor(entity: SimEntity): SpineActor {
    const rig = this.loader.getCombatRig(entity.modelId);
    const spec = UNIT_SPECS[entity.modelId];

    const skeleton = new spine.Skeleton(rig.skeletonData);
    skeleton.setToSetupPose();

    const state = new spine.AnimationState(rig.stateData);
    const initial = animForSimEntity(entity);
    if (skeleton.data.findAnimation(initial.name)) {
      state.setAnimation(0, initial.name, initial.loop);
    } else if (rig.animations[0]) {
      state.setAnimation(0, rig.animations[0], true);
    }

    const actor: SpineActor = {
      uid: entity.uid,
      modelId: entity.modelId,
      skeleton,
      state,
      lastSimState: entity.state,
      lastAttackCycleSeq: entity.attackCycleSeq,
      lastAttackElevation: entity.attackElevation,
      lastManualAnimSeq: entity.manualAnimSeq,
      manualOverrideActive: false,
      laneY: entity.laneY,
      timeScale: spec.deployTimeScale,
    };

    state.addListener({
      event: (entry, event) => {
        if (event.data.name === 'SE_ACTIVE') {
          this.onSeActive?.({
            uid: actor.uid,
            modelId: actor.modelId,
            animation: entry.animation.name,
            eventName: event.data.name,
            stringValue: event.stringValue || '',
            time: event.time,
          });
        }
      },
      complete: () => {
        if (actor.manualOverrideActive) {
          actor.manualOverrideActive = false;
          const fallback = animForSimEntity({
            ...entity,
            state: actor.lastSimState,
            attackElevation: actor.lastAttackElevation,
          });
          const nextName = fallback.name === 'START' ? 'ASTAND' : fallback.name;
          const nextLoop = nextName === 'DAMAGE_DIE' ? false : true;
          if (actor.skeleton.data.findAnimation(nextName)) {
            actor.state.setAnimation(0, nextName, nextLoop);
          }
        }
      },
    });

    return actor;
  }

  public dispose(): void {
    this.actors.clear();
    this.sceneRenderer.dispose();
    this.loader.dispose();
  }
}
