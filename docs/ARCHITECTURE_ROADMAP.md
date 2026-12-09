# Kiến trúc & Lộ trình phát triển `CS_PVP`

Tài liệu này định nghĩa **kiến trúc kỹ thuật** và **lộ trình từng Milestone** để xây dựng một game **Counter:Side Gauntlet PvP-only** chạy trực tiếp trên web (PC & Mobile), vừa chơi được ngay với AI vừa hỗ trợ đối kháng 1v1 trực tuyến.

---

## 1. Các cơ chế cốt lõi tạo nên "chất PvP Counter:Side"

Để người chơi vừa vào trận đã thấy đúng tinh thần Gauntlet chứ không phải một game thủ thành thông thường, hệ thống cần tái tạo trọn vẹn các cơ chế sau:

1. **Đấu đẩy tuyến ngang 2.5D (Horizontal Tug-of-War):**
   - Sân đấu có tọa độ logic `x ∈ [0, ARENA_WIDTH]` (ví dụ `0..2400`) và độ sâu hiển thị `laneY` để xếp lớp 2.5D.
   - Hai Tàu chiến (Ship) ở hai đầu (`x = 120` và `x = 2280`). Bên nào phá hủy tàu đối phương trước, hoặc nhiều % HP tàu hơn khi hết giờ (kèm Overtime), sẽ thắng.
2. **Quản lý Deployment Point (DP) & Xoay vòng Deck 8 lá:**
   - Thanh DP tối đa `10`, khởi đầu trận ở mức `7` DP (chuẩn Gauntlet), hồi liên tục theo thời gian và tăng tốc ở phút cuối (**Overtime / Fever**).
   - Đội hình gồm **8 nhân vật** + **1 Leader** (giảm `1` DP khi thả lần đầu hoặc mọi lần tùy mode) + **1 Tàu** (2 Ship Skill).
   - Tại một thời điểm có **4 lá trên tay + 1 lá Next**; thả 1 lá sẽ đẩy lá đó về cuối hàng đợi và rút lá Next lên.
3. **Thả quân trực tiếp & Forward Deploy:**
   - Người chơi kéo-thả (hoặc bấm chọn lá bài rồi chạm vào sân) trong vùng hợp lệ.
   - **Vùng thả quân mở rộng động** dựa theo vị trí unit đồng minh đang tiến xa nhất (hoặc bị khóa quanh tàu nếu đối phương đẩy sát về nhà). Cơ chế này cho phép thả tank bọc lót trước mặt Sniper hoặc thả Assassin/Air unit đánh úp tuyến sau (*Backline Dive*).
4. **Khắc hệ Role & Tầng không gian (Ground / Air):**
   - Vòng khắc hệ: **Striker → Ranger → Defender → Sniper → Striker** (+ Supporter hỗ trợ buff/heal, Siege ưu tiên đánh tàu/công trình).
   - Phân tầng **Ground** và **Air**: Unit chỉ bắn được tầng mà `targetType` cho phép (`ground`, `air`, hoặc `all`). Karin Wong (cả Normal và Awakened) đều có `targetType: "all"` — chuyên trị quân bay như Horizon, Rosaria, Evelynn.
5. **Valid Hits (Giới hạn số mục tiêu trúng đòn):**
   - Mỗi đòn đánh/kỹ năng chỉ trúng tối đa `validHits` mục tiêu gần nhất theo thứ tự ưu tiên (ví dụ Defender có `Taunt` hoặc đứng tuyến đầu sẽ hút hết `validHits` để che cho Sniper phía sau).
6. **Vật lý Hitstun / Knockback / Knockup & Né (`DODGE`):**
   - Đòn đánh đủ lực hoặc skill đặc biệt gây khựng (`DAMAGE_A/B`), đẩy lùi (`knockback`), hất tung (`DAMAGE_AIR_UP` -> `DAMAGE_AIR_DOWN` -> `DAMAGE_LANDING`), choáng (`DAMAGE_STUN`) — liên kết thẳng với bộ animation Spine gốc của từng nhân vật.
7. **Triệu hồi (Summon), Special, Ultimate + Cut-in & Ship Skills:**
   - Summon (tường chắn của Karin Normal, khiên/trụ của Karin Awakened) tồn tại như thực thể độc lập có HP, hitbox và thời gian sống.
   - Ultimate tích theo thời gian/đòn đánh; khi kích hoạt bật **Skill Cut-in Spine** (`cutin/`).
   - Mỗi Tàu có 2 kỹ năng chủ động (ví dụ: bắn pháo AoE đẩy lùi, tạo khiên/buff tốc đánh, dịch chuyển/tăng sát thương).
8. **Gauntlet Emoticon:**
   - Nút thả biểu cảm Spine (như `assets/emoticons/karin_wong_coffee/`) nổi lên cạnh khung avatar người chơi trong trận.

---

## 2. Kiến trúc hệ thống đề xuất

Nguyên tắc quan trọng nhất là **tách lõi mô phỏng khỏi giao diện & đồ họa (Shared Simulation Core)** để cùng một đoạn code chạy được cả dưới trình duyệt lẫn trên server Node.js/Edge:

