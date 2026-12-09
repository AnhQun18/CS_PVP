import type { PlayableUnitId } from '@cs-pvp/sim';
import type { ManifestUnitEntry, UnitsManifest } from '../types/manifest';
import { stripRootTranslate, waitForAssetManager } from './spineLoader';

const FBO_WIDTH = 512;
const FBO_HEIGHT = 512;
const CARD_WIDTH = 256;
const CARD_HEIGHT = 340;

interface FramingTarget {
  centerX: number;
  centerY: number;
  viewHeight: number;
}

function findPortraitFraming(unitId: PlayableUnitId, skeleton: spine.Skeleton): FramingTarget {
  skeleton.updateWorldTransform();

  const offset = new spine.Vector2();
  const size = new spine.Vector2();
  skeleton.getBounds(offset, size);

  if (unitId === 'karin_wong') {
    const face = skeleton.findBone('face');
    const upperBody = skeleton.findBone('upper_body');
    if (face) {
      return {
        centerX: face.worldX + 20,
        centerY: upperBody ? (face.worldY * 0.65 + upperBody.worldY * 0.35) : face.worldY - 220,
        viewHeight: 1480,
      };
    }
  }

  if (unitId === 'karin_wong_awakened') {
    const face = skeleton.findBone('face_13') ?? skeleton.findBone('bone6');
    const chest = skeleton.findBone('bone4') ?? skeleton.findBone('bone2');
    if (face) {
      return {
        centerX: face.worldX + 55,
        centerY: chest ? (face.worldY * 0.72 + chest.worldY * 0.28) - 80 : face.worldY - 240,
        viewHeight: 1620,
      };
    }
  }

  const safeW = Number.isFinite(size.x) && size.x > 10 ? size.x : 1800;
  const safeH = Number.isFinite(size.y) && size.y > 10 ? size.y : 2400;
  const viewHeight = Math.max(900, safeH * 0.42);
  return {
    centerX: offset.x + safeW * 0.5,
    centerY: offset.y + safeH * 0.76,
    viewHeight,
  };
}

