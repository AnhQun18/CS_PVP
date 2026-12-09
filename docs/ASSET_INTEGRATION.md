# Hướng dẫn ghép nối tài nguyên (Asset Integration Guide)

Tài liệu này mô tả chi tiết cấu trúc tài nguyên của **Karin Wong (Normal)** và **Karin Wong (Awakened)** đã được chuyển sang `CS_PVP`, cùng công thức dựng hình chuẩn bằng **Spine WebGL 3.7.93** cho game PvP 2.5D và quy trình mở rộng thêm nhân vật về sau.

---

## 1. Bảng ánh xạ tài nguyên hiện có

### 1.1. Lưu ý quan trọng về Codename nội bộ (`KYLE_AP`)

Trong dữ liệu gốc của Counter:Side (và repo `AnhQun18/counterside_reader`), **Karin Wong** sử dụng mã định danh **`KYLE_AP`** (biến thể thế giới song song của Kyle Wong), không chứa chữ `KARIN`:

| Nhân vật hiển thị | Độ hiếm | Class / Cost | Codename gốc trong Counter:Side | Thư mục trong `CS_PVP` |
| --- | --- | --- | --- | --- |
| **Karin Wong** (Normal) | SSR | Sniper · 4 Cost | `NKM_UNIT_C_DELTA_KYLE_AP` | `assets/units/karin_wong/` |
| └ Wall Summon | — | Triệu hồi tường chắn | `NKM_UNIT_C_DELTA_KYLE_AP_WALL` | `assets/units/karin_wong/summon_wall/` |
| └ Emoticon cà phê | — | Gauntlet Emoticon | `C_DELTA_KYLE_AP_COFFEE` | `assets/emoticons/karin_wong_coffee/` |
| **Karin Wong (Awakened / Antonov)** | ASSR | Sniper · 6 Cost | `NKM_UNIT_DELTA_CA_KYLE_AP` | `assets/units/karin_wong_awakened/` |
| └ Tactical Summon | — | Triệu hồi khiên/trụ | `NKM_UNIT_DELTA_CA_KYLE_AP_SUMMON` | `assets/units/karin_wong_awakened/summon/` |

> Mọi đường dẫn chính xác, kích thước skeleton, danh sách skin và timestamp `SE_ACTIVE` đều được lưu dạng JSON tại [`data/units.manifest.json`](../data/units.manifest.json). Code game nên load tài nguyên thông qua manifest này thay vì hardcode đường dẫn.

### 1.2. Chi tiết từng gói file

- **`spine/`**: Mô hình chiến đấu in-game trên chiến trường (`UNIT_*.json`, `.atlas`, `.png`).
  - Riêng `karin_wong_awakened/spine/` có thêm 2 texture phụ là `UNIT_DELTA_CA_KYLE_AP_MASK.png` và `UNIT_DELTA_CA_KYLE_AP_PATTERN.png` (không được tham chiếu trong `.atlas`, dùng cho shader hiệu ứng đặc biệt ở Unity nếu muốn bổ sung sau).
- **`summon_wall/` & `summon/`**: Mô hình triệu hồi độc lập trên sân, có bộ animation xuất hiện (`START`), đứng (`ASTAND`), nhận sát thương (`DAMAGE_*`) và vỡ (`DAMAGE_DIE`).
  - `karin_wong_awakened/summon/` có thêm `CA_KYLE_AP_SUMMON_MASK.png`.
- **`cutin/`**: Hoạt ảnh **Skill Cut-in** kích hoạt khi tung Ultimate (`HYPER_SKILL1`). Có animation `BASE` dài `2.0s` (bản Awakened có thêm `IDLE` `3.33s`).
- **`illust/`**: Minh họa Spine toàn thân độ phân giải cao (dùng cho thẻ bài Deck, màn hình VS trước trận hoặc UI chi tiết tướng).
  - **Lưu ý skin của Awakened Karin:** `UNIT_ILLUST_DELTA_CA_KYLE_AP.json` có 2 skin là `"default"` và **`"ONLY_UNIT"`**. Khi làm thẻ bài hoặc portrait không kèm nền hiệu ứng cồng kềnh, ưu tiên set skin `"ONLY_UNIT"` (trong `data/units.manifest.json` đã gắn cờ `"preferredCardSkin": "ONLY_UNIT"`).
