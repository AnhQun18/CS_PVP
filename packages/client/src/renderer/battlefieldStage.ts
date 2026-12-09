import {
  UNIT_SPECS,
  type ArenaConfig,
  type PlayableUnitId,
  type SimEntity,
  type SimSnapshot,
  type TeamId,
} from '@cs-pvp/sim';
import { worldToCss, type CameraViewport } from './camera';

export interface DeployPreviewState {
  active: boolean;
  unitId: PlayableUnitId | null;
  team: TeamId;
  worldX: number;
  laneY: number;
  clampedLaneY: number;
  valid: boolean;
  affordable: boolean;
}

interface ShockwaveFx {
  x: number;
  laneY: number;
  team: TeamId;
  isSummon: boolean;
  age: number;
  duration: number;
}

const STATE_LABELS: Record<SimEntity['state'], string> = {
  DEPLOYING: 'Đang đáp',
  MOVING: 'Tiến quân',
  IDLE: 'Sẵn sàng',
  DYING: 'Rút lui',
};

export class BattlefieldStage {
  private readonly stageCanvas: HTMLCanvasElement;
  private readonly overlayCanvas: HTMLCanvasElement;
  private readonly stageCtx: CanvasRenderingContext2D;
  private readonly overlayCtx: CanvasRenderingContext2D;
  private readonly shockwaves: ShockwaveFx[] = [];
  private cssWidth = 1280;
  private cssHeight = 720;
  private dpr = 1;

  constructor(stageCanvas: HTMLCanvasElement, overlayCanvas: HTMLCanvasElement) {
    this.stageCanvas = stageCanvas;
    this.overlayCanvas = overlayCanvas;
    const sCtx = stageCanvas.getContext('2d');
    const oCtx = overlayCanvas.getContext('2d');
    if (!sCtx || !oCtx) {
      throw new Error('Không khởi tạo được Canvas 2D cho chiến trường');
    }
    this.stageCtx = sCtx;
    this.overlayCtx = oCtx;
  }

  public resize(cssWidth: number, cssHeight: number, dpr: number): void {
    this.cssWidth = Math.max(1, cssWidth);
    this.cssHeight = Math.max(1, cssHeight);
    this.dpr = dpr;

    const pixelW = Math.max(1, Math.round(this.cssWidth * this.dpr));
    const pixelH = Math.max(1, Math.round(this.cssHeight * this.dpr));

    if (this.stageCanvas.width !== pixelW || this.stageCanvas.height !== pixelH) {
      this.stageCanvas.width = pixelW;
      this.stageCanvas.height = pixelH;
    }
    if (this.overlayCanvas.width !== pixelW || this.overlayCanvas.height !== pixelH) {
      this.overlayCanvas.width = pixelW;
      this.overlayCanvas.height = pixelH;
    }
  }

  public triggerShockwave(x: number, laneY: number, team: TeamId, isSummon: boolean): void {
    this.shockwaves.push({
      x,
      laneY,
      team,
      isSummon,
      age: 0,
      duration: isSummon ? 0.55 : 0.72,
    });
  }

