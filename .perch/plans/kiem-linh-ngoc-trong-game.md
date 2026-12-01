# Kế hoạch 3 — Kiếm Linh Ngọc trong game (mốc cốt truyện + nhiệm vụ tuần)

Trạng thái: **đã code và kiểm** (`npm run check:linh-ngoc`, 21 phép thử). Mặc định đã dùng: trả bù mốc cho người chơi cũ (một lần, ghi `p.ngocMilestones`); mốc cuối chương 5 là `c5q9`. Liên quan: [hoc-ky-nang-qua-npc.md](hoc-ky-nang-qua-npc.md) (sau giới hạn mới tuyệt kỹ chỉ còn mua ở Lầu Trân Bảo), [linh-ngoc-currency.md](linh-ngoc-currency.md).

## 1. Vấn đề
Linh Ngọc hiện chỉ có từ mã quà tặng và trang admin (`grantNgoc`, `server/game/core/progress.js:36`). Người chơi không nạp / không có mã thì **không bao giờ** mua được gì ở Lầu Trân Bảo. Bảng giá hiện tại:

| Nhóm | Số món | Giá (ngọc) |
|---|---|---|
| Tiện ích (bùa x2 exp, sách kỹ năng, sách tẩy) | 3 | 8 / 15 / 20 |
| Sách mở rộng ô học | 2 | 35 / 45 |
| Sách tuyệt kỹ | 21 | 50 – 120 |
| Kỳ Nguyên | 5 | 40 / 90 / 180 / 320 / 500 |
| Tuyệt Phẩm | 5 | 420 |

Chỉ làm **hai nguồn** theo quyết định: mốc cốt truyện một lần, và nhiệm vụ tuần. Không làm: ngọc từ cổng đỏ / trùm khó, đổi xu lấy ngọc, ngọc rơi từ quái thường, giao dịch ngọc giữa người chơi.

## 2. Nguồn 1 — Mốc cốt truyện (một lần mỗi nhân vật)
Thưởng `linhNgoc` khi hoàn thành nhiệm vụ hạ trùm cuối mỗi chương. Không cày lại được vì nhiệm vụ chính chỉ làm một lần.

| Chương | Nhiệm vụ mốc (đề xuất) | Ngọc |
|---|---|---|
| 1 | `q9` Chủ nhân của cổng (Thạch Vương) | 5 |
| 2 | `c2q11` Chủ nhân thủy cung | 8 |
| 3 | `c3q7` Kho bạc bị đột kích (Lam Sương lần 2) | 10 |
| 4 | `c4q6` | 12 |
| 5 | `c5q9` | 15 |
| 6 | `c6q8` | 18 |
| 7 | `c7q8` | 20 |
| 8 | `c8q8` | 22 |
| 9 | `c9q8` | 25 |
| 10 | `c10q7` Trụ Mộng Sáng Thế (25) + `c10q8` kết (25) | 50 |
| **Tổng** | | **185** |

185 ngọc đủ cho khoảng hai tuyệt kỹ giá 70–90 trong cả cốt truyện. Con số là đề xuất; cần rà lại nhiệm vụ nào thật sự là trùm cuối chương (danh sách trên lấy theo nhiệm vụ cuối có `kill`, chưa đọc từng nhiệm vụ).

**Cài đặt:**
- `rw(...)` ở `shared/data/quests/helpers.js` đã nhận trường tùy ý, thêm `{ linhNgoc: n }` vào `extra` của từng nhiệm vụ mốc.
- `server/game/actions/quests.js` (hàm hoàn thành nhiệm vụ chính, gần dòng 96): thêm `if (r.linhNgoc) grantNgoc(p, r.linhNgoc, 'quest:' + q.id, ev);`.
- Thông báo rõ trong lời kết nhiệm vụ.

**Người chơi cũ (đã xong các nhiệm vụ này):** trả bù một lần khi đăng nhập, cùng kiểu với bù kỹ vật chương 10 (`server/game/index.js`). Ghi `p.ngocMilestones = [id nhiệm vụ đã trả]` để không trả hai lần, lưu trong section `core` của `sections.js`. Xem câu hỏi mục 5.

## 3. Nguồn 2 — Nhiệm vụ tuần, chia theo độ khó của làng
Giữ đúng thiết kế hiện có: mỗi Tân Đô có bảng tuần riêng (`p.weeklyByMap[làng]`, `server/game/core/periodic.js:33`), đếm quái / trùm hạ trong vùng của làng đó, và nhận thưởng theo hệ số làng `villageRewardMult` (Tân Đô I ×0.4 … Tân Đô VII ×1.0, `shared/logic/quests.js:29`). Ngọc đi theo cùng bảng, **nhận được ở từng làng, làng khó hơn nhận nhiều hơn**. Không cần cờ riêng cho nhân vật.

