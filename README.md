# CS_PVP — Counter:Side Web PvP (Gauntlet Edition)

Dự án tái tạo chế độ **PvP Gauntlet của Counter:Side** trên nền tảng **Web Online** (chỉ tập trung vào PvP, hỗ trợ cả PC và Mobile), sử dụng các mô hình chiến đấu Spine 3.7 gốc từ [`AnhQun18/counterside_reader`](https://github.com/AnhQun18/counterside_reader).

## Trạng thái hiện tại

- **Giai đoạn:** Khởi tạo kho tài nguyên mẫu (Starter Pack) & tài liệu kỹ thuật.
- **Nhân vật đã sẵn sàng trong repo:**
  - **Karin Wong (Normal — SSR Sniper · 4 Cost)** (`NKM_UNIT_C_DELTA_KYLE_AP`) — kèm Wall Summon (`UNIT_C_DELTA_KYLE_AP_WALL`), Skill Cut-in, Illust toàn thân và Emoticon cà phê.
  - **Karin Wong (Awakened / Antonov — ASSR Sniper · 6 Cost)** (`NKM_UNIT_DELTA_CA_KYLE_AP`) — kèm Summon (`UNIT_DELTA_CA_KYLE_AP_SUMMON`), Skill Cut-in và Illust toàn thân (`ONLY_UNIT` skin cho thẻ bài).
- **Runtime đi kèm:** Spine WebGL khớp phiên bản **3.7.93** tại [`runtime/spine-webgl.js`](./runtime/spine-webgl.js).

## Tài liệu hướng dẫn

| Tài liệu | Mục đích |
| --- | --- |
| [`AGENTS.md`](./AGENTS.md) | Điểm bắt đầu, ràng buộc kỹ thuật bắt buộc và việc cần làm tiếp theo cho AI Agents / Developers |
| [`data/units.manifest.json`](./data/units.manifest.json) | Manifest chuẩn hóa đường dẫn asset, animation, skin, kích thước skeleton và event `SE_ACTIVE` |
| [`docs/ASSET_INTEGRATION.md`](./docs/ASSET_INTEGRATION.md) | Công thức render Spine 3.7 WebGL, xử lý root-motion, ghép state machine PvP và thêm tướng mới |
| [`docs/ARCHITECTURE_ROADMAP.md`](./docs/ARCHITECTURE_ROADMAP.md) | Thiết kế PvP Engine tách biệt, giao thức 1v1 WebSocket và lộ trình phát triển từ Milestone 0 → 4 |

## Ghi chú chạy thử cục bộ

Trình duyệt chặn tải file `.json` / `.atlas` qua `file://` do CORS. Khi xây dựng giao diện hoặc Sandbox, luôn mở qua HTTP server cục bộ (ví dụ `npm run dev` sau khi khởi tạo Vite, hoặc `python3 -m http.server 8080`).

## Ghi công & Giấy phép

- **Nội dung gốc Counter:Side:** Nhân vật, mô hình Spine và minh họa gốc thuộc **Studiobside** (dữ liệu chuyển sang từ `AnhQun18/counterside_reader`, sử dụng cho mục đích fan-project phi thương mại).
- **Spine Runtimes:** [`licenses/SPINEWEBGL-LICENSE.txt`](./licenses/SPINEWEBGL-LICENSE.txt) (Esoteric Software LLC).