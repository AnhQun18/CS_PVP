import {
  UNIT_SPECS,
  computeDeployZone,
  validateDeployPoint,
  type BattleSim,
  type BossId,
  type PlayableUnitId,
  type SimBoss,
  type SimEntity,
  type SimSnapshot,
  type TeamId,
} from '@cs-pvp/sim';
import { cssToWorld, type CameraViewport } from '../renderer/camera';
import type { DeployPreviewState } from '../renderer/battlefieldStage';

export interface DeployControllerCallbacks {
  getCamera: () => CameraViewport;
  getSnapshot: () => SimSnapshot;
  getActiveTeam: () => TeamId;
  onDeployAttempt: (team: TeamId, unitId: PlayableUnitId, x: number, laneY: number) => boolean;
  onSelectEntity: (uid: number | null) => void;
  onBossClick?: (bossId: BossId) => void;
  onArmChange: (unitId: PlayableUnitId | null) => void;
  onToast: (message: string, tone?: 'info' | 'warn') => void;
}

interface DragState {
  unitId: PlayableUnitId;
  pointerId: number;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  dragging: boolean;
}

export class DeployController {
  private readonly viewportEl: HTMLElement;
  private readonly sim: BattleSim;
  private readonly callbacks: DeployControllerCallbacks;

  private armedUnitId: PlayableUnitId | null = null;
  private drag: DragState | null = null;
  private ghostEl: HTMLDivElement | null = null;
  private pointerInsideViewport = false;
  private pointerLocalX = 0;
  private pointerLocalY = 0;
  private cardPortraits: Partial<Record<PlayableUnitId, string>> = {};

  constructor(
    viewportEl: HTMLElement,
    sim: BattleSim,
    callbacks: DeployControllerCallbacks,
  ) {
    this.viewportEl = viewportEl;
    this.sim = sim;
    this.callbacks = callbacks;

    this.bindEvents();
  }

  public setPortraits(portraits: Partial<Record<PlayableUnitId, string>>): void {
    this.cardPortraits = portraits;
  }

  public getArmedUnitId(): PlayableUnitId | null {
    return this.armedUnitId;
  }

  public setArmedUnitId(unitId: PlayableUnitId | null): void {
    this.armedUnitId = unitId;
    this.callbacks.onArmChange(unitId);
  }