  public updateEffects(dt: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const fx = this.shockwaves[i]!;
      fx.age += dt;
      if (fx.age >= fx.duration) {
        this.shockwaves.splice(i, 1);
      }
    }
  }

  public renderStage(
    cam: CameraViewport,
    snapshot: SimSnapshot,
    config: ArenaConfig,
    preview: DeployPreviewState,
    cutinActive: boolean,
  ): void {
    const ctx = this.stageCtx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssWidth, this.cssHeight);

    this.drawSkyAndSkyline(ctx, cam, config, snapshot.elapsedSec);
    this.drawShips(ctx, cam, config, snapshot.elapsedSec);
    this.drawHighwayDeck(ctx, cam, config);
    this.drawDeployZones(ctx, cam, snapshot, preview);
    this.drawShadowsAndShockwaves(ctx, cam, snapshot);

    if (cutinActive) {
      ctx.fillStyle = 'rgba(7, 11, 18, 0.58)';
      ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);
    }

    ctx.restore();
  }

  public renderOverlay(
    cam: CameraViewport,
    snapshot: SimSnapshot,
    preview: DeployPreviewState,
    selectedUid: number | null,
    cutinTitle: string | null,
  ): void {
    const ctx = this.overlayCtx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssWidth, this.cssHeight);

    if (preview.active && preview.unitId) {
      this.drawDropReticle(ctx, cam, snapshot, preview);
    }

    for (const entity of snapshot.entities) {
      if (entity.state === 'DYING') continue;
      this.drawEntityMarker(ctx, cam, entity, entity.uid === selectedUid);
    }

    if (cutinTitle) {
      ctx.save();
      ctx.font = '700 13px "Chakra Petch", sans-serif';
      ctx.letterSpacing = '0.14em';
      ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
      ctx.textAlign = 'center';
      ctx.fillText(`SKILL CUT-IN · ${cutinTitle.toUpperCase()}`, this.cssWidth * 0.5, 76);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawSkyAndSkyline(
    ctx: CanvasRenderingContext2D,
    cam: CameraViewport,
    config: ArenaConfig,
    elapsedSec: number,
  ): void {
    const horizonPt = worldToCss(cam, config.width * 0.5, config.laneYMax + 15);
    const horizonY = horizonPt.y;

    // Twilight tactical sky (steel slate -> horizon cyan-amber glow)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 80);
    skyGrad.addColorStop(0, '#09111c');
    skyGrad.addColorStop(0.55, '#132236');
    skyGrad.addColorStop(0.86, '#1f354d');
    skyGrad.addColorStop(1, '#263a4c');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);

    // Distant dimensional sun/haze glow at horizon
    const hazeGrad = ctx.createRadialGradient(
      this.cssWidth * 0.5,
      horizonY,
      20,
      this.cssWidth * 0.5,
      horizonY,
      this.cssWidth * 0.52,
    );
    hazeGrad.addColorStop(0, 'rgba(86, 178, 224, 0.20)');
    hazeGrad.addColorStop(0.55, 'rgba(214, 134, 88, 0.08)');
    hazeGrad.addColorStop(1, 'rgba(12, 20, 32, 0)');
    ctx.fillStyle = hazeGrad;
    ctx.fillRect(0, 0, this.cssWidth, horizonY + 120);

    // Distant skyscraper skyline silhouette
    const buildingHeights = [
      0.16, 0.24, 0.14, 0.31, 0.21, 0.37, 0.18, 0.28, 0.15, 0.33, 0.22, 0.27, 0.19, 0.35, 0.17,
      0.26, 0.23, 0.30, 0.15, 0.24, 0.18, 0.29, 0.20, 0.14,
    ];
    const colW = this.cssWidth / buildingHeights.length;
    ctx.fillStyle = '#0f1b2b';
    for (let i = 0; i < buildingHeights.length; i++) {
      const h = (buildingHeights[i] ?? 0.2) * (horizonY * 0.72);
      const bx = i * colW - 1;
      const by = horizonY - h;
      ctx.fillRect(bx, by, colW + 2, h + 18);

      // Sparse warm office lights
      ctx.fillStyle = i % 3 === 0 ? 'rgba(148, 210, 240, 0.16)' : 'rgba(244, 185, 118, 0.12)';
      const rows = Math.floor(h / 18);
      for (let r = 1; r < rows; r += 2) {
        if ((i + r) % 3 === 0) {
          ctx.fillRect(bx + colW * 0.24, by + r * 14, colW * 0.18, 4);
          ctx.fillRect(bx + colW * 0.56, by + r * 14, colW * 0.18, 4);
        }
      }
      ctx.fillStyle = '#0f1b2b';
    }

    // Overpass suspension bridge towers & cables in mid-ground
    const leftTower = worldToCss(cam, 480, config.laneYMax);
    const rightTower = worldToCss(cam, 1320, config.laneYMax);
    const towerTopY = horizonY - 195 * cam.scale;
    ctx.strokeStyle = 'rgba(140, 174, 206, 0.24)';
    ctx.lineWidth = Math.max(2, 5 * cam.scale);
    for (const tx of [leftTower.x, rightTower.x]) {
      ctx.beginPath();
      ctx.moveTo(tx - 10 * cam.scale, horizonY + 4);
      ctx.lineTo(tx - 4 * cam.scale, towerTopY);
      ctx.lineTo(tx + 4 * cam.scale, towerTopY);
      ctx.lineTo(tx + 10 * cam.scale, horizonY + 4);
      ctx.stroke();
    }

    // Catenary bridge cable
    ctx.lineWidth = Math.max(1, 2 * cam.scale);
    ctx.strokeStyle = 'rgba(148, 196, 232, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, horizonY - 45 * cam.scale);
    ctx.quadraticCurveTo(leftTower.x * 0.5, horizonY - 15 * cam.scale, leftTower.x, towerTopY);
    ctx.quadraticCurveTo(
      (leftTower.x + rightTower.x) * 0.5,
      horizonY - 40 * cam.scale,
      rightTower.x,
      towerTopY,
    );
    ctx.quadraticCurveTo(
      (rightTower.x + this.cssWidth) * 0.5,
      horizonY - 15 * cam.scale,
      this.cssWidth,
      horizonY - 45 * cam.scale,
    );
    ctx.stroke();

    // Subtle atmospheric rift pulse
    const shimmer = 0.05 + 0.03 * Math.sin(elapsedSec * 1.4);
    ctx.fillStyle = `rgba(110, 198, 240, ${shimmer.toFixed(3)})`;
    ctx.fillRect(0, horizonY - 2, this.cssWidth, 4);
  }

  private drawShips(
    ctx: CanvasRenderingContext2D,
    cam: CameraViewport,
    config: ArenaConfig,
    elapsedSec: number,
  ): void {
    const hover = Math.sin(elapsedSec * 1.8) * 4;
    this.drawCruiser(ctx, cam, config.allyShipX, config.laneYMax + 145 + hover, 1, 'blue');
    this.drawCruiser(ctx, cam, config.enemyShipX, config.laneYMax + 145 - hover, -1, 'red');
  }

  private drawCruiser(
    ctx: CanvasRenderingContext2D,
    cam: CameraViewport,
    worldX: number,
    worldY: number,
    facing: 1 | -1,
    team: TeamId,
  ): void {
    const pt = worldToCss(cam, worldX, worldY);
    const s = cam.scale;
    const isBlue = team === 'blue';
    const hullMain = isBlue ? '#1c2f47' : '#322029';
    const hullTrim = isBlue ? '#38bdf8' : '#f97316';
    const hullDeck = isBlue ? '#284364' : '#4a2b36';

    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.scale(facing * s, s);

    // Thruster glow
    const glowGrad = ctx.createRadialGradient(-108, 12, 4, -108, 12, 54);
    glowGrad.addColorStop(0, isBlue ? 'rgba(56, 189, 248, 0.72)' : 'rgba(249, 115, 22, 0.72)');
    glowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.arc(-108, 12, 54, 0, Math.PI * 2);
    ctx.fill();

    // Main Cruiser Hull
    ctx.fillStyle = hullMain;
    ctx.beginPath();
    ctx.moveTo(-115, -18);
    ctx.lineTo(52, -26);
    ctx.lineTo(126, 4);
    ctx.lineTo(95, 32);
    ctx.lineTo(-95, 32);
    ctx.lineTo(-118, 8);
    ctx.closePath();
    ctx.fill();

    // Upper Command Bridge
    ctx.fillStyle = hullDeck;
    ctx.beginPath();
    ctx.moveTo(-64, -22);
    ctx.lineTo(-34, -56);
    ctx.lineTo(24, -56);
    ctx.lineTo(48, -22);
    ctx.closePath();
    ctx.fill();

    // Tactical Accent Stripe & Bridge Visor
    ctx.fillStyle = hullTrim;
    ctx.fillRect(-75, 4, 178, 5);
    ctx.fillRect(-20, -45, 44, 7);

    // Outline
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();

    // Compact Ship Label cleanly above the highway guardrail
    const labelPt = worldToCss(cam, worldX, worldY - 62);
    ctx.save();
    ctx.font = '600 11px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = isBlue ? 'rgba(125, 211, 252, 0.86)' : 'rgba(253, 186, 116, 0.86)';
    ctx.fillText(isBlue ? 'TÀU PHE XANH' : 'TÀU PHE ĐỎ', labelPt.x, labelPt.y);
    ctx.restore();
  }

  private drawHighwayDeck(
    ctx: CanvasRenderingContext2D,
    cam: CameraViewport,
    config: ArenaConfig,
  ): void {
    const topLeft = worldToCss(cam, 0, config.laneYMax + 26);
    const botRight = worldToCss(cam, config.width, config.laneYMin - 26);

    const deckTop = topLeft.y;
    const deckBottom = botRight.y;
    const deckHeight = deckBottom - deckTop;

    // Under-deck highway apron & structural slab
    const apronGrad = ctx.createLinearGradient(0, deckBottom, 0, this.cssHeight);
    apronGrad.addColorStop(0, '#131a24');
    apronGrad.addColorStop(0.2, '#0b1018');
    apronGrad.addColorStop(1, '#070a10');
    ctx.fillStyle = apronGrad;
    ctx.fillRect(0, deckBottom, this.cssWidth, this.cssHeight - deckBottom);

    // Asphalt highway road surface
    const roadGrad = ctx.createLinearGradient(0, deckTop, 0, deckBottom);
    roadGrad.addColorStop(0, '#202b38');
    roadGrad.addColorStop(0.5, '#273444');
    roadGrad.addColorStop(1, '#1b2430');
    ctx.fillStyle = roadGrad;
    ctx.fillRect(0, deckTop, this.cssWidth, deckHeight);

    // Back guardrail & curb
    ctx.fillStyle = '#364659';
    ctx.fillRect(0, deckTop - 8 * cam.scale, this.cssWidth, 9 * cam.scale);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.16)';
    ctx.fillRect(0, deckTop - 8 * cam.scale, this.cssWidth, 2);

    // Highway center lane dashed markings
    const midLaneY = worldToCss(cam, 0, (config.laneYMin + config.laneYMax) * 0.5).y;
    ctx.save();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.lineWidth = Math.max(1.5, 3 * cam.scale);
    ctx.setLineDash([28 * cam.scale, 22 * cam.scale]);
    ctx.beginPath();
    ctx.moveTo(0, midLaneY);
    ctx.lineTo(this.cssWidth, midLaneY);
    ctx.stroke();
    ctx.restore();

    // Front highway edge barrier
    ctx.fillStyle = '#2d3b4d';
    ctx.fillRect(0, deckBottom - 6 * cam.scale, this.cssWidth, 10 * cam.scale);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.fillRect(0, deckBottom - 6 * cam.scale, this.cssWidth, 2.5);
  }

  private drawDeployZones(
    ctx: CanvasRenderingContext2D,
    cam: CameraViewport,
    snapshot: SimSnapshot,
    preview: DeployPreviewState,
  ): void {
    const blueZone = snapshot.deployZones.blue;
    const redZone = snapshot.deployZones.red;

    this.drawSingleTeamZone(
      ctx,
      cam,
      blueZone,
      'blue',
      preview.active && preview.team === 'blue',
    );
    this.drawSingleTeamZone(
      ctx,
      cam,
      redZone,
      'red',
      preview.active && preview.team === 'red',
    );
  }

  private drawSingleTeamZone(
    ctx: CanvasRenderingContext2D,
    cam: CameraViewport,
    zone: { minX: number; maxX: number; laneYMin: number; laneYMax: number },
    team: TeamId,
    isEmphasized: boolean,
  ): void {
    const topLeft = worldToCss(cam, zone.minX, zone.laneYMax);
    const botRight = worldToCss(cam, zone.maxX, zone.laneYMin);
    const x = topLeft.x;
    const y = topLeft.y;
    const w = Math.max(0, botRight.x - topLeft.x);
    const h = Math.max(0, botRight.y - topLeft.y);

    const rgb = team === 'blue' ? '56, 189, 248' : '249, 115, 22';
    const fillAlpha = isEmphasized ? 0.16 : 0.04;
    const borderAlpha = isEmphasized ? 0.78 : 0.24;

    ctx.save();
    ctx.fillStyle = `rgba(${rgb}, ${fillAlpha})`;
    ctx.fillRect(x, y, w, h);

    ctx.strokeStyle = `rgba(${rgb}, ${borderAlpha})`;
    ctx.lineWidth = isEmphasized ? 2 : 1;
    ctx.strokeRect(x, y, w, h);

    // Highlight forward deployment boundary edge
    const frontierX = team === 'blue' ? botRight.x : topLeft.x;
    ctx.strokeStyle = `rgba(${rgb}, ${isEmphasized ? 0.95 : 0.42})`;
    ctx.lineWidth = isEmphasized ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(frontierX, y - 6);
    ctx.lineTo(frontierX, y + h + 6);
    ctx.stroke();

    if (isEmphasized) {
      ctx.font = '700 11px "Chakra Petch", sans-serif';
      ctx.fillStyle = `rgba(${rgb}, 0.96)`;
      ctx.textAlign = team === 'blue' ? 'right' : 'left';
      const label = team === 'blue' ? 'VÙNG THẢ QUÂN XANH ▸' : '◂ VÙNG THẢ QUÂN ĐỎ';
      ctx.fillText(label, frontierX + (team === 'blue' ? -8 : 8), y - 10);
    }

    ctx.restore();
  }

  private drawShadowsAndShockwaves(
    ctx: CanvasRenderingContext2D,
    cam: CameraViewport,
    snapshot: SimSnapshot,
  ): void {
    // Ground contact shadows + team foot rings
    for (const entity of snapshot.entities) {
      const pt = worldToCss(cam, entity.x, entity.laneY);
      const fade =
        entity.state === 'DYING'
          ? Math.max(0, 1 - Math.max(0, entity.stateTime - 3.5) / 0.5)
          : 1;
      const rx = (entity.isSummon ? 38 : 48) * cam.scale;
      const ry = (entity.isSummon ? 12 : 14) * cam.scale;

      ctx.save();
      ctx.globalAlpha = fade;

      // Ground shadow
      ctx.fillStyle = 'rgba(4, 8, 14, 0.55)';
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Team ring
      ctx.strokeStyle =
        entity.team === 'blue' ? 'rgba(56, 189, 248, 0.65)' : 'rgba(249, 115, 22, 0.65)';
      ctx.lineWidth = Math.max(1.5, 2.2 * cam.scale);
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, rx * 0.92, ry * 0.85, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Deploy shockwave rings
    for (const fx of this.shockwaves) {
      const t = Math.min(1, fx.age / fx.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      const pt = worldToCss(cam, fx.x, fx.laneY);
      const maxRx = (fx.isSummon ? 88 : 118) * cam.scale;
      const rx = (18 + maxRx * ease);
      const ry = rx * 0.3;
      const alpha = (1 - t) * 0.85;
      const color = fx.team === 'blue' ? `rgba(56, 189, 248, ${alpha})` : `rgba(251, 146, 60, ${alpha})`;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, (1 - t) * 4.5 * cam.scale);
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawDropReticle(
    ctx: CanvasRenderingContext2D,
    cam: CameraViewport,
    snapshot: SimSnapshot,
    preview: DeployPreviewState,
  ): void {
    const unitId = preview.unitId!;
    const spec = UNIT_SPECS[unitId];
    const facing = preview.team === 'blue' ? 1 : -1;
    const pt = worldToCss(cam, preview.worldX, preview.clampedLaneY);
    const isOk = preview.valid && preview.affordable;
    const color = isOk
      ? preview.team === 'blue'
        ? '#38bdf8'
        : '#fb923c'
      : '#ef4444';

    ctx.save();

    // Vertical drop beam
    const beamGrad = ctx.createLinearGradient(pt.x, pt.y - 240 * cam.scale, pt.x, pt.y);
    beamGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    beamGrad.addColorStop(1, isOk ? `${color}44` : 'rgba(239, 68, 68, 0.25)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(pt.x - 24 * cam.scale, pt.y - 240 * cam.scale, 48 * cam.scale, 240 * cam.scale);

    // Reticle ring
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, 48 * cam.scale, 15 * cam.scale, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Crosshair lines
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pt.x - 62 * cam.scale, pt.y);
    ctx.lineTo(pt.x - 20 * cam.scale, pt.y);
    ctx.moveTo(pt.x + 20 * cam.scale, pt.y);
    ctx.lineTo(pt.x + 62 * cam.scale, pt.y);
    ctx.stroke();

    // Summon ghost preview when autoSummon is active
    if (snapshot.options.autoSummon && spec.summonId && spec.summonOffsetX) {
      const summonWorldX = Math.max(
        180,
        Math.min(1620, preview.worldX + facing * spec.summonOffsetX),
      );
      const summonPt = worldToCss(cam, summonWorldX, preview.clampedLaneY);
      const summonSpec = UNIT_SPECS[spec.summonId];

      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = isOk ? `${color}cc` : 'rgba(239, 68, 68, 0.5)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(summonPt.x, summonPt.y, 38 * cam.scale, 12 * cam.scale, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(summonPt.x, summonPt.y);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.font = '600 11px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = isOk ? '#e2e8f0' : '#fca5a5';
      ctx.fillText(`+ ${summonSpec.shortName}`, summonPt.x, summonPt.y - 16 * cam.scale);
      ctx.restore();
    }

    // Status pill above reticle
    const badgeText = !preview.valid
      ? 'Ngoài vùng thả'
      : !preview.affordable
        ? `Thiếu DP (${spec.deployCost} DP)`
        : `Thả ${spec.shortName} · ${spec.deployCost} DP`;
    ctx.font = '600 12px "Chakra Petch", sans-serif';
    const textW = ctx.measureText(badgeText).width;
    const boxW = textW + 20;
    const boxH = 24;
    const boxX = pt.x - boxW * 0.5;
    const boxY = pt.y - 48 * cam.scale - boxH;

    ctx.fillStyle = 'rgba(10, 16, 26, 0.88)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, pt.x, boxY + boxH * 0.5);

    ctx.restore();
  }

  private drawEntityMarker(
    ctx: CanvasRenderingContext2D,
    cam: CameraViewport,
    entity: SimEntity,
    isSelected: boolean,
  ): void {
    const spec = UNIT_SPECS[entity.modelId];
    const pt = worldToCss(cam, entity.x, entity.laneY);

    ctx.save();

    if (isSelected) {
      const rx = 56 * cam.scale;
      const ry = 18 * cam.scale;
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Compact tactical nameplate below foot ring
    const label = `${spec.shortName} · ${STATE_LABELS[entity.state]}`;
    ctx.font = '600 10.5px "Inter", sans-serif';
    const textW = ctx.measureText(label).width;
    const pillW = textW + 14;
    const pillH = 18;
    const pillX = pt.x - pillW * 0.5;
    const pillY = pt.y + 14 * cam.scale;

    ctx.fillStyle = 'rgba(11, 17, 27, 0.82)';
    ctx.strokeStyle =
      entity.team === 'blue' ? 'rgba(56, 189, 248, 0.55)' : 'rgba(249, 115, 22, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, pt.x, pillY + pillH * 0.5);

    if (entity.isSummon && entity.lifetimeSec) {
      const remain = Math.max(0, 1 - entity.age / entity.lifetimeSec);
      const barW = pillW - 6;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.fillRect(pillX + 3, pillY + pillH + 2, barW, 3);
      ctx.fillStyle = entity.team === 'blue' ? '#38bdf8' : '#fb923c';
      ctx.fillRect(pillX + 3, pillY + pillH + 2, barW * remain, 3);
    }

    ctx.restore();
  }
}
