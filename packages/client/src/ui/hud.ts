import {
  PLAYABLE_UNIT_IDS,
  UNIT_SPECS,
  type BossFocusMode,
  type BossId,
  type PlayableUnitId,
  type SimEntity,
  type SimSnapshot,
} from '@cs-pvp/sim';
import type { SeActiveLogEntry } from '../renderer/spineBattlefieldRenderer';
import type { UnitsManifest } from '../types/manifest';

export interface HudCallbacks {
  onBossFocusChange: (focus: BossFocusMode) => void;
  onResetBosses: () => void;
  onBossCardClick: (bossId: BossId) => void;
  onToggleUnlimitedDp: () => void;
  onToggleHoldPosition: () => void;
  onToggleAutoSummon: () => void;
  onClearField: () => void;
  onRemoveEntity: (uid: number) => void;
  onTriggerAnim: (uid: number, animName: string) => void;
  onPlayCutin: (unitId: PlayableUnitId) => void;
  attachCard: (cardEl: HTMLElement, unitId: PlayableUnitId) => void;
}

export class Hud {
  private readonly root: HTMLElement;
  private readonly manifest: UnitsManifest;
  private readonly callbacks: HudCallbacks;

  private selectedUid: number | null = null;
  private inspectorOpen = false;
  private readonly seLogs: SeActiveLogEntry[] = [];

  private focusBtns = new Map<BossFocusMode, HTMLButtonElement>();
  private countBadgeEl!: HTMLSpanElement;
  private unlimitedBtn!: HTMLButtonElement;
  private holdBtn!: HTMLButtonElement;
  private autoSummonBtn!: HTMLButtonElement;
  private inspectorToggleBtn!: HTMLButtonElement;
  private dpValueEl!: HTMLSpanElement;
  private dpSubStatusEl!: HTMLSpanElement;
  private dpPips: HTMLDivElement[] = [];
  private cardEls = new Map<PlayableUnitId, HTMLButtonElement>();
  private cardImgEls = new Map<PlayableUnitId, HTMLImageElement>();
  private bossCardEls = new Map<
    BossId,
    {
      card: HTMLButtonElement;
      hpText: HTMLSpanElement;
      hpFill: HTMLDivElement;
      tag: HTMLSpanElement;
    }
  >();
  private victoryBannerEl!: HTMLDivElement;
  private deployHintEl!: HTMLDivElement;
  private inspectorDrawerEl!: HTMLElement;
  private inspectorBodyEl!: HTMLDivElement;
  private toastEl!: HTMLDivElement;
  private toastTimer: number | null = null;
  private lastInspectorKey = '';

  constructor(root: HTMLElement, manifest: UnitsManifest, callbacks: HudCallbacks) {
    this.root = root;
    this.manifest = manifest;
    this.callbacks = callbacks;

    this.buildDom();
  }

  public setPortraits(portraits: Record<PlayableUnitId, string>): void {
    for (const unitId of PLAYABLE_UNIT_IDS) {
      const img = this.cardImgEls.get(unitId);
      const src = portraits[unitId];
      if (img && src) {
        img.src = src;
      }
    }
  }

  public setArmedUnitId(unitId: PlayableUnitId | null): void {
    for (const [id, btn] of this.cardEls) {
      btn.classList.toggle('is-armed', id === unitId);
    }
    if (unitId) {
      const spec = UNIT_SPECS[unitId];
      this.deployHintEl.textContent = `Đã chọn ${spec.displayName} (${spec.deployCost} DP) — Nhấp/kéo vào vùng thả quân bên trái · Esc để hủy`;
      this.deployHintEl.classList.add('is-visible');
    } else {
      this.deployHintEl.textContent =
        'Kéo thẻ bài lên sân hoặc bấm chọn [1] / [2] rồi chạm vùng thả quân';
      this.deployHintEl.classList.remove('is-visible');
    }
  }

  public setSelectedUid(uid: number | null): void {
    this.selectedUid = uid;
    this.lastInspectorKey = '';
  }

