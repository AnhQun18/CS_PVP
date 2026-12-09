export interface CameraViewport {
  cssWidth: number;
  cssHeight: number;
  arenaWidth: number;
  arenaHeight: number;
  scale: number;
  centerX: number;
  centerY: number;
  worldWidth: number;
  worldHeight: number;
}

export function computeCameraViewport(
  cssWidth: number,
  cssHeight: number,
  arenaWidth: number,
  arenaHeight: number,
): CameraViewport {
  const safeW = Math.max(1, cssWidth);
  const safeH = Math.max(1, cssHeight);
  const scale = Math.min(safeW / arenaWidth, safeH / arenaHeight);
  return {
    cssWidth: safeW,
    cssHeight: safeH,
    arenaWidth,
    arenaHeight,
    scale,
    centerX: arenaWidth * 0.5,
    centerY: arenaHeight * 0.5,
    worldWidth: safeW / scale,
    worldHeight: safeH / scale,
  };
}

export function worldToCss(
  cam: CameraViewport,
  wx: number,
  wy: number,
): { x: number; y: number } {
  return {
    x: (wx - cam.centerX) * cam.scale + cam.cssWidth * 0.5,
    y: cam.cssHeight * 0.5 - (wy - cam.centerY) * cam.scale,
  };
}

export function cssToWorld(
  cam: CameraViewport,
  sx: number,
  sy: number,
): { x: number; y: number } {
  return {
    x: (sx - cam.cssWidth * 0.5) / cam.scale + cam.centerX,
    y: (cam.cssHeight * 0.5 - sy) / cam.scale + cam.centerY,
  };
}