function drawCardBackdrop(
  ctx: CanvasRenderingContext2D,
  unit: ManifestUnitEntry,
  width: number,
  height: number,
): void {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  if (unit.rarity === 'ASSR') {
    grad.addColorStop(0, '#182436');
    grad.addColorStop(0.55, '#121a28');
    grad.addColorStop(1, '#261722');
  } else {
    grad.addColorStop(0, '#162231');
    grad.addColorStop(0.6, '#101824');
    grad.addColorStop(1, '#1a2433');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle angled tactical light slash
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = unit.rarity === 'ASSR' ? '#e67e6e' : '#52b9e8';
  ctx.beginPath();
  ctx.moveTo(width * 0.15, 0);
  ctx.lineTo(width * 0.42, 0);
  ctx.lineTo(width * 0.12, height);
  ctx.lineTo(-width * 0.1, height);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function renderPortraitFromFbo(
  gl: WebGLRenderingContext,
  renderer: spine.webgl.SceneRenderer,
  fbo: WebGLFramebuffer,
  unit: ManifestUnitEntry,
  skeleton: spine.Skeleton,
  state: spine.AnimationState,
): string {
  const prevViewport = gl.getParameter(gl.VIEWPORT) as Int32Array;
  const prevCameraX = renderer.camera.position.x;
  const prevCameraY = renderer.camera.position.y;
  const prevCameraZoom = renderer.camera.zoom;
  const prevViewportW = renderer.camera.viewportWidth;
  const prevViewportH = renderer.camera.viewportHeight;

  if (unit.assets.illust?.animations.IDLE !== undefined) {
    state.setAnimation(0, 'IDLE', false);
  }
  state.update(0);
  state.apply(skeleton);
  skeleton.x = 0;
  skeleton.y = 0;
  skeleton.scaleX = 1;
  skeleton.scaleY = 1;
  skeleton.updateWorldTransform();

  const framing = findPortraitFraming(unit.id, skeleton);
  const viewWidth = framing.viewHeight * (FBO_WIDTH / FBO_HEIGHT);

  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.viewport(0, 0, FBO_WIDTH, FBO_HEIGHT);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);

  renderer.camera.setViewport(viewWidth, framing.viewHeight);
  renderer.camera.position.x = framing.centerX;
  renderer.camera.position.y = framing.centerY;
  renderer.camera.zoom = 1;

  renderer.begin();
  renderer.drawSkeleton(skeleton, true);
  renderer.end();

  const pixels = new Uint8Array(FBO_WIDTH * FBO_HEIGHT * 4);
  gl.readPixels(0, 0, FBO_WIDTH, FBO_HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

  // Restore main framebuffer and camera
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(prevViewport[0] ?? 0, prevViewport[1] ?? 0, prevViewport[2] ?? FBO_WIDTH, prevViewport[3] ?? FBO_HEIGHT);
  renderer.camera.setViewport(prevViewportW, prevViewportH);
  renderer.camera.position.x = prevCameraX;
  renderer.camera.position.y = prevCameraY;
  renderer.camera.zoom = prevCameraZoom;
  renderer.camera.update();

  // Un-premultiply and flip Y onto a staging 2D canvas
  const stagingCanvas = document.createElement('canvas');
  stagingCanvas.width = FBO_WIDTH;
  stagingCanvas.height = FBO_HEIGHT;
  const stagingCtx = stagingCanvas.getContext('2d');
  if (!stagingCtx) {
    throw new Error('Không tạo được 2D context để xuất portrait');
  }

  const imageData = stagingCtx.createImageData(FBO_WIDTH, FBO_HEIGHT);
  const out = imageData.data;
  for (let y = 0; y < FBO_HEIGHT; y++) {
    const srcRow = (FBO_HEIGHT - 1 - y) * FBO_WIDTH * 4;
    const dstRow = y * FBO_WIDTH * 4;
    for (let x = 0; x < FBO_WIDTH; x++) {
      const si = srcRow + x * 4;
      const di = dstRow + x * 4;
      let r = pixels[si] ?? 0;
      let g = pixels[si + 1] ?? 0;
      let b = pixels[si + 2] ?? 0;
      let a = pixels[si + 3] ?? 0;

      if (a > 0) {
        r = Math.min(255, Math.round((r * 255) / a));
        g = Math.min(255, Math.round((g * 255) / a));
        b = Math.min(255, Math.round((b * 255) / a));
      } else if (r > 0 || g > 0 || b > 0) {
        a = Math.min(255, Math.max(r, g, b));
      }

      out[di] = r;
      out[di + 1] = g;
      out[di + 2] = b;
      out[di + 3] = a;
    }
  }
  stagingCtx.putImageData(imageData, 0, 0);

  const cardCanvas = document.createElement('canvas');
  cardCanvas.width = CARD_WIDTH;
  cardCanvas.height = CARD_HEIGHT;
  const cardCtx = cardCanvas.getContext('2d');
  if (!cardCtx) {
    throw new Error('Không tạo được card canvas 2D');
  }

  drawCardBackdrop(cardCtx, unit, CARD_WIDTH, CARD_HEIGHT);
  cardCtx.imageSmoothingEnabled = true;
  cardCtx.imageSmoothingQuality = 'high';
  const srcWidth = Math.round(FBO_HEIGHT * (CARD_WIDTH / CARD_HEIGHT));
  const srcX = Math.round((FBO_WIDTH - srcWidth) * 0.5);
  cardCtx.drawImage(
    stagingCanvas,
    srcX,
    0,
    srcWidth,
    FBO_HEIGHT,
    0,
    0,
    CARD_WIDTH,
    CARD_HEIGHT,
  );

  return cardCanvas.toDataURL('image/png');
}

export async function bakeUnitPortraits(
  gl: WebGLRenderingContext,
  renderer: spine.webgl.SceneRenderer,
  manifest: UnitsManifest,
  baseUrl = '',
): Promise<Record<PlayableUnitId, string>> {
  const tempAssetManager = new spine.webgl.AssetManager(gl, baseUrl);
  const fbo = gl.createFramebuffer();
  const tex = gl.createTexture();

  if (!fbo || !tex) {
    if (fbo) gl.deleteFramebuffer(fbo);
    if (tex) gl.deleteTexture(tex);
    tempAssetManager.dispose();
    throw new Error('Không khởi tạo được FBO để render card portrait');
  }

  try {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, FBO_WIDTH, FBO_HEIGHT, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`Framebuffer không hoàn chỉnh (status=${status})`);
    }

    const unitsWithIllust = manifest.units.filter((u) => u.assets.illust);
    for (const unit of unitsWithIllust) {
      const illust = unit.assets.illust!;
      tempAssetManager.loadText(illust.json);
      tempAssetManager.loadTextureAtlas(illust.atlas);
    }

    await waitForAssetManager(tempAssetManager, 'illust-portraits');

    const result = {} as Record<PlayableUnitId, string>;

    for (const unit of unitsWithIllust) {
      const illust = unit.assets.illust!;
      const atlas = tempAssetManager.get(illust.atlas) as spine.TextureAtlas;
      const rawJson = tempAssetManager.get(illust.json) as string | Record<string, unknown>;
      const parsed =
        typeof rawJson === 'string'
          ? (JSON.parse(rawJson) as Record<string, unknown>)
          : structuredClone(rawJson);

      stripRootTranslate(parsed);

      const atlasLoader = new spine.AtlasAttachmentLoader(atlas);
      const skeletonJson = new spine.SkeletonJson(atlasLoader);
      const skeletonData = skeletonJson.readSkeletonData(parsed);
      const skeleton = new spine.Skeleton(skeletonData);

      const preferredSkin = illust.preferredCardSkin || 'default';
      if (skeletonData.findSkin(preferredSkin)) {
        skeleton.setSkinByName(preferredSkin);
        skeleton.setSlotsToSetupPose();
      }

      const stateData = new spine.AnimationStateData(skeletonData);
      const state = new spine.AnimationState(stateData);

      result[unit.id] = renderPortraitFromFbo(gl, renderer, fbo, unit, skeleton, state);
    }

    return result;
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    tempAssetManager.dispose();
  }
}
