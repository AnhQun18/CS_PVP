import './ui/styles.css';
import {
  BattleSim,
  UNIT_SPECS,
  type BossFocusMode,
  type BossId,
  type DeployRejectReason,
  type PlayableUnitId,
  type SimEvent,
  type TeamId,
} from '@cs-pvp/sim';
import { DeployController } from './input/deployController';
import { BattlefieldStage } from './renderer/battlefieldStage';
import { computeCameraViewport, type CameraViewport } from './renderer/camera';
import { CombatVfx } from './renderer/combatVfx';
import { bakeUnitPortraits } from './renderer/portraitBaker';
import { SpineBattlefieldRenderer } from './renderer/spineBattlefieldRenderer';
import type { UnitsManifest } from './types/manifest';
import { Hud } from './ui/hud';

const REJECT_MESSAGES: Record<DeployRejectReason, string> = {
  INSUFFICIENT_DP: 'Không đủ DP để triển khai',
  OUT_OF_ZONE: 'Ngoài vùng thả quân hợp lệ',
  UNIT_CAP: 'Đã đạt giới hạn nhân vật trên sân',
  INVALID_UNIT: 'Nhân vật không hợp lệ',
};

function setLoadingProgress(percent: number, detail: string, isError = false): void {
  const bar = document.getElementById('loading-bar-fill');
  const text = document.getElementById('loading-detail');
  if (bar) {
    bar.style.width = `${Math.max(5, Math.min(100, percent))}%`;
    bar.classList.toggle('is-error', isError);
  }
  if (text) {
    text.textContent = detail;
    text.classList.toggle('is-error', isError);
  }
}

function hideLoadingOverlay(): void {
  const overlay = document.getElementById('loading-overlay');
  if (!overlay) return;
  overlay.classList.add('is-hidden');
  window.setTimeout(() => {
    overlay.style.display = 'none';
  }, 280);
}