- **`emoticons/`**: Biểu cảm động thả trong trận Gauntlet (`BASE` `2.53s`, `BASE_END` `1.0s`).

---

## 2. Công thức khởi tạo & Render Spine 3.7.93 WebGL

Công thức dưới đây được rút trực tiếp từ cách dựng đã kiểm chứng hoạt động ổn định trong `counterside_reader`:

### 2.1. Khởi tạo Context & Renderer (Dùng chung 1 Canvas chiến trường)

```ts
// 1. Nạp runtime/spine-webgl.js (global window.spine - bản khớp Spine 3.7.93)
const gl = canvas.getContext('webgl', {
  alpha: true,
  antialias: true,
  premultipliedAlpha: false, // QUAN TRỌNG: khớp với cờ khi gọi drawSkeleton
});

const assetManager = new spine.webgl.AssetManager(gl, '');
const renderer = new spine.webgl.SceneRenderer(canvas, gl);
```

> **Lưu ý hiệu năng & giới hạn trình duyệt:** Luôn vẽ **toàn bộ** unit và summon trên chiến trường bằng **1 cặp `gl` + `SceneRenderer` duy nhất**. Tuyệt đối không tạo một WebGL `<canvas>` riêng cho từng unit thả ra sân (trình duyệt sẽ mất WebGL context khi vượt quá ~8–16 canvas).

### 2.2. Load Skeleton & Xác thực Cache

```ts
function loadRig(assetManager, jsonPath, atlasPath, skinName = 'default') {
  assetManager.loadText(jsonPath);
  assetManager.loadTextureAtlas(atlasPath);
  // Chờ assetManager.isLoadingComplete() === true trong RAF hoặc promise wrapper

  const atlas = assetManager.get(atlasPath);
  const atlasLoader = new spine.AtlasAttachmentLoader(atlas);
  const skeletonJson = new spine.SkeletonJson(atlasLoader);

  const rawJson = assetManager.get(jsonPath);
  const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;

  // Xem mục 3.2 bên dưới nếu render thẻ bài/portrait tĩnh
  const skeletonData = skeletonJson.readSkeletonData(parsed);
  const skeleton = new spine.Skeleton(skeletonData);

  if (skinName && skeletonData.findSkin(skinName)) {
    skeleton.setSkinByName(skinName);
    skeleton.setSlotsToSetupPose();
  }

  const stateData = new spine.AnimationStateData(skeletonData);
  stateData.defaultMix = 0.12; // Chuyển mượt giữa các anim (ASTAND <-> RUN <-> ATTACK1)
  const state = new spine.AnimationState(stateData);

  return { skeletonData, skeleton, stateData, state };
}
```

### 2.3. Vòng lặp Render chuẩn

```ts
// Trong requestAnimationFrame(now):
const dt = Math.min((now - lastTime) / 1000, 0.05);
lastTime = now;

gl.viewport(0, 0, canvas.width, canvas.height);
gl.clearColor(0, 0, 0, 0);
gl.clear(gl.COLOR_BUFFER_BIT);

// Đặt camera cho SceneRenderer (ví dụ tâm sân đấu 2.5D)
renderer.camera.position.x = cameraX;
renderer.camera.position.y = cameraY;
renderer.camera.zoom = cameraZoom;

renderer.begin();
for (const entity of sortedEntitiesByDepth) {
  entity.state.update(dt * entity.timeScale);
  entity.state.apply(entity.skeleton);
  entity.skeleton.x = entity.renderX;
  entity.skeleton.y = entity.renderY;
  entity.skeleton.scaleX = entity.facingRight ? entity.baseScale : -entity.baseScale;
  entity.skeleton.scaleY = entity.baseScale;
  entity.skeleton.updateWorldTransform();

  // premultipliedAlpha = true giúp viền texture RGBA8888 không bị viền đen/răng cưa
  renderer.drawSkeleton(entity.skeleton, true);
}
renderer.end();
```

- **Thứ tự vẽ 2.5D (Depth Sort):** Sắp xếp mảng entity theo tọa độ `laneY` giảm dần (nhân vật đứng phía sau ở trên màn hình vẽ trước, nhân vật đứng gần camera ở dưới vẽ sau) để tạo chiều sâu giống sân đấu Counter:Side.

---

## 3. Các quy tắc ghép nối PvP quan trọng (Rất dễ vấp nếu bỏ qua)