```text
CS_PVP/
├── assets/                   # Spine 3.7, illust, cutin, emoticon, audio
├── data/                     # units.manifest.json, ships.json, unit-stats.json
├── runtime/                  # spine-webgl.js (3.7.93)
├── packages/
│   ├── sim/                  # Thuần TypeScript, 0 dependency DOM/WebGL
│   │   ├── engine.ts         # Fixed-timestep simulation (30Hz / 60Hz)
│   │   ├── combat.ts         # Valid hits, Role counter, Hitstun/Knockup, Buffs
│   │   ├── deck.ts           # DP regen, 8-card rotation, Leader cost -1
│   │   ├── ai.ts             # Bot Gauntlet AI (đọc cùng state & gửi cùng intent)
│   │   └── protocol.ts       # Kiểu dữ liệu Command/Intent & Snapshot gọn nhẹ
│   ├── client/               # Vite + TypeScript + WebGL
│   │   ├── renderer/         # 1 WebGL canvas (Spine SceneRenderer + VFX 2D/WebGL)
│   │   ├── ui/               # HUD 10 DP, 4+1 Card Hand, Ship Skill bar, Deck Builder, Lobby
│   │   └── net/              # WebSocket client (online) hoặc LocalLoopback (vs Bot)
│   └── server/               # Authoritative 1v1 Server (Node.js ws / Cloudflare Durable Objects)
│       ├── room.ts           # Quản lý phòng (Room Code), Matchmaking queue
│       └── matchRunner.ts    # Chạy packages/sim làm trọng tài chống gian lận
└── docs/
```

### Giao thức đồng bộ 1v1 Online (Nhẹ & Chống hack)

- **Client → Server (chỉ gửi thao tác người chơi):**
  - `{ type: "DEPLOY_UNIT", slotIndex, x, laneY }`
  - `{ type: "CAST_SHIP_SKILL", skillIndex, x }`
  - `{ type: "SEND_EMOTICON", emoticonId }`
- **Server → 2 Clients:**
  - Server chạy `packages/sim` làm trọng tài: kiểm tra đủ DP, đúng lá bài trên tay, đúng vùng Forward Deploy hợp lệ, rồi phát sự kiện xác nhận (hoặc snapshot định kỳ nhẹ + hash kiểm tra đồng bộ).
  - Băng thông mỗi trận chỉ vài KB/giây — chơi mượt ngay cả trên mạng 4G di động.

---

## 3. Lộ trình từng Milestone

### Milestone 0 — Spine Sandbox & Verification Harness (Ưu tiên làm ngay)
- **Mục tiêu:** Dựng Vite + TypeScript, load [`data/units.manifest.json`](../data/units.manifest.json) bằng `runtime/spine-webgl.js` trên **1 WebGL canvas duy nhất**.
- **Nghiệm thu:**
  - Hiển thị được Karin Normal (`karin_wong`), Wall Summon (`karin_wong_wall`), Karin Awakened (`karin_wong_awakened`), Awakened Summon (`karin_wong_awakened_summon`), Emoticon (`karin_wong_coffee`).
  - Có nút test toàn bộ animation, lật hướng trái/phải, test Cut-in overlay, test Card Portrait (`ONLY_UNIT` cho Awakened) và in log các event `SE_ACTIVE`.
  - Xác định xong `visualScale`, điểm đặt chân (`groundY`) và cách xử lý root-motion (`START`, `DODGE`, `PASSIVE`) để dùng chung cho engine.

### Milestone 1 — Core PvP Vertical Slice (Karin Normal vs Karin Awakened)
- **Mục tiêu:** Hoàn thiện `packages/sim` và trận đấu thực thụ giữa 2 phe (có thể thả nhiều Karin / Wall / Summon để test tốc độ, DP, Valid Hits, Hitstun, Ultimate Cut-in, Ship HP & Ship Skills tạm thời bằng SVG/Canvas).
- **VFX Procedural:** Viết lớp vẽ đạn bắn tỉa, vệt tia laser xuyên tuyến, khiên barrier, hit spark và số sát thương bay lên (crit/evade/role advantage) trên canvas/WebGL.
- **Bot AI cơ bản:** Cho Bot tự xoay bài & thả quân phản công để bất kỳ ai mở trang web là chơi được ngay.

### Milestone 2 — Gauntlet Roster & Static Web Hosting
- **Mục tiêu:** Bổ sung **16–24 tướng PvP tiêu biểu** từ `AnhQun18/counterside_reader` (đủ Defender, Striker, Ranger, Sniper, Supporter, Siege, Awakened), thêm 3–4 Tàu chiến và 2–3 Arena background + nhạc/SFX PvP.
- **Tính năng UI:** Màn hình **Deck Builder** (chọn 8 tướng + 1 Leader + 1 Tàu + Emoticon, lưu `localStorage`), tối ưu ảnh (WebP + pre-baked card thumbnails + lazy-load theo đội hình trận đấu).
- **Deploy thử nghiệm:** Đưa bản Client + Bot Gauntlet lên GitHub Pages hoặc Cloudflare Pages để cộng đồng test cân bằng & cảm giác đánh.

### Milestone 3 — Online 1v1 Multiplayer
- **Mục tiêu:** Dựng `packages/server` (WebSocket + `packages/sim`) deploy trên nền tảng miễn phí/chi phí thấp (Fly.io / Render / Cloudflare Workers + Durable Objects).
- **Tính năng:**
  - **Private Room (Mã phòng 6 ký tự):** Gửi link/mã để bạn bè vào đấu ngay.
  - **Quick Match:** Hàng chờ ghép trận 1v1 tự động theo chuẩn Deck PvP.
  - Xử lý mất kết nối tạm thời (re-sync snapshot trong 10–15s) và chống spam emoticon.

### Milestone 4 — Tối ưu Mobile & Nâng cấp dữ liệu gốc (Nếu có `.asset`)
- Tối ưu thao tác kéo-thả 1 ngón tay trên điện thoại, màn hình ngang responsive, preload thông minh.
- Nếu người dùng trích xuất được dữ liệu từ file `.asset` gốc của game:
  - Đồng bộ chỉ số chuẩn PvP từ script/Lua gốc.
  - Thay thế Tàu chiến tạm bằng Spine/Art tàu thật + Icon Class/Skill/Card thật + Voice combat chọn lọc cho roster.