async function bootstrap(): Promise<void> {
  if (typeof spine === 'undefined' || !spine.webgl) {
    throw new Error(
      'Không nạp được runtime Spine 3.7.93 (runtime/spine-webgl.js). Hãy kiểm tra đường dẫn hoặc build của trang.',
    );
  }

  const viewportEl = document.getElementById('battlefield-viewport');
  const stageCanvas = document.getElementById('stage-canvas') as HTMLCanvasElement | null;
  const spineCanvas = document.getElementById('spine-canvas') as HTMLCanvasElement | null;
  const overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root');

  if (!viewportEl || !stageCanvas || !spineCanvas || !overlayCanvas || !hudRoot) {
    throw new Error('Thiếu phần tử DOM cốt lõi của chiến trường');
  }

  setLoadingProgress(8, 'Đang đọc manifest tài nguyên nhân vật...');
  const manifestRes = await fetch('data/units.manifest.json');
  if (!manifestRes.ok) {
    throw new Error(`Không tải được data/units.manifest.json (${manifestRes.status})`);
  }
  const manifest = (await manifestRes.json()) as UnitsManifest;

  const sim = new BattleSim();
  const stage = new BattlefieldStage(stageCanvas, overlayCanvas);
  const combatVfx = new CombatVfx();
  const spineRenderer = new SpineBattlefieldRenderer(spineCanvas);

  await spineRenderer.loader.preloadCombatRigs(manifest, (fraction, message) => {
    setLoadingProgress(15 + Math.round(fraction * 80), message);
  });

  const activeTeam: TeamId = 'blue';
  let selectedUid: number | null = null;
  let camera: CameraViewport = computeCameraViewport(
    viewportEl.clientWidth || window.innerWidth,
    viewportEl.clientHeight || window.innerHeight,
    sim.config.width,
    sim.config.height,
  );

  const toggleBossFocus = (bossId: BossId) => {
    const snap = sim.getSnapshot();
    const targetMode: BossFocusMode = bossId === 'boss_air' ? 'air' : 'ground';
    const nextMode: BossFocusMode = snap.bossFocus === targetMode ? 'auto' : targetMode;
    sim.dispatch({ type: 'SET_BOSS_FOCUS', focus: nextMode });
    hud.showToast(
      nextMode === 'auto'
        ? 'Mục tiêu: Tự động chọn Boss'
        : nextMode === 'air'
          ? 'Đã khóa mục tiêu: Boss Trên Trời'
          : 'Đã khóa mục tiêu: Boss Mặt Đất',
      'info',
    );
  };

  const handleEvents = (events: SimEvent[]) => {
    for (const ev of events) {
      if (ev.type === 'UNIT_DEPLOYED') {
        stage.triggerShockwave(ev.entity.x, ev.entity.laneY, ev.entity.team, false);
        selectedUid = ev.entity.uid;
        hud.setSelectedUid(selectedUid);
      } else if (ev.type === 'SUMMON_SPAWNED') {
        stage.triggerShockwave(ev.entity.x, ev.entity.laneY, ev.entity.team, true);
        if (ev.entity.modelId === 'karin_wong_awakened_summon') {
          combatVfx.spawnOrbitalDropVfx(ev.entity.x, ev.entity.laneY);
        }
      } else if (ev.type === 'BASIC_ATTACK_FIRED') {
        const muzzle = spineRenderer.getMuzzleWorldPosition(
          ev.attackerUid,
          ev.attackerModelId,
          ev.elevation,
          ev.fromX,
          ev.fromLaneY,
          1,
        );
        combatVfx.spawnBasicAttackVfx(ev, muzzle.x, muzzle.y);
      } else if (ev.type === 'BOSS_DEFEATED') {
        hud.showToast(
          ev.bossId === 'boss_air' ? 'Đã hạ Boss Trên Trời!' : 'Đã hạ Boss Mặt Đất!',
          'info',
        );
      } else if (ev.type === 'DEPLOY_REJECTED') {
        hud.showToast(REJECT_MESSAGES[ev.reason], 'warn');
      } else if (ev.type === 'ENTITY_REMOVED' && ev.uid === selectedUid) {
        selectedUid = null;
        hud.setSelectedUid(null);
      }
    }
  };

  const controller = new DeployController(viewportEl, sim, {
    getCamera: () => camera,
    getSnapshot: () => sim.getSnapshot(),
    getActiveTeam: () => activeTeam,
    onDeployAttempt: (team, unitId, x, laneY) => {
      const events = sim.dispatch({
        type: 'DEPLOY_UNIT',
        team,
        unitId,
        x,
        laneY,
      });
      handleEvents(events);
      return events.some((ev) => ev.type === 'UNIT_DEPLOYED');
    },
    onSelectEntity: (uid) => {
      selectedUid = uid;
      hud.setSelectedUid(uid);
    },
    onBossClick: (bossId) => {
      toggleBossFocus(bossId);
    },
    onArmChange: (unitId) => {
      hud.setArmedUnitId(unitId);
    },
    onToast: (message, tone) => {
      hud.showToast(message, tone);
    },
  });

  const hud = new Hud(hudRoot, manifest, {
    onBossFocusChange: (focus) => {
      sim.dispatch({ type: 'SET_BOSS_FOCUS', focus });
    },
    onResetBosses: () => {
      sim.dispatch({ type: 'RESET_BOSSES' });
      combatVfx.clear();
      hud.showToast('Đã hồi sinh cả 2 Boss', 'info');
    },
    onBossCardClick: (bossId) => {
      toggleBossFocus(bossId);
    },
    onToggleUnlimitedDp: () => {
      const current = sim.getSnapshot().options.unlimitedDp;
      sim.dispatch({ type: 'SET_OPTIONS', unlimitedDp: !current });
    },
    onToggleHoldPosition: () => {
      const current = sim.getSnapshot().options.holdPosition;
      sim.dispatch({ type: 'SET_OPTIONS', holdPosition: !current });
    },
    onToggleAutoSummon: () => {
      const current = sim.getSnapshot().options.autoSummon;
      sim.dispatch({ type: 'SET_OPTIONS', autoSummon: !current });
    },
    onClearField: () => {
      handleEvents(sim.dispatch({ type: 'CLEAR_FIELD' }));
      combatVfx.clear();
      hud.showToast('Đã dọn sạch sân và hồi Boss', 'info');
    },
    onRemoveEntity: (uid) => {
      handleEvents(sim.dispatch({ type: 'REMOVE_ENTITY', uid }));
    },
    onTriggerAnim: (uid, animName) => {
      sim.dispatch({ type: 'TRIGGER_ANIM', uid, animName });
    },
    onPlayCutin: async (unitId: PlayableUnitId) => {
      try {
        hud.showToast(`Đang nạp Cut-in ${UNIT_SPECS[unitId].shortName}...`, 'info');
        const rig = await spineRenderer.loader.loadCutinRig(manifest, unitId);
        if (!rig) {
          hud.showToast('Không có dữ liệu Cut-in', 'warn');
          return;
        }
        spineRenderer.playCutin(rig, UNIT_SPECS[unitId].displayName);
      } catch (err) {
        hud.showToast(
          err instanceof Error ? err.message : 'Lỗi phát Skill Cut-in',
          'warn',
        );
      }
    },
    attachCard: (cardEl, unitId) => {
      controller.attachCard(cardEl, unitId);
    },
  });

  spineRenderer.setSeActiveListener((entry) => {
    hud.pushSeActiveLog(entry);
  });

  const handleResize = () => {
    const cssW = viewportEl.clientWidth || window.innerWidth;
    const cssH = viewportEl.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    camera = computeCameraViewport(cssW, cssH, sim.config.width, sim.config.height);
    stage.resize(cssW, cssH, dpr);
    spineRenderer.resize(cssW, cssH, dpr);
  };
  handleResize();
  window.addEventListener('resize', handleResize);

  setLoadingProgress(100, 'Chiến trường đã sẵn sàng');
  hideLoadingOverlay();

  // Bake card portraits asynchronously so combat battlefield is immediately playable
  void bakeUnitPortraits(
    spineRenderer.getGl(),
    spineRenderer.getSceneRenderer(),
    manifest,
    '',
  )
    .then((portraits) => {
      controller.setPortraits(portraits);
      hud.setPortraits(portraits);
    })
    .catch((err) => {
      console.warn('Không thể dựng ảnh thẻ bài từ Illust Spine:', err);
    });

  let lastTime = performance.now();
  let accumulator = 0;
  const fixedDt = sim.config.fixedDt;

  const tickFrame = (now: number) => {
    const rawDt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    accumulator += rawDt;

    while (accumulator >= fixedDt) {
      const stepEvents = sim.step(fixedDt);
      handleEvents(stepEvents);
      accumulator -= fixedDt;
    }

    stage.updateEffects(rawDt);
    combatVfx.update(rawDt);

    const snapshot = sim.getSnapshot();
    const preview = controller.getPreviewState();
    const cutinActive = spineRenderer.isCutinPlaying();

    stage.renderStage(camera, snapshot, sim.config, preview, cutinActive);
    spineRenderer.render(camera, snapshot, rawDt);
    stage.renderOverlay(
      camera,
      snapshot,
      preview,
      selectedUid,
      spineRenderer.getActiveCutinLabel(),
      combatVfx,
    );
    hud.update(snapshot);

    requestAnimationFrame(tickFrame);
  };

  requestAnimationFrame(tickFrame);
}

bootstrap().catch((err) => {
  console.error('Lỗi khởi động CS_PVP:', err);
  setLoadingProgress(
    100,
    err instanceof Error ? err.message : 'Không thể khởi động ứng dụng',
    true,
  );
});