### 3.1. Chuẩn hóa kích thước & hướng quay (`scale` & `facing`)

Kích thước `skeleton.width × height` gốc giữa các model chênh lệch đáng kể:

| Asset | Kích thước gốc (`width × height`) | Ghi chú tỷ lệ |
| --- | --- | --- |
| `karin_wong/spine` | `1209.5 × 1102.44` | Có vùng vẩy súng/hiệu ứng rộng |
| `karin_wong/summon_wall` | `710.84 × 907.67` | Tường chắn cao ngang người |
| `karin_wong_awakened/spine` | `1404.75 × 1039.82` | Cỡ tương đương Karin thường + trang bị rộng |
| `karin_wong_awakened/summon` | `803.06 × 1070.8` | Trụ/khiên chắn |

- **Cách căn tỷ lệ:** Dùng **1 hệ số `worldScale` thống nhất** cho toàn bộ `game_spine` (ví dụ `0.22–0.28` trong không gian camera thế giới, thay vì scale ép mọi box về bằng nhau khiến nhân vật bị to nhỏ lệch nhau). Sau khi nạp thực tế ở Milestone 0, có thể tinh chỉnh `visualScale` riêng từng unit nếu cần trong manifest.
- **Hướng lật:** Model gốc quay mặt về bên phải (`+X`). Đội bên trái dùng `scaleX = +scale`, đội bên phải dùng `scaleX = -scale`.

### 3.2. Xử lý Root Motion / Bone dịch chuyển (`root`, `MOVE`, `BIP01`)

Qua kiểm tra trực tiếp JSON Spine gốc, một số animation có keyframe dịch chuyển tọa độ rất lớn:

1. **`root.translate`**: Xuất hiện trong `ASTAND` và `DAMAGE_STUN` của `karin_wong_awakened/spine`, và ở nhiều `illust` (nhân vật lắc/dịch tâm).
   - **Với Portrait/Card (`illust`) và UI xem trước:** Xóa `anim.bones.root.translate` trước khi gọi `readSkeletonData(parsed)` (đúng như cách `counterside_reader` đang làm) để nhân vật không bị trượt khỏi khung thẻ bài.
2. **`MOVE.translate` & `BIP01.translate` trong chiến đấu:**
   - `karin_wong/spine`: `START` thả từ trên cao xuống (`BIP01.y` lên tới `3330`, `MOVE.x` từ `-3795.2` về `~0`); `PASSIVE` lùi về sau (`MOVE.x = -112`).
   - `karin_wong_awakened/spine`: `START` lướt từ `-2270.6`; **`DODGE` lùi `BIP01.x` tới `+242.5`**.
   - **Cách xử lý chuẩn khi làm Combat Engine:**
     - Với `START`: Khi thả quân, giữ nguyên `skeleton.x = simUnit.x` và phát trọn animation `START` — hiệu ứng đáp dù/lao từ ngoài màn hình vào đúng vị trí đã thả là có sẵn trong `BIP01`/`MOVE`! (Lưu ý không bị kẹp clip quá sát mép trên `cutin`/camera).
     - Với `DODGE` / `PASSIVE` (động tác lùi lại): Trong bản mô phỏng (`sim/`), `simUnit.x` là vị trí logic thực sự dùng để tính tầm bắn & va chạm. Khi chạy anim có dịch chuyển thân như `DODGE`, hoặc là đồng bộ tốc độ lùi của `simUnit.x` khớp với quãng lùi hình ảnh, hoặc kẹp/triệt tiêu `BIP01.x` của anim `DODGE` để hình ảnh khớp đúng vòng hitbox dưới chân nhân vật (tránh tình trạng nhân vật bay giật ngược khi animation kết thúc và quay về `ASTAND`).

### 3.3. Bắt sự kiện `SE_ACTIVE` để đồng bộ Hit Frame & Đạn/SFX

Mỗi file Spine chiến đấu đều có sẵn event tên **`SE_ACTIVE`** đánh dấu chính xác thời điểm vung vũ khí, nhả đạn, giậm đất hoặc phát tiếng. Gắn listener vào `AnimationState`:

```ts
state.addListener({
  event: (entry, event) => {
    if (event.data.name === 'SE_ACTIVE') {
      // event.stringValue ví dụ: 'fx_skill1_15', 'fx_attack1_10', 'fx_hyper_skill1_70'
      onCombatAnimEvent(entity, entry.animation.name, event.stringValue);
    }
  },
  complete: (entry) => {
    // Chuyển trạng thái khi animation non-loop kết thúc (START -> ASTAND, SKILL1 -> ASTAND, ...)
  },
});
```

**Lưu ý đặc biệt về đòn đánh thường của Karin Normal (`karin_wong`):**
- File `UNIT_C_DELTA_KYLE_AP.json` có `ATTACK1` (`2.0s`) và `ATTACK1_AIR` (`2.0s`), nhưng **không gắn `SE_ACTIVE` trong hai anim đánh thường này** (trong khi bản Awakened có 4 mốc `SE_ACTIVE` trong `ATTACK1`/`ATTACK1_AIR`: `0.033s`, `0.333s`, `0.367s`, `0.767s`).
- Do đó, đối với **đòn đánh thường của `karin_wong`**, engine cần cấu hình mốc bắn đạn theo thời gian cố định trên timeline (kiểm tra bằng mắt ở Sandbox Milestone 0, ước lượng quanh `0.45s–0.65s` của animation `ATTACK1` / `ATTACK1_AIR`), thay vì chỉ dựa 100% vào `SE_ACTIVE`.

### 3.4. Bảng ánh xạ State PvP → Animation Spine

| Trạng thái trong `sim/` | Karin Wong (Normal) | Karin Wong (Awakened) | Loop? | Ghi chú điều khiển |
| --- | --- | --- | --- | --- |
| Vào sân (`DEPLOYING`) | `START` (`2.17s`) | `START` (`5.0s` — nên đặt `timeScale` hoặc trạng thái spawn hợp lý ở PvP, ví dụ `1.4x–1.8x` hoặc bảo vệ bất tử ngắn lúc đáp) | Không | Trigger summon Wall/Shield khi đáp |
| Đứng chờ (`IDLE`) | `ASTAND` (`2.0s`) | `ASTAND` (`6.67s`) | Có | |
| Di chuyển (`MOVING`) | `RUN` (`1.33s`) | `RUN` (`1.33s`) | Có | |
| Đánh đất (`ATTACK_GROUND`) | `ATTACK1` (`2.0s`) | `ATTACK1` (`1.17s`) | Tùy Attack Speed | Scale theo ASPD |
| Đánh không (`ATTACK_AIR`) | `ATTACK1_AIR` (`2.0s`) | `ATTACK1_AIR` (`1.17s`) | Tùy Attack Speed | Kích hoạt khi target là Air unit |
| Passive / Đẩy lùi / Biến thế | `PASSIVE` → `PASSIVE_LOOP` → `PASSIVE_END` | `PASSIVE_START` → `PASSIVE_LOOP` → `PASSIVE_END` | Chuỗi | |
| Né / Lùi chiến thuật (`EVADE`) | *(fallback `PASSIVE` hoặc lùi `RUN`)* | `DODGE` (`1.33s`) | Không | Đặc trưng của Awakened Karin |
| Special Skill (`SPECIAL`) | `SKILL1` (`1.5s`) | `SKILL1` (`1.67s`) | Không | Hồi chiêu ~18–22s |
| Ultimate (`ULTIMATE`) | `HYPER_SKILL1` (`3.23s`) | `HYPER_SKILL1` (`6.33s`) | Không | Mở Cut-in overlay cùng lúc |
| Khựng nhẹ (`HITSTUN_A/B`) | `DAMAGE_A` / `DAMAGE_B` | `DAMAGE_A` / `DAMAGE_B` | Không | Xen kẽ A/B để cảm giác trúng đòn rõ |
| Choáng (`STUN`) | `DAMAGE_STUN` | `DAMAGE_STUN` | Có | |
| Hất tung (`KNOCKUP`) | `DAMAGE_AIR_UP` → `DAMAGE_AIR_DOWN` → `DAMAGE_LANDING` → `DAMAGE_DOWN` → `DAMAGE_STAND` | Giống bên trái | Chuỗi | Làm nên "chất vật lý" của Counter:Side |
| Bị hạ (`DYING`) | `DAMAGE_DIE` (`4.0s`) | `DAMAGE_DIE` (`4.0s`) | Không | Fade alpha ở 0.5s cuối rồi xóa entity |