  public attachCard(cardEl: HTMLElement, unitId: PlayableUnitId): void {
    cardEl.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      this.drag = {
        unitId,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        currentX: e.clientX,
        currentY: e.clientY,
        dragging: false,
      };
    });
  }

  public getPreviewState(): DeployPreviewState {
    const team = this.callbacks.getActiveTeam();
    const activeUnitId =
      this.drag?.dragging ? this.drag.unitId : this.armedUnitId;

    if (!activeUnitId || !this.pointerInsideViewport) {
      return {
        active: false,
        unitId: activeUnitId,
        team,
        worldX: 0,
        laneY: 0,
        clampedLaneY: 0,
        valid: false,
        affordable: false,
      };
    }

    const cam = this.callbacks.getCamera();
    const worldPt = cssToWorld(cam, this.pointerLocalX, this.pointerLocalY);
    const snapshot = this.callbacks.getSnapshot();
    const zone = computeDeployZone(team, snapshot.entities, this.sim.config);
    const check = validateDeployPoint(team, worldPt.x, worldPt.y, zone);
    const spec = UNIT_SPECS[activeUnitId];
    const affordable =
      snapshot.options.unlimitedDp || snapshot.dp[team] + 1e-6 >= spec.deployCost;

    return {
      active: true,
      unitId: activeUnitId,
      team,
      worldX: worldPt.x,
      laneY: worldPt.y,
      clampedLaneY: check.laneY,
      valid: check.valid,
      affordable,
    };
  }

  private bindEvents(): void {
    window.addEventListener('pointermove', this.handleWindowPointerMove);
    window.addEventListener('pointerup', this.handleWindowPointerUp);
    window.addEventListener('pointercancel', this.handleWindowPointerCancel);
    window.addEventListener('keydown', this.handleKeyDown);

    this.viewportEl.addEventListener('pointermove', (e) => {
      this.updateViewportPointer(e.clientX, e.clientY);
    });

    this.viewportEl.addEventListener('pointerleave', () => {
      if (!this.drag?.dragging) {
        this.pointerInsideViewport = false;
      }
    });

    this.viewportEl.addEventListener('pointerdown', (e) => {
      if (e.button === 2) {
        if (this.armedUnitId) {
          this.setArmedUnitId(null);
        }
        return;
      }
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      this.updateViewportPointer(e.clientX, e.clientY);
      const cam = this.callbacks.getCamera();
      const worldPt = cssToWorld(cam, this.pointerLocalX, this.pointerLocalY);

      if (this.armedUnitId) {
        const snapshot = this.callbacks.getSnapshot();
        const team = this.callbacks.getActiveTeam();
        const zone = computeDeployZone(team, snapshot.entities, this.sim.config);
        const check = validateDeployPoint(team, worldPt.x, worldPt.y, zone);
        const deployed = this.callbacks.onDeployAttempt(
          team,
          this.armedUnitId,
          worldPt.x,
          check.laneY,
        );
        if (deployed) {
          this.setArmedUnitId(null);
        }
        return;
      }

      const bossHit = this.pickBossAt(worldPt.x, worldPt.y);
      if (bossHit) {
        this.callbacks.onBossClick?.(bossHit.id);
        return;
      }

      const hit = this.pickEntityAt(worldPt.x, worldPt.y);
      this.callbacks.onSelectEntity(hit ? hit.uid : null);
    });

    this.viewportEl.addEventListener('contextmenu', (e) => {
      if (this.armedUnitId || this.drag) {
        e.preventDefault();
        this.setArmedUnitId(null);
      }
    });
  }

  private handleWindowPointerMove = (e: PointerEvent): void => {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;

    this.drag.currentX = e.clientX;
    this.drag.currentY = e.clientY;
    const dist = Math.hypot(e.clientX - this.drag.startX, e.clientY - this.drag.startY);

    if (!this.drag.dragging && dist > 8) {
      this.drag.dragging = true;
      this.setArmedUnitId(this.drag.unitId);
      this.createDragGhost(this.drag.unitId);
    }

    if (this.drag.dragging) {
      this.updateViewportPointer(e.clientX, e.clientY);
      this.updateDragGhost(e.clientX, e.clientY);
    }
  };

  private handleWindowPointerUp = (e: PointerEvent): void => {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    const drag = this.drag;
    this.drag = null;
    this.removeDragGhost();

    if (!drag.dragging) {
      const next = this.armedUnitId === drag.unitId ? null : drag.unitId;
      this.setArmedUnitId(next);
      return;
    }

    this.updateViewportPointer(e.clientX, e.clientY);
    const overDeck = this.isOverDeployDock(e.clientX, e.clientY);

    if (this.pointerInsideViewport && !overDeck) {
      const cam = this.callbacks.getCamera();
      const worldPt = cssToWorld(cam, this.pointerLocalX, this.pointerLocalY);
      const snapshot = this.callbacks.getSnapshot();
      const team = this.callbacks.getActiveTeam();
      const zone = computeDeployZone(team, snapshot.entities, this.sim.config);
      const check = validateDeployPoint(team, worldPt.x, worldPt.y, zone);

      this.callbacks.onDeployAttempt(team, drag.unitId, worldPt.x, check.laneY);
    } else {
      this.callbacks.onToast('Đã hủy thả nhân vật', 'info');
    }

    this.setArmedUnitId(null);
  };

  private handleWindowPointerCancel = (): void => {
    this.drag = null;
    this.removeDragGhost();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === '1') {
      this.setArmedUnitId(this.armedUnitId === 'karin_wong' ? null : 'karin_wong');
    } else if (e.key === '2') {
      this.setArmedUnitId(
        this.armedUnitId === 'karin_wong_awakened' ? null : 'karin_wong_awakened',
      );
    } else if (e.key === 'Escape') {
      this.setArmedUnitId(null);
      this.callbacks.onSelectEntity(null);
    }
  };

  private updateViewportPointer(clientX: number, clientY: number): void {
    const rect = this.viewportEl.getBoundingClientRect();
    const inside =
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom &&
      !this.isOverDeployDock(clientX, clientY);
    this.pointerInsideViewport = inside;
    this.pointerLocalX = clientX - rect.left;
    this.pointerLocalY = clientY - rect.top;
  }

  private isOverDeployDock(clientX: number, clientY: number): boolean {
    const dock = document.getElementById('deploy-dock');
    if (!dock) return false;
    const r = dock.getBoundingClientRect();
    return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
  }

  private createDragGhost(unitId: PlayableUnitId): void {
    this.removeDragGhost();
    const spec = UNIT_SPECS[unitId];
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    const imgSrc = this.cardPortraits[unitId];
    ghost.innerHTML = `
      ${imgSrc ? `<img src="${imgSrc}" alt="${spec.displayName}" />` : ''}
      <div class="drag-ghost-label">${spec.shortName} · ${spec.deployCost} DP</div>
    `;
    document.body.appendChild(ghost);
    this.ghostEl = ghost;
  }

  private updateDragGhost(clientX: number, clientY: number): void {
    if (!this.ghostEl) return;
    this.ghostEl.style.transform = `translate3d(${clientX - 36}px, ${clientY - 56}px, 0)`;
    this.ghostEl.style.opacity = this.pointerInsideViewport ? '0.25' : '0.94';
  }

  private removeDragGhost(): void {
    if (this.ghostEl) {
      this.ghostEl.remove();
      this.ghostEl = null;
    }
  }

  private pickBossAt(worldX: number, worldY: number): SimBoss | null {
    const snapshot = this.callbacks.getSnapshot();
    for (const boss of snapshot.bosses) {
      if (!boss.alive) continue;
      const centerY =
        boss.laneY + boss.altitude + (boss.elevation === 'ground' ? 120 : 0);
      if (Math.abs(worldX - boss.x) <= 115 && Math.abs(worldY - centerY) <= 125) {
        return boss;
      }
    }
    return null;
  }

  private pickEntityAt(worldX: number, worldY: number): SimEntity | null {
    const snapshot = this.callbacks.getSnapshot();
    const candidates = [...snapshot.entities].sort((a, b) => a.laneY - b.laneY);

    let best: SimEntity | null = null;
    let bestDist = Infinity;

    for (const entity of candidates) {
      const dx = Math.abs(worldX - entity.x);
      const dy = worldY - entity.laneY;
      if (dx <= 105 && dy >= -35 && dy <= 285) {
        const score = dx + Math.abs(dy - 110) * 0.55;
        if (score < bestDist) {
          bestDist = score;
          best = entity;
        }
      }
    }
    return best;
  }

  public dispose(): void {
    window.removeEventListener('pointermove', this.handleWindowPointerMove);
    window.removeEventListener('pointerup', this.handleWindowPointerUp);
    window.removeEventListener('pointercancel', this.handleWindowPointerCancel);
    window.removeEventListener('keydown', this.handleKeyDown);
    this.removeDragGhost();
  }
}
