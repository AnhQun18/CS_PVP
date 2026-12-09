import {
  UNIT_SPECS,
  type ArenaConfig,
  type PlayableUnitId,
  type SimBoss,
  type SimEntity,
  type SimSnapshot,
  type TeamId,
} from '@cs-pvp/sim';
import { worldToCss, type CameraViewport } from './camera';
import type { CombatVfx } from './combatVfx';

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
  ATTACKING: 'Tấn công',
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
    this.drawAllyShip(ctx, cam, config, snapshot.elapsedSec);
    this.drawHighwayDeck(ctx, cam, config);
    this.drawDeployZones(ctx, cam, snapshot, preview);
    this.drawShadowsAndShockwaves(ctx, cam, snapshot);
    this.drawBosses(ctx, cam, snapshot);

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
    combatVfx?: CombatVfx,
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

    combatVfx?.render(ctx, cam);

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

    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 80);
    skyGrad.addColorStop(0, '#09111c');
    skyGrad.addColorStop(0.55, '#132236');
    skyGrad.addColorStop(0.86, '#1f354d');
    skyGrad.addColorStop(1, '#263a4c');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);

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

    const shimmer = 0.05 + 0.03 * Math.sin(elapsedSec * 1.4);
    ctx.fillStyle = `rgba(110, 198, 240, ${shimmer.toFixed(3)})`;
    ctx.fillRect(0, horizonY - 2, this.cssWidth, 4);
  }

  private drawAllyShip(
    ctx: CanvasRenderingContext2D,
    cam: CameraViewport,
    config: ArenaConfig,
    elapsedSec: number,
  ): void {
    const hover = Math.sin(elapsedSec * 1.8) * 4;
    const worldX = config.allyShipX;
    const worldY = config.laneYMax + 145 + hover;
    const pt = worldToCss(cam, worldX, worldY);
    const s = cam.scale;

    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.scale(s, s);

    const glowGrad = ctx.createRadialGradient(-108, 12, 4, -108, 12, 54);
    glowGrad.addColorStop(0, 'rgba(56, 189, 248, 0.72)');
    glowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.arc(-108, 12, 54, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1c2f47';
    ctx.beginPath();
    ctx.moveTo(-115, -18);
    ctx.lineTo(52, -26);
    ctx.lineTo(126, 4);
    ctx.lineTo(95, 32);
    ctx.lineTo(-95, 32);
    ctx.lineTo(-118, 8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#284364';
    ctx.beginPath();
    ctx.moveTo(-64, -22);
    ctx.lineTo(-34, -56);
    ctx.lineTo(24, -56);
    ctx.lineTo(48, -22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-75, 4, 178, 5);
    ctx.fillRect(-20, -45, 44, 7);

    ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();

    const labelPt = worldToCss(cam, worldX, worldY - 62);
    ctx.save();
    ctx.font = '600 11px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(125, 211, 252, 0.86)';
    ctx.fillText('TÀU ĐỒNG MINH', labelPt.x, labelPt.y);
    ctx.restore();
  }

  private drawBosses(
    ctx: CanvasRenderingContext2D,
    cam: CameraViewport,
    snapshot: SimSnapshot,
  ): void {
    const groundBoss = snapshot.bosses.find((b) => b.id === 'boss_ground');
    const airBoss = snapshot.bosses.find((b) => b.id === 'boss_air');

    if (groundBoss) {
      this.drawGroundBoss(ctx, cam, groundBoss, snapshot.bossFocus === 'ground', snapshot.elapsedSec);
    }
    if (airBoss) {
      this.drawAirBoss(ctx, cam, airBoss, snapshot.bossFocus === 'air', snapshot.elapsedSec);
    }
  }

  private drawGroundBoss(
    ctx: CanvasRenderingContext2D,
    cam: CameraViewport,
    boss: SimBoss,
    isFocused: boolean,
    elapsedSec: number,
  ): void {
    const shake = boss.hitFlashTimer > 0 ? Math.sin(elapsedSec * 90) * 6 : 0;
    const pt = worldToCss(cam, boss.x + shake, boss.laneY);
    const s = cam.scale;
    const hitFlash = boss.hitFlashTimer > 0;

    // Ground shadow
    ctx.save();
    ctx.globalAlpha = boss.alive ? 1 : 0.35;
    ctx.fillStyle = 'rgba(4, 8, 14, 0.65)';
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, 92 * s, 24 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Danger ring
    ctx.strokeStyle = isFocused ? 'rgba(250, 204, 21, 0.88)' : 'rgba(244, 63, 94, 0.68)';
    ctx.lineWidth = (isFocused ? 3 : 2) * s;
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, 88 * s, 22 * s, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Armored Ground Boss Mech Body (drawn anchored at foot y=0 extending upward to -245)
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.scale(s, s);

    // Legs / Heavy Anchor Treads
    ctx.fillStyle = '#1e2433';
    ctx.fillRect(-62, -64, 42, 62);
    ctx.fillRect(18, -64, 44, 62);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-68, -18, 52, 18);
    ctx.fillRect(14, -18, 56, 18);

    // Torso Armor Monolith
    ctx.fillStyle = hitFlash ? '#fca5a5' : '#261a24';
    ctx.beginPath();
    ctx.moveTo(-78, -56);
    ctx.lineTo(-92, -165);
    ctx.lineTo(-42, -214);
    ctx.lineTo(54, -214);
    ctx.lineTo(86, -150);
    ctx.lineTo(74, -56);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = hitFlash ? '#ffffff' : 'rgba(244, 63, 94, 0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Forward Heavy Cannon Barrels (facing left toward Blue Team)
    ctx.fillStyle = '#18202c';
    ctx.fillRect(-124, -148, 54, 18);
    ctx.fillRect(-114, -118, 44, 14);

    // Head Visor + Reactor Core
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(-42, -214);
    ctx.lineTo(-26, -246);
    ctx.lineTo(36, -246);
    ctx.lineTo(48, -214);
    ctx.closePath();
    ctx.fill();

    if (boss.alive) {
      const pulse = 0.72 + 0.28 * Math.sin(elapsedSec * 4.2);
      ctx.fillStyle = hitFlash ? '#ffffff' : `rgba(244, 63, 94, ${pulse.toFixed(3)})`;
      ctx.fillRect(-38, -234, 46, 10);
      ctx.beginPath();
      ctx.arc(-8, -135, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    if (isFocused && boss.alive) {
      this.drawFocusBrackets(ctx, pt.x, pt.y - 125 * s, 108 * s);
    }

    this.drawBossWorldBar(ctx, pt.x, pt.y - 270 * s, 'BOSS MẶT ĐẤT', boss, isFocused);
    ctx.restore();
  }

  private drawAirBoss(
    ctx: CanvasRenderingContext2D,
    cam: CameraViewport,
    boss: SimBoss,
    isFocused: boolean,
    elapsedSec: number,
  ): void {
    const hover = boss.alive ? Math.sin(elapsedSec * 2.5) * 9 : 0;
    const shake = boss.hitFlashTimer > 0 ? Math.sin(elapsedSec * 95) * 6 : 0;
    const shadowPt = worldToCss(cam, boss.x, boss.laneY);
    const bodyPt = worldToCss(cam, boss.x + shake, boss.laneY + boss.altitude + hover);
    const s = cam.scale;
    const hitFlash = boss.hitFlashTimer > 0;

    ctx.save();
    ctx.globalAlpha = boss.alive ? 1 : 0.3;

    // Ground shadow cast directly below on highway lane
    ctx.fillStyle = 'rgba(4, 8, 14, 0.36)';
    ctx.beginPath();
    ctx.ellipse(shadowPt.x, shadowPt.y, 70 * s, 14 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Airborne Gunship / Corrupted Seraph Hull
    ctx.save();
    ctx.translate(bodyPt.x, bodyPt.y);
    ctx.scale(s, s);

    // Thruster glow on rear (+X)
    if (boss.alive) {
      const glow = ctx.createRadialGradient(84, 0, 4, 84, 0, 56);
      glow.addColorStop(0, 'rgba(251, 146, 60, 0.82)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(84, 0, 56, 0, Math.PI * 2);
      ctx.fill();
    }

    // Twin swept wings
    ctx.fillStyle = hitFlash ? '#fecdd3' : '#2b1d2e';
    ctx.beginPath();
    ctx.moveTo(-25, -16);
    ctx.lineTo(48, -94);
    ctx.lineTo(86, -72);
    ctx.lineTo(36, -8);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-25, 16);
    ctx.lineTo(48, 86);
    ctx.lineTo(86, 66);
    ctx.lineTo(36, 12);
    ctx.closePath();
    ctx.fill();

    // Main central fuselage pointing left (-X)
    ctx.fillStyle = hitFlash ? '#ffffff' : '#1b2436';
    ctx.beginPath();
    ctx.moveTo(-104, 4);
    ctx.lineTo(-34, -36);
    ctx.lineTo(78, -28);
    ctx.lineTo(94, 0);
    ctx.lineTo(74, 34);
    ctx.lineTo(-42, 32);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = hitFlash ? '#ffffff' : 'rgba(251, 146, 60, 0.72)';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Targeting eye / plasma core
    if (boss.alive) {
      ctx.fillStyle = hitFlash ? '#ffffff' : '#fb923c';
      ctx.beginPath();
      ctx.ellipse(-42, -2, 18, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff7ed';
      ctx.beginPath();
      ctx.arc(-46, -2, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    if (isFocused && boss.alive) {
      this.drawFocusBrackets(ctx, bodyPt.x, bodyPt.y, 96 * s);
    }

    this.drawBossWorldBar(ctx, bodyPt.x, bodyPt.y - 98 * s, 'BOSS TRÊN TRỜI', boss, isFocused);
    ctx.restore();
  }

  private drawFocusBrackets(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    halfSize: number,
  ): void {
    const corner = Math.max(12, halfSize * 0.24);
    ctx.save();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.4;

    const signs = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const;

    for (const [sx, sy] of signs) {
      const x = cx + sx * halfSize;
      const y = cy + sy * halfSize;
      ctx.beginPath();
      ctx.moveTo(x - sx * corner, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y - sy * corner);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBossWorldBar(
    ctx: CanvasRenderingContext2D,
    cx: number,
    topY: number,
    label: string,
    boss: SimBoss,
    isFocused: boolean,
  ): void {
    const barW = 148;
    const barH = 9;
    const ratio = boss.maxHp > 0 ? Math.max(0, boss.hp / boss.maxHp) : 0;

    ctx.save();
    ctx.font = '700 10.5px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = isFocused ? '#fde047' : '#fecaca';
    ctx.fillText(
      boss.alive ? `${label} · ${boss.hp.toLocaleString('en-US')}` : `${label} · ĐÃ HẠ`,
      cx,
      topY - 6,
    );

    const bx = cx - barW * 0.5;
    ctx.fillStyle = 'rgba(9, 14, 24, 0.9)';
    ctx.fillRect(bx - 1, topY - 1, barW + 2, barH + 2);

    ctx.fillStyle = boss.elevation === 'air' ? '#fb923c' : '#f43f5e';
    ctx.fillRect(bx, topY, barW * ratio, barH);

    ctx.strokeStyle = isFocused ? '#facc15' : 'rgba(248, 113, 113, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx - 1, topY - 1, barW + 2, barH + 2);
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

    const apronGrad = ctx.createLinearGradient(0, deckBottom, 0, this.cssHeight);
    apronGrad.addColorStop(0, '#131a24');
    apronGrad.addColorStop(0.2, '#0b1018');
    apronGrad.addColorStop(1, '#070a10');
    ctx.fillStyle = apronGrad;
    ctx.fillRect(0, deckBottom, this.cssWidth, this.cssHeight - deckBottom);

    const roadGrad = ctx.createLinearGradient(0, deckTop, 0, deckBottom);
    roadGrad.addColorStop(0, '#202b38');
    roadGrad.addColorStop(0.5, '#273444');
    roadGrad.addColorStop(1, '#1b2430');
    ctx.fillStyle = roadGrad;
    ctx.fillRect(0, deckTop, this.cssWidth, deckHeight);

    ctx.fillStyle = '#364659';
    ctx.fillRect(0, deckTop - 8 * cam.scale, this.cssWidth, 9 * cam.scale);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.16)';
    ctx.fillRect(0, deckTop - 8 * cam.scale, this.cssWidth, 2);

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
    const topLeft = worldToCss(cam, blueZone.minX, blueZone.laneYMax);
    const botRight = worldToCss(cam, blueZone.maxX, blueZone.laneYMin);
    const x = topLeft.x;
    const y = topLeft.y;
    const w = Math.max(0, botRight.x - topLeft.x);
    const h = Math.max(0, botRight.y - topLeft.y);
    const isEmphasized = preview.active;

    ctx.save();
    ctx.fillStyle = `rgba(56, 189, 248, ${isEmphasized ? 0.15 : 0.04})`;
    ctx.fillRect(x, y, w, h);

    ctx.strokeStyle = `rgba(56, 189, 248, ${isEmphasized ? 0.78 : 0.25})`;
    ctx.lineWidth = isEmphasized ? 2 : 1;
    ctx.strokeRect(x, y, w, h);

    const frontierX = botRight.x;
    ctx.strokeStyle = `rgba(56, 189, 248, ${isEmphasized ? 0.95 : 0.48})`;
    ctx.lineWidth = isEmphasized ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(frontierX, y - 6);
    ctx.lineTo(frontierX, y + h + 6);
    ctx.stroke();

    if (isEmphasized) {
      ctx.font = '700 11px "Chakra Petch", sans-serif';
      ctx.fillStyle = 'rgba(125, 211, 252, 0.96)';
      ctx.textAlign = 'right';
      ctx.fillText('VÙNG THẢ QUÂN ▸', frontierX - 8, y - 10);
    }

    ctx.restore();
  }

  private drawShadowsAndShockwaves(
    ctx: CanvasRenderingContext2D,
    cam: CameraViewport,
    snapshot: SimSnapshot,
  ): void {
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

      ctx.fillStyle = 'rgba(4, 8, 14, 0.55)';
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = Math.max(1.5, 2.2 * cam.scale);
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, rx * 0.92, ry * 0.85, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const fx of this.shockwaves) {
      const t = Math.min(1, fx.age / fx.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      const pt = worldToCss(cam, fx.x, fx.laneY);
      const maxRx = (fx.isSummon ? 88 : 118) * cam.scale;
      const rx = 18 + maxRx * ease;
      const ry = rx * 0.3;
      const alpha = (1 - t) * 0.85;

      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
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
    const facing = 1;
    const pt = worldToCss(cam, preview.worldX, preview.clampedLaneY);
    const isOk = preview.valid && preview.affordable;
    const color = isOk ? '#38bdf8' : '#ef4444';

    ctx.save();

    const beamGrad = ctx.createLinearGradient(pt.x, pt.y - 240 * cam.scale, pt.x, pt.y);
    beamGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    beamGrad.addColorStop(1, isOk ? 'rgba(56, 189, 248, 0.28)' : 'rgba(239, 68, 68, 0.25)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(pt.x - 24 * cam.scale, pt.y - 240 * cam.scale, 48 * cam.scale, 240 * cam.scale);

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, 48 * cam.scale, 15 * cam.scale, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pt.x - 62 * cam.scale, pt.y);
    ctx.lineTo(pt.x - 20 * cam.scale, pt.y);
    ctx.moveTo(pt.x + 20 * cam.scale, pt.y);
    ctx.lineTo(pt.x + 62 * cam.scale, pt.y);
    ctx.stroke();

    if (
      snapshot.options.autoSummon &&
      spec.summonTriggerMode === 'on_deploy' &&
      spec.summonId &&
      spec.summonOffsetX
    ) {
      const summonWorldX = Math.max(
        180,
        Math.min(1480, preview.worldX + facing * spec.summonOffsetX),
      );
      const summonPt = worldToCss(cam, summonWorldX, preview.clampedLaneY);
      const summonSpec = UNIT_SPECS[spec.summonId];

      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = isOk ? 'rgba(56, 189, 248, 0.8)' : 'rgba(239, 68, 68, 0.5)';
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

    const label = `${spec.shortName} · ${STATE_LABELS[entity.state]}`;
    ctx.font = '600 10.5px "Inter", sans-serif';
    const textW = ctx.measureText(label).width;
    const pillW = textW + 14;
    const pillH = 18;
    const pillX = pt.x - pillW * 0.5;
    const pillY = pt.y + 14 * cam.scale;

    ctx.fillStyle = 'rgba(11, 17, 27, 0.82)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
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
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(pillX + 3, pillY + pillH + 2, barW * remain, 3);
    }

    ctx.restore();
  }
}