### 3.5. Render Skill Cut-in (Ultimate) & Card Portrait (Deck Bar)

- **Skill Cut-in (`cutin/`):**
  - Khi unit bắt đầu `HYPER_SKILL1`, bật lớp overlay (canvas riêng hoặc pass render cuối trên góc/dải ngang màn hình) chạy `FX_SKILL_CUTIN_*.json` animation **`BASE`** (`2.0s`, không loop) với `timeScale` chuẩn, kèm làm tối nhẹ hậu cảnh 30–40% trong ~1.2s rồi tự ẩn đi.
- **Thẻ bài trên thanh Deploy (Deck Bar):**
  - **Không nên** tạo 5–8 Spine instance chạy liên tục dưới thanh thẻ bài trên thiết bị yếu vì `illust/` dùng atlas `2048×1024` / `2048×2048` rất nặng.
  - **Cách khuyến nghị:** Trong bước build hoặc script helper, render trước (pre-bake) frame `IDLE` của `illust/` (dùng skin `"ONLY_UNIT"` cho Awakened Karin) thành ảnh `card.webp` nhẹ (`~256×340 px`, vài chục KB) để hiển thị tức thì trên thanh thẻ bài, còn bản Spine `illust/` giữ lại cho màn hình Lobby / Chi tiết tướng / VS Splash.

---

## 4. Quy trình thêm nhân vật mới từ `counterside_reader` hoặc `.asset` gốc

### 4.1. Kéo thêm nhân vật có sẵn từ `AnhQun18/counterside_reader`

Trong `counterside_reader/dist/assets/story_l2d/` hiện đã có sẵn **540 mô hình `ab_unit_game_spine_*`** và **280 `ab_fx_skill_cutin_*`**. Khi thêm một tướng mới (ví dụ `ca_hilde`, `c_yoo_mi_na`, `c_hb_gaeun`, `c_alt_xiaolin`, `corrupted_ca_ministra`...):

1. Copy 3 thư mục con sang `assets/units/<unit_id>/`:
   - `ab_unit_game_spine_<codename>/*` → `assets/units/<unit_id>/spine/`
   - `ab_fx_skill_cutin_<codename>/*` → `assets/units/<unit_id>/cutin/` *(nếu có)*
   - `ab_unit_illust_<codename>/*` → `assets/units/<unit_id>/illust/`
   - Các summon liên quan (nếu có, ví dụ `kyle_wall`, `ministra_sword`...) → `assets/units/<unit_id>/summon/`
2. Kiểm tra phiên bản `skeleton.spine` là `3.7.x` và kiểm tra file `.atlas` khớp tên `.png`.
3. Thêm entry mới vào [`data/units.manifest.json`](../data/units.manifest.json) + khai báo chỉ số chiến đấu trong bảng cấu hình unit của engine (`sim/`).
4. *(Tùy chọn cho web production)* Dùng `cwebp`/`Pillow` nén `.png` sang `.webp` hoặc giảm độ phân giải `illust`, cập nhật lại dòng tên file trong `.atlas` tương ứng để giảm băng thông tải trang.

### 4.2. Dữ liệu bổ sung cần lấy từ bộ `.asset` gốc của game (nếu có)

`counterside_reader` là ứng dụng đọc truyện nên **chưa có** một số tài nguyên riêng cho PvP. Nếu người dùng cung cấp gói Unity `.asset` gốc:
- **Ưu tiên 1 (`ab_script_*`):** Bảng chỉ số PvP gốc (`HP`, `ATK`, `DEF`, `CRIT`, `EVA`, `HIT`, `ASPD`, `Speed`, `Range`, **`Valid Hits`**, hệ số skill, thời gian hồi chiêu, DP cost).
- **Ưu tiên 2 (Tàu chiến):** Spine/Sprite các tàu PvP kinh điển (*Enterprise, Lake Superior, New Ohio, Kamiizumi, Blue Bridge Mk.2, Coffin-6*).
- **Ưu tiên 3 (`ab_ui_*`):** Face card thẻ bài gọn nhẹ, icon Class (Defender/Striker/Ranger/Sniper/Supporter/Siege/Tower), icon Skill & Buff.
- **Ưu tiên 4 (`ab_sound_*` chọn lọc):** Chỉ trích voice deploy/ultimate và SFX riêng cho đúng các tướng có trong roster PvP.