Công thức: ngọc = làm tròn(mức làng VII × hệ số làng²). Bình phương để làng thấp giảm mạnh, tránh cày vùng dễ lấy ngọc.

| Làng | Hệ số | Hạ 5 trùm | Diệt 200 quái | Cộng |
|---|---|---|---|---|
| Tân Đô I | 0.4 | 2 | 1 | 3 |
| Tân Đô II | 0.5 | 4 | 1 | 5 |
| Tân Đô III | 0.6 | 5 | 2 | 7 |
| Tân Đô IV | 0.7 | 7 | 2 | 9 |
| Tân Đô V | 0.8 | 10 | 3 | 13 |
| Tân Đô VI | 0.9 | 12 | 4 | 16 |
| Tân Đô VII | 1.0 | 15 | 5 | 20 |
| **Cộng cả 7 bảng** | | 55 | 18 | **73 / tuần** |

- Người chơi thường làm 1–2 bảng ngang cấp mình mỗi tuần: khoảng 13–36 ngọc/tuần. Làm đủ cả 7 bảng cần gấp nhiều công sức, nhận tối đa 73. Một tuyệt kỹ 70–90 ngọc: vài tuần tới hơn tháng, tùy mức cày.
- **Cài đặt:**
  - `shared/data/quests/periodic.js`: `G.WEEKLY_NGOC = { kills: 5, bosses: 15 }` là mức làng VII.
  - `shared/logic/quests.js` hàm `weeklyReward`: thêm `kills.ngoc`, `bosses.ngoc` = `max(1, round(mức × k²))` với `k = villageRewardMult(mapId)`.
  - `server/game/actions/quests.js` hàm `weekly_claim` (dòng 154–178): sau điều kiện hiện có và khi đã chắc nhận được (túi đủ chỗ), gọi `grantNgoc(p, r.kills.ngoc, 'weekly:kills:' + p.map, ev)` (tương tự nhánh trùm). Cờ `claimedKills` / `claimedBosses` của bảng làng đã chặn nhận lặp trong tuần.
  - Client `public/js/ui/panels/daily.js`: hiện dòng "+N Linh Ngọc" trong từng bảng tuần.
- Vì vẫn theo bảng làng nên **không** đụng `sections.js` hay thêm trường người chơi mới cho phần tuần.
- Lưu ý đã có từ trước, không thuộc kế hoạch này: mốc trùm tuần tặng 1 sách kỹ năng cho mỗi bảng làng, nên tối đa 7 cuốn/tuần dù code ghi "đúng 1 cuốn mỗi tuần". Trần 7 cuốn mỗi nhân vật đang chặn ảnh hưởng.

## 4. Chống lạm dụng và đối soát
- Mọi lượt cộng đi qua `grantNgoc` với nguồn rõ (`quest:<id>`, `weekly:<loại>`), ghi vào `p.ngocLog` (50 lần gần nhất).
- Ngọc không giao dịch, không bán chợ (đây là số trên nhân vật, không phải vật phẩm).
- Nhiều tài khoản cùng một người vẫn nhận riêng; chấp nhận vì mức nhỏ, không có đường nhanh.

## 5. Kiểm thử
- Hoàn thành nhiệm vụ mốc: nhận đúng số ngọc một lần, log ghi `quest:<id>`.
- Người chơi cũ đăng nhập lần đầu: nhận tổng bù đúng với các nhiệm vụ đã xong, đăng nhập lại không nhận thêm.
- Tuần: ở Tân Đô VII nhận 15 (trùm) và 5 (quái); ở Tân Đô I nhận 2 và 1; mỗi bảng chỉ nhận một lần mỗi tuần; sang tuần mới nhận lại. Làm 7 bảng trong cùng tuần cộng đúng 73.
- Thiếu điều kiện số trùm / quái thì không nhận (hành vi cũ giữ nguyên).
- Túi đầy ở lượt tuần: lỗi trước khi cộng ngọc (không trừ cờ).
- Sau mua: số ngọc trừ đúng, `p.linhNgoc` không âm.

## 6. Cần bạn quyết
1. Trả bù ngọc mốc cho người chơi đã qua các nhiệm vụ đó, hay chỉ tính từ nay?
2. Số ngọc mốc (185) và tuần (tối đa 20 ở làng VII, 73 nếu làm cả 7 bảng) có hợp lý không; nếu Linh Ngọc bán tiền thật thì nên giữ thấp hơn.
3. Mốc cốt truyện chọn nhiệm vụ nào làm "trùm cuối chương" (bảng mục 2 là đề xuất chưa kiểm từng nhiệm vụ).