  public pushSeActiveLog(entry: SeActiveLogEntry): void {
    this.seLogs.unshift(entry);
    if (this.seLogs.length > 24) {
      this.seLogs.length = 24;
    }
    this.lastInspectorKey = '';
  }

  public showToast(message: string, tone: 'info' | 'warn' = 'info'): void {
    this.toastEl.textContent = message;
    this.toastEl.dataset.tone = tone;
    this.toastEl.classList.add('is-shown');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-shown');
      this.toastTimer = null;
    }, 1800);
  }

  public update(snapshot: SimSnapshot): void {
    this.countBadgeEl.textContent = `Quân: ${snapshot.counts.blue}`;

    for (const [mode, btn] of this.focusBtns) {
      btn.classList.toggle('is-active', snapshot.bossFocus === mode);
    }

    for (const boss of snapshot.bosses) {
      const refs = this.bossCardEls.get(boss.id);
      if (!refs) continue;
      const pct = boss.maxHp > 0 ? Math.max(0, (boss.hp / boss.maxHp) * 100) : 0;
      refs.hpFill.style.width = `${pct.toFixed(1)}%`;
      refs.hpText.textContent = boss.alive
        ? `${boss.hp.toLocaleString('en-US')} / ${boss.maxHp.toLocaleString('en-US')}`
        : 'ĐÃ HẠ GỤC';
      const focused =
        (boss.id === 'boss_air' && snapshot.bossFocus === 'air') ||
        (boss.id === 'boss_ground' && snapshot.bossFocus === 'ground');
      refs.card.classList.toggle('is-focused', focused && boss.alive);
      refs.card.classList.toggle('is-defeated', !boss.alive);
      refs.tag.textContent = !boss.alive
        ? 'HẠ'
        : focused
          ? 'ĐANG KHÓA'
          : boss.elevation === 'air'
            ? 'TRÊN TRỜI'
            : 'DƯỚI ĐẤT';
    }

    this.victoryBannerEl.classList.toggle('is-visible', snapshot.allBossesDefeated);

    this.unlimitedBtn.classList.toggle('is-on', snapshot.options.unlimitedDp);
    this.unlimitedBtn.textContent = snapshot.options.unlimitedDp ? 'DP: Vô hạn' : 'DP: Chuẩn';

    this.holdBtn.classList.toggle('is-on', snapshot.options.holdPosition);
    this.holdBtn.textContent = snapshot.options.holdPosition ? 'Giữ vị trí' : 'Tiến quân';

    this.autoSummonBtn.classList.toggle('is-on', snapshot.options.autoSummon);
    this.autoSummonBtn.textContent = snapshot.options.autoSummon
      ? 'Triệu hồi: Bật'
      : 'Triệu hồi: Tắt';

    const teamDp = snapshot.dp.blue;
    const displayDp = snapshot.options.unlimitedDp ? '∞' : teamDp.toFixed(1);
    this.dpValueEl.textContent = displayDp;
    this.dpSubStatusEl.textContent = snapshot.options.unlimitedDp
      ? 'Chế độ thử nghiệm'
      : `/ ${snapshot.maxDp} DP`;

    for (let i = 0; i < this.dpPips.length; i++) {
      const pip = this.dpPips[i]!;
      const fill = snapshot.options.unlimitedDp
        ? 1
        : Math.max(0, Math.min(1, teamDp - i));
      const fillEl = pip.firstElementChild as HTMLElement;
      fillEl.style.width = `${(fill * 100).toFixed(1)}%`;
      pip.classList.toggle('is-full', fill >= 0.999);
    }

    for (const unitId of PLAYABLE_UNIT_IDS) {
      const card = this.cardEls.get(unitId);
      if (!card) continue;
      const cost = UNIT_SPECS[unitId].deployCost;
      const affordable = snapshot.options.unlimitedDp || teamDp + 1e-6 >= cost;
      card.classList.toggle('is-unaffordable', !affordable);
    }

    if (this.inspectorOpen) {
      this.refreshInspector(snapshot);
    }
  }

  private buildDom(): void {
    this.root.innerHTML = '';
    this.root.dataset.team = 'blue';

    // Top Tactical Bar
    const topBar = document.createElement('header');
    topBar.className = 'top-bar';

    const brandGroup = document.createElement('div');
    brandGroup.className = 'top-group';
    brandGroup.innerHTML = `
      <div class="brand-mark">
        <span class="brand-code">CS_PVP</span>
        <span class="brand-sub">CHẾ ĐỘ ĐÁNH BOSS</span>
      </div>
    `;
    this.countBadgeEl = document.createElement('span');
    this.countBadgeEl.id = 'unit-count-badge';
    this.countBadgeEl.className = 'count-badge';
    this.countBadgeEl.textContent = 'Quân: 0';
    brandGroup.appendChild(this.countBadgeEl);

    // Boss Focus Switcher
    const focusGroup = document.createElement('div');
    focusGroup.className = 'team-switch';
    focusGroup.setAttribute('role', 'group');
    focusGroup.setAttribute('aria-label', 'Ưu tiên mục tiêu Boss');

    const focusOptions: Array<{ mode: BossFocusMode; id: string; label: string }> = [
      { mode: 'auto', id: 'btn-focus-auto', label: 'Mục tiêu: Tự động' },
      { mode: 'air', id: 'btn-focus-air', label: 'Trên trời' },
      { mode: 'ground', id: 'btn-focus-ground', label: 'Dưới đất' },
    ];
    for (const opt of focusOptions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = opt.id;
      btn.className = `team-btn${opt.mode === 'auto' ? ' is-active' : ''}`;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => this.callbacks.onBossFocusChange(opt.mode));
      this.focusBtns.set(opt.mode, btn);
      focusGroup.appendChild(btn);
    }

    // Tactical Controls
    const controlsGroup = document.createElement('div');
    controlsGroup.className = 'top-controls';

    const resetBossBtn = this.makeControlBtn('btn-reset-bosses', 'Hồi Boss', () =>
      this.callbacks.onResetBosses(),
    );
    this.unlimitedBtn = this.makeControlBtn('btn-toggle-dp', 'DP: Chuẩn', () =>
      this.callbacks.onToggleUnlimitedDp(),
    );
    this.holdBtn = this.makeControlBtn('btn-toggle-hold', 'Tiến quân', () =>
      this.callbacks.onToggleHoldPosition(),
    );
    this.autoSummonBtn = this.makeControlBtn('btn-toggle-summon', 'Triệu hồi: Bật', () =>
      this.callbacks.onToggleAutoSummon(),
    );
    const clearBtn = this.makeControlBtn('btn-clear-field', 'Xóa sân', () =>
      this.callbacks.onClearField(),
    );
    this.inspectorToggleBtn = this.makeControlBtn('btn-toggle-inspector', 'Kiểm thử', () => {
      this.inspectorOpen = !this.inspectorOpen;
      this.inspectorToggleBtn.classList.toggle('is-on', this.inspectorOpen);
      this.inspectorDrawerEl.classList.toggle('is-open', this.inspectorOpen);
      this.lastInspectorKey = '';
    });

    controlsGroup.append(
      resetBossBtn,
      this.unlimitedBtn,
      this.holdBtn,
      this.autoSummonBtn,
      clearBtn,
      this.inspectorToggleBtn,
    );

    topBar.append(brandGroup, focusGroup, controlsGroup);

    // Boss HP HUD (Top Right)
    const bossHud = document.createElement('section');
    bossHud.id = 'boss-hud';
    bossHud.className = 'boss-hud';
    bossHud.setAttribute('aria-label', 'Thông số 2 Boss');

    const bossOrder: Array<{ id: BossId; title: string; elevation: 'air' | 'ground' }> = [
      { id: 'boss_air', title: 'C.O. Seraph', elevation: 'air' },
      { id: 'boss_ground', title: 'C.O. Juggernaut', elevation: 'ground' },
    ];

    for (const b of bossOrder) {
      const card = document.createElement('button');
      card.type = 'button';
      card.id = `boss-card-${b.id}`;
      card.className = `boss-hud-card is-${b.elevation}`;
      card.addEventListener('click', () => this.callbacks.onBossCardClick(b.id));

      const row = document.createElement('div');
      row.className = 'boss-hud-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'boss-hud-name';
      nameEl.textContent = b.title;

      const tagEl = document.createElement('span');
      tagEl.className = 'boss-hud-tag';
      tagEl.textContent = b.elevation === 'air' ? 'TRÊN TRỜI' : 'DƯỚI ĐẤT';

      row.append(nameEl, tagEl);

      const barTrack = document.createElement('div');
      barTrack.className = 'boss-hud-track';
      const barFill = document.createElement('div');
      barFill.className = 'boss-hud-fill';
      barTrack.appendChild(barFill);

      const hpTextEl = document.createElement('span');
      hpTextEl.className = 'boss-hud-hp';
      hpTextEl.textContent = b.elevation === 'air' ? '40,000 / 40,000' : '50,000 / 50,000';

      card.append(row, barTrack, hpTextEl);
      this.bossCardEls.set(b.id, {
        card,
        hpText: hpTextEl,
        hpFill: barFill,
        tag: tagEl,
      });
      bossHud.appendChild(card);
    }

    // Boss Victory Banner
    this.victoryBannerEl = document.createElement('div');
    this.victoryBannerEl.id = 'boss-victory-banner';
    this.victoryBannerEl.className = 'boss-victory-banner';
    const victoryText = document.createElement('span');
    victoryText.textContent = 'ĐÃ HẠ GỤC CẢ 2 BOSS';
    const respawnBtn = document.createElement('button');
    respawnBtn.type = 'button';
    respawnBtn.id = 'btn-victory-respawn';
    respawnBtn.className = 'victory-respawn-btn';
    respawnBtn.textContent = 'Hồi sinh Boss';
    respawnBtn.addEventListener('click', () => this.callbacks.onResetBosses());
    this.victoryBannerEl.append(victoryText, respawnBtn);

    // Toast notification
    this.toastEl = document.createElement('div');
    this.toastEl.id = 'hud-toast';
    this.toastEl.className = 'hud-toast';
    this.toastEl.setAttribute('role', 'status');

    // Deploy Hint (floating below top bar when armed)
    this.deployHintEl = document.createElement('div');
    this.deployHintEl.className = 'deploy-hint';
    this.deployHintEl.textContent =
      'Kéo thẻ bài lên sân hoặc bấm chọn [1] / [2] rồi chạm vùng thả quân';

    // Bottom Counter:Side Deploy Bar
    const bottomArea = document.createElement('div');
    bottomArea.className = 'bottom-area';

    const deployDock = document.createElement('section');
    deployDock.id = 'deploy-dock';
    deployDock.className = 'deploy-dock';
    deployDock.setAttribute('aria-label', 'Thanh triển khai nhân vật');

    const dpPanel = document.createElement('div');
    dpPanel.className = 'dp-panel';

    const dpHeader = document.createElement('div');
    dpHeader.className = 'dp-header';
    this.dpValueEl = document.createElement('span');
    this.dpValueEl.id = 'dp-value';
    this.dpValueEl.className = 'dp-value';
    this.dpValueEl.textContent = '7.0';

    this.dpSubStatusEl = document.createElement('span');
    this.dpSubStatusEl.className = 'dp-sub';
    this.dpSubStatusEl.textContent = '/ 10 DP';

    dpHeader.append(this.dpValueEl, this.dpSubStatusEl);

    const dpPipsTrack = document.createElement('div');
    dpPipsTrack.className = 'dp-pips';
    for (let i = 0; i < 10; i++) {
      const pip = document.createElement('div');
      pip.className = 'dp-pip';
      const fill = document.createElement('div');
      fill.className = 'dp-pip-fill';
      pip.appendChild(fill);
      dpPipsTrack.appendChild(pip);
      this.dpPips.push(pip);
    }

    const dpCaption = document.createElement('div');
    dpCaption.className = 'dp-caption';
    dpCaption.textContent = 'ĐIỂM TRIỂN KHAI (+1.0 / GIÂY)';

    dpPanel.append(dpHeader, dpPipsTrack, dpCaption);

    const cardsTray = document.createElement('div');
    cardsTray.className = 'cards-tray';

    PLAYABLE_UNIT_IDS.forEach((unitId, index) => {
      const spec = UNIT_SPECS[unitId];
      const manifestUnit = this.manifest.units.find((u) => u.id === unitId);
      const cardBtn = document.createElement('button');
      cardBtn.type = 'button';
      cardBtn.id = `deploy-card-${unitId}`;
      cardBtn.className = `deploy-card rarity-${spec.rarity.toLowerCase()}`;
      cardBtn.dataset.unitId = unitId;

      const img = document.createElement('img');
      img.className = 'card-portrait';
      img.alt = spec.displayName;
      img.draggable = false;

      const costBadge = document.createElement('div');
      costBadge.className = 'card-cost';
      costBadge.textContent = String(spec.deployCost);

      const rarityTag = document.createElement('div');
      rarityTag.className = 'card-rarity';
      rarityTag.textContent = spec.rarity;

      const hotkeyBadge = document.createElement('div');
      hotkeyBadge.className = 'card-hotkey';
      hotkeyBadge.textContent = String(index + 1);

      const footer = document.createElement('div');
      footer.className = 'card-footer';
      footer.innerHTML = `
        <div class="card-role">${spec.role} · ${manifestUnit?.targetType === 'all' ? 'Đất/Không' : 'Mặt đất'}</div>
        <div class="card-name">${spec.displayName}</div>
      `;

      cardBtn.append(img, costBadge, rarityTag, hotkeyBadge, footer);
      this.callbacks.attachCard(cardBtn, unitId);

      this.cardEls.set(unitId, cardBtn);
      this.cardImgEls.set(unitId, img);
      cardsTray.appendChild(cardBtn);
    });

    deployDock.append(dpPanel, cardsTray);
    bottomArea.append(deployDock);

    // Collapsible Inspector Drawer (closed by default)
    this.inspectorDrawerEl = document.createElement('aside');
    this.inspectorDrawerEl.id = 'inspector-drawer';
    this.inspectorDrawerEl.className = 'inspector-drawer';
    this.inspectorDrawerEl.setAttribute('aria-label', 'Bảng kiểm thử Spine');

    const inspHeader = document.createElement('div');
    inspHeader.className = 'inspector-header';
    inspHeader.innerHTML = `
      <div>
        <div class="inspector-title">KIỂM THỬ SPINE 3.7.93</div>
        <div class="inspector-subtitle">worldScale = 0.25 · 1 WebGL Context</div>
      </div>
    `;
    const closeInspBtn = document.createElement('button');
    closeInspBtn.type = 'button';
    closeInspBtn.className = 'inspector-close';
    closeInspBtn.textContent = 'Đóng';
    closeInspBtn.addEventListener('click', () => {
      this.inspectorOpen = false;
      this.inspectorToggleBtn.classList.remove('is-on');
      this.inspectorDrawerEl.classList.remove('is-open');
    });
    inspHeader.appendChild(closeInspBtn);

    this.inspectorBodyEl = document.createElement('div');
    this.inspectorBodyEl.className = 'inspector-body';

    this.inspectorDrawerEl.append(inspHeader, this.inspectorBodyEl);

    this.root.append(
      topBar,
      bossHud,
      this.victoryBannerEl,
      this.deployHintEl,
      this.toastEl,
      bottomArea,
      this.inspectorDrawerEl,
    );
  }

  private makeControlBtn(id: string, label: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = id;
    btn.className = 'ctrl-btn';
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  private refreshInspector(snapshot: SimSnapshot): void {
    const selected: SimEntity | undefined =
      snapshot.entities.find((e) => e.uid === this.selectedUid) ?? snapshot.entities[0];

    const key = [
      selected?.uid ?? 'none',
      selected?.state ?? '',
      Math.round(selected?.x ?? 0),
      this.seLogs.length,
      this.seLogs[0]?.stringValue ?? '',
    ].join('|');

    if (key === this.lastInspectorKey) return;
    this.lastInspectorKey = key;

    this.inspectorBodyEl.innerHTML = '';

    const cutinSection = document.createElement('div');
    cutinSection.className = 'insp-section';
    cutinSection.innerHTML = '<div class="insp-label">Xem Skill Cut-in (Ultimate)</div>';
    const cutinRow = document.createElement('div');
    cutinRow.className = 'insp-btn-row';
    for (const unitId of PLAYABLE_UNIT_IDS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'insp-btn';
      btn.textContent = `Cut-in ${UNIT_SPECS[unitId].shortName}`;
      btn.addEventListener('click', () => this.callbacks.onPlayCutin(unitId));
      cutinRow.appendChild(btn);
    }
    cutinSection.appendChild(cutinRow);
    this.inspectorBodyEl.appendChild(cutinSection);

    const entitySection = document.createElement('div');
    entitySection.className = 'insp-section';
    if (!selected) {
      entitySection.innerHTML =
        '<div class="insp-empty">Chưa có nhân vật trên sân. Hãy thả Karin hoặc nhấp vào nhân vật đang đứng trên sân để kiểm tra animation.</div>';
      this.inspectorBodyEl.appendChild(entitySection);
    } else {
      const spec = UNIT_SPECS[selected.modelId];
      const infoHeader = document.createElement('div');
      infoHeader.className = 'insp-entity-card';
      infoHeader.innerHTML = `
        <div>
          <div class="insp-entity-name">#${selected.uid} · ${spec.displayName}</div>
          <div class="insp-entity-meta">X=${selected.x.toFixed(0)} · Y=${selected.laneY.toFixed(0)} · ${selected.state}</div>
        </div>
      `;
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'insp-btn is-danger';
      removeBtn.textContent = 'Gỡ';
      removeBtn.addEventListener('click', () => this.callbacks.onRemoveEntity(selected.uid));
      infoHeader.appendChild(removeBtn);

      entitySection.appendChild(infoHeader);

      const animList = this.getAnimationsForModel(selected.modelId);
      const animLabel = document.createElement('div');
      animLabel.className = 'insp-label';
      animLabel.textContent = `Animations (${animList.length})`;
      entitySection.appendChild(animLabel);

      const animGrid = document.createElement('div');
      animGrid.className = 'insp-anim-grid';
      for (const animName of animList) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'insp-anim-btn';
        btn.textContent = animName;
        btn.addEventListener('click', () => this.callbacks.onTriggerAnim(selected.uid, animName));
        animGrid.appendChild(btn);
      }
      entitySection.appendChild(animGrid);
      this.inspectorBodyEl.appendChild(entitySection);
    }

    const logSection = document.createElement('div');
    logSection.className = 'insp-section';
    logSection.innerHTML = '<div class="insp-label">Nhật ký sự kiện SE_ACTIVE</div>';
    const logList = document.createElement('div');
    logList.className = 'insp-log-list';

    if (this.seLogs.length === 0) {
      logList.innerHTML = '<div class="insp-log-empty">Chưa ghi nhận SE_ACTIVE nào.</div>';
    } else {
      for (const entry of this.seLogs.slice(0, 12)) {
        const row = document.createElement('div');
        row.className = 'insp-log-row';
        row.textContent = `#${entry.uid} [${entry.animation}] ${entry.stringValue} @ ${entry.time.toFixed(2)}s`;
        logList.appendChild(row);
      }
    }
    logSection.appendChild(logList);
    this.inspectorBodyEl.appendChild(logSection);
  }

  private getAnimationsForModel(modelId: SimEntity['modelId']): string[] {
    for (const unit of this.manifest.units) {
      if (unit.id === modelId) {
        return Object.keys(unit.animations);
      }
      if (unit.assets.summon?.id === modelId) {
        return Object.keys(unit.assets.summon.animations);
      }
    }
    return ['ASTAND', 'RUN', 'START'];
  }
}
