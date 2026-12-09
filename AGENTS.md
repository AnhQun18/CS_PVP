# AGENTS.md — Hướng dẫn cho AI Agents làm việc trên `AnhQun18/CS_PVP`

Chào mừng đến với **CS_PVP** — dự án **Web Game PvP-only tái tạo phong cách Gauntlet của Counter:Side**, chạy trực tiếp trên trình duyệt (PC & Mobile), với tài nguyên khởi đầu gồm **Karin Wong (Normal)** và **Karin Wong (Awakened)** được chuyển từ [`AnhQun18/counterside_reader`](https://github.com/AnhQun18/counterside_reader).

> **Đọc trước khi viết code:**
> 1. [`data/units.manifest.json`](./data/units.manifest.json) — nguồn chân lý (source of truth) về đường dẫn tài nguyên, animation, skin, kích thước skeleton và event `SE_ACTIVE`.
> 2. [`docs/ASSET_INTEGRATION.md`](./docs/ASSET_INTEGRATION.md) — hướng dẫn ghép nối kỹ thuật Spine 3.7.93 WebGL, xử lý root motion, hướng lật, cut-in và quy trình thêm tướng mới.
> 3. [`docs/ARCHITECTURE_ROADMAP.md`](./docs/ARCHITECTURE_ROADMAP.md) — thiết kế kiến trúc game PvP (Engine mô phỏng tách biệt + Client WebGL + Server 1v1 WebSocket) và lộ trình các Milestone.

---

## 1. Mục tiêu & Phạm vi dự án

- **CHỈ LÀM PvP (Gauntlet-style Real-time 2.5D Tug-of-War):** Không làm Story Reader, không làm PvE/World Map/Gacha.
- **Mục tiêu trải nghiệm:** Bất kỳ ai mở link web trên PC hoặc điện thoại đều vào chơi được ngay:
  - **Đấu với Bot Gauntlet** (chạy 100% ở client, sẵn sàng mọi lúc).
  - **Đấu 1v1 Online thời gian thực** (tạo phòng bằng mã mời & ghép trận nhanh qua WebSocket server có thẩm quyền — server-authoritative).
- **Starter Roster hiện có trong repo:**
  - `karin_wong` — Karin Wong (Normal, SSR Sniper 4-cost, kèm tường chắn summon `karin_wong_wall` & emoticon cà phê).
  - `karin_wong_awakened` — Karin Wong (Awakened / Antonov, ASSR Sniper 6-cost, kèm khiên/trụ summon `karin_wong_awakened_summon`).

---

## 2. Cấu trúc thư mục hiện tại

```text
CS_PVP/
├── AGENTS.md                       # File hướng dẫn chính cho AI agents (đang đọc)
├── README.md                       # Tổng quan dự án bằng tiếng Việt
├── .gitignore
├── data/
│   └── units.manifest.json         # Manifest chuẩn hóa metadata cho mọi unit & asset
├── docs/
│   ├── ASSET_INTEGRATION.md        # Chi tiết kỹ thuật ghép nối Spine 3.7 & pipeline asset
│   └── ARCHITECTURE_ROADMAP.md     # Kiến trúc PvP Engine + Online Server + Roadmap
├── runtime/
│   └── spine-webgl.js              # Spine WebGL Runtime (bản khớp Spine 3.7.93)
├── licenses/
│   └── SPINEWEBGL-LICENSE.txt      # Giấy phép Spine Runtimes bắt buộc giữ nguyên
└── assets/
    ├── units/
    │   ├── karin_wong/
    │   │   ├── spine/              # UNIT_C_DELTA_KYLE_AP.{json,atlas,png}
    │   │   ├── summon_wall/        # UNIT_C_DELTA_KYLE_AP_WALL.{json,atlas,png}
    │   │   ├── cutin/              # FX_SKILL_CUTIN_NKM_UNIT_C_DELTA_KYLE_AP.{json,atlas,png}
    │   │   └── illust/             # UNIT_ILLUST_C_DELTA_KYLE_AP.{json,atlas,png}
    │   └── karin_wong_awakened/
    │       ├── spine/              # UNIT_DELTA_CA_KYLE_AP.{json,atlas,png,_MASK.png,_PATTERN.png}
    │       ├── summon/             # UNIT_DELTA_CA_KYLE_AP_SUMMON.{json,atlas,png} + CA_KYLE_AP_SUMMON_MASK.png
    │       ├── cutin/              # FX_SKILL_CUTIN_NKM_UNIT_DELTA_CA_KYLE_AP.{json,atlas,png}
    │       └── illust/             # UNIT_ILLUST_DELTA_CA_KYLE_AP.{json,atlas,png}
    └── emoticons/
        └── karin_wong_coffee/      # EMOTICON_C_DELTA_KYLE_AP_COFFEE.{json,atlas,png}
```

---

## 3. Ràng buộc kỹ thuật bắt buộc (Hard Invariants)

Mọi agent sửa hoặc mở rộng repo **PHẢI tuân thủ** các quy tắc sau:

1. **Spine Runtime version cố định ở `3.7.93`:**
   - Toàn bộ file `.json` xuất ra từ Spine `3.7.93`. **TUYỆT ĐỐI KHÔNG** nâng cấp `runtime/spine-webgl.js` lên Spine 3.8 hoặc 4.x (sẽ vỡ định dạng timeline/curves/mesh/skins).
2. **Dùng chung 1 WebGL Context cho toàn bộ chiến trường:**
   - Trình duyệt giới hạn ~8–16 WebGL contexts hoạt động cùng lúc. **Không tạo `<canvas>` riêng cho từng nhân vật.**
   - Toàn bộ unit, summon và emoticon trên sân phải vẽ trên **1 WebGL canvas duy nhất** qua `spine.webgl.SceneRenderer` (có thể thêm tối đa 1 overlay canvas nhẹ cho Skill Cut-in khi kích hoạt Ultimate).
3. **Không đổi tên file `.png` trong thư mục asset nếu không sửa `.atlas`:**
   - Header của mỗi file `.atlas` tham chiếu cứng tên file `.png` nằm cùng thư mục (ví dụ `UNIT_C_DELTA_KYLE_AP.png`). Luôn giữ nguyên tên file gốc hoặc sửa cả 2 nơi đồng bộ.
4. **Bẫy Codename nội bộ (`KYLE_AP` = Karin Wong):**
   - Trong Counter:Side, Karin Wong được mã hóa là **`KYLE_AP`** (vì là phiên bản thế giới song song của Kyle Wong):
     - Normal: `NKM_UNIT_C_DELTA_KYLE_AP`
     - Awakened: `NKM_UNIT_DELTA_CA_KYLE_AP`
   - Không đổi nhầm tên hiển thị thành Kyle Wong và đừng tìm kiếm thư mục bằng từ khóa `KARIN` khi kéo thêm dữ liệu từ repo gốc.
5. **Tách biệt hoàn toàn `sim/` (Simulation) khỏi `client/` (WebGL/DOM):**
   - Lõi mô phỏng PvP (fixed timestep 30Hz hoặc 60Hz, deterministic, không dùng `Math.random()` trực tiếp mà dùng seeded PRNG, không import `window`/`document`/`spine`) phải chạy được cả trên trình duyệt (chế độ Bot/Offline) lẫn trên Node.js / Cloudflare Workers (Server 1v1).
6. **Phải chạy qua HTTP server (không mở `file://`):**
   - `spine.webgl.AssetManager` tải `.json`, `.atlas`, `.png` qua XHR/Fetch nên cần serve bằng `vite`, `npx serve`, `python3 -m http.server`, v.v.
7. **Giấy phép & Ghi công:**
   - Luôn giữ nguyên [`licenses/SPINEWEBGL-LICENSE.txt`](./licenses/SPINEWEBGL-LICENSE.txt) khi đóng gói hoặc phân phối.
   - Dự án fan phi thương mại; mọi tài nguyên hình ảnh/Spine gốc thuộc **Studiobside** (lấy từ `AnhQun18/counterside_reader`).

---

## 4. Điểm xuất phát cho Agent tiếp theo (Start Here)

Khi bắt đầu phiên làm việc mới trên repo này, hãy đi theo thứ tự Milestone trong [`docs/ARCHITECTURE_ROADMAP.md`](./docs/ARCHITECTURE_ROADMAP.md):

- **Bước đầu tiên cần làm ngay — Milestone 0 (Spine Combat & Cut-in Sandbox):**
  1. Khởi tạo khung ứng dụng web nhẹ (khuyến nghị **Vite + TypeScript**).
  2. Viết module `SpineAssetLoader` đọc từ [`data/units.manifest.json`](./data/units.manifest.json) và render bằng [`runtime/spine-webgl.js`](./runtime/spine-webgl.js) theo công thức ở [`docs/ASSET_INTEGRATION.md`](./docs/ASSET_INTEGRATION.md).
  3. Tạo màn hình **Sandbox kiểm thử** hiển thị đồng thời trên 1 WebGL canvas:
     - Trái: **Karin Wong (Normal)** + **Wall Summon** (`karin_wong_wall`), lật hướng phải (`scaleX = 1`).
     - Phải: **Karin Wong (Awakened)** + **Summon** (`karin_wong_awakened_summon`), lật hướng trái (`scaleX = -1`).
     - Thanh điều khiển test từng animation (`START`, `ASTAND`, `RUN`, `ATTACK1`, `ATTACK1_AIR`, `SKILL1`, `PASSIVE*`, `DODGE`, `HYPER_SKILL1`, `DAMAGE_*`), test **Cut-in overlay** (`BASE`), test **Card Portrait** (lưu ý dùng skin `ONLY_UNIT` cho Awakened Karin), và log sự kiện `SE_ACTIVE` theo thời gian thực.
- Sau khi Milestone 0 chạy mượt và đúng tỷ lệ, tiến thẳng sang **Milestone 1 (Core PvP Engine Vertical Slice)** đấu thử trực tiếp giữa Karin Normal và Karin Awakened.
