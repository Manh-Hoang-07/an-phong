# Kế hoạch 2 — Khảm kỹ năng vào trang bị tại Thợ rèn

Trạng thái: **đã code server, shared và web client, đã kiểm** (`npm run check:socket`, 37 phép thử). Chưa làm client Godot (ngoài workspace). Mặc định đã dùng: một ô V, món khảm giao dịch được, phí khảm = khắc ấn, phí tháo = tẩy luyện, cấp mượn = floor(cấp / 8) tối đa 10, 5 món độc nhất khóa kỹ năng. Bản gốc do phiên làm app Godot viết; file này là bản đã đối chiếu với server và sửa theo quyết định mới. Làm **sau** [hoc-ky-nang-qua-npc.md](hoc-ky-nang-qua-npc.md).

## 1. Quyết định thiết kế (khác bản gốc)
- **Khảm kỹ năng của class khác, không cần đã học.** Bản gốc cho khảm skill thuộc class mình và đã học: `skillLevelOf` ưu tiên cấp đã học (`shared/logic/skills.js:157`) nên khảm chỉ thêm một phím V trùng, không đem lại sức mạnh. Giá trị thật là mượn kỹ năng ngoài class, đúng ý của 5 món `grantsSkill` cũ.
- **Nguồn sách khác class là giao dịch người chơi.** Kế hoạch 1 cho mỗi người nhận sách kỹ năng class mình qua nhiệm vụ; ai không đọc thì bán / đổi. Người cần kỹ năng khác class mua sách đó để khảm. Không cần thêm nguồn sách.
- Khảm kỹ năng của **class mình** cũng được (chưa học vẫn khảm được), nhưng nếu đã học thì khảm vô ích, UI nên cảnh báo.
- Chỉ **kỹ năng thường**; không khảm tuyệt kỹ / siêu tuyệt kỹ.
- **Kỹ năng khảm không tính vào trần học** (thường gốc 5 / tối đa 7, tuyệt kỹ gốc 2 / tối đa 3, xem kế hoạch 1 mục 3.5). Vì người chơi bị giới hạn số kỹ năng, khảm là cách duy nhất có thêm một kỹ năng ngoài trần, nên giá trị của nó tăng. Điều này làm phí khảm và giới hạn một ô V càng quan trọng cho cân bằng.
- Giữ **một ô V**. Khảm nhiều món cùng lúc thì chỉ món đầu theo thứ tự `SLOTS` có tác dụng (`gearSkill`, `skills.js:140`). UI phải nói rõ.

## 2. Hiện trạng đã đối chiếu code
- Kỹ năng trang bị là thuộc tính định nghĩa món: `grantsSkill` trên 5 món (`weapons.js:55,59,63`, `mu.js:20`, `ngoc_boi.js:19`): `st1`, `tn3`, `pa4`, `tk4`, `tl1`.
- `gearSkill(player)` đọc `def.grantsSkill`, bỏ qua món hỏng, chỉ kỹ năng thường. Cấp mượn `clamp(floor(level / 8), 1, 10)`.
- Thợ rèn có 5 tab: nâng cấp, tẩy luyện, khắc ấn, sửa chữa, phân rã (`public/js/ui/panels/smith.js`, `server/game/actions/smith.js`).
- Phí tham chiếu (code hiện tại): `sealCost` = `120 * q * max(2, level)` xu và `2 * q` đá (`shared/logic/items.js:230`); `reforgeCost` = `60 * q * max(2, level)` xu và `q` đá (`server/game/core/inventory.js:96`). Mô tả công thức cường hóa trong bản gốc là số cũ, `balance.js` mới là nguồn đúng, nhưng kế hoạch này không dùng phần đó.
- Chiến đấu thời gian thực: `server/realtime/index.js:113-114` nạp `conn.gearSkillId` từ `G.gearSkill(p)`; `pcombat.js:72` cho cast nếu `id === conn.gearSkillId`. Cache làm mới theo chu kỳ `LOOK_REFRESH_MS`.
- Instance trang bị: `makeInst` / `normalizeInst` ở `shared/logic/items.js:74,128` chỉ giữ `id, qty, plus, q, roll, aff` (+ `seal`, `dur`).

## 3. Dữ liệu
Trường mới trên **instance** trang bị:
- `socketSkill: string | undefined` — id kỹ năng đã khảm.

Điều kiện khảm (server kiểm hết, không tin client):
1. Món là trang bị (`def.slot`), `q >= 2`, không `def.special`, chưa hỏng.
2. Món đang **chưa khảm** (muốn đổi phải tháo trước).
3. Kỹ năng tồn tại, là kỹ năng thường (`!ult && !superUlt`).
4. Trong túi có **1 sách kỹ năng đúng kỹ năng** (`kind: 'skill_book'`, `skill === id`); tiêu thụ 1 cuốn.
5. Phí khảm: `sealCost` (xu `120 * q * lv`, đá `2 * q`).

Điều kiện tháo:
- Phí `reforgeCost` (xu `60 * q * lv`, đá `q`). Không hoàn sách.

Món cũ có `grantsSkill`:
- 5 món gốc **khóa ổ khảm**: `socketSkill` gán từ `grantsSkill`, **không tháo được** (tránh biến chúng thành đồ thường). Cờ `def.socketLocked`.
- Gán lúc **tạo mới** trong `makeInst` (nếu `def.grantsSkill`), và bù cho đồ cũ trong `normalizeInst`. Bản gốc chỉ nói migrate lúc nạp người chơi, sẽ làm món mới rơi sau đó mất kỹ năng.

## 4. Việc cần làm

### Server và shared (repo này)
1. `shared/logic/items.js`: `makeInst`, `normalizeInst` xử lý `socketSkill` / `grantsSkill`; thêm `socketCost`, `unsocketCost` (dùng lại công thức trên).
2. `shared/logic/skills.js`: `gearSkill` đọc `inst.socketSkill`, giữ fallback `def.grantsSkill`. `skillLevelOf` giữ nguyên.
3. `server/game/actions/smith.js`: action `socket`, `unsocket` (đồ túi `uid` hoặc đồ đang mặc `slot`), kiểm điều kiện mục 3, trừ sách / xu / đá, ghi `socketSkill`, event thông báo.
4. `server/realtime/index.js`: đảm bảo cache `gearSkillId` làm mới ngay sau khảm (hoặc chấp nhận trễ vài giây và ghi chú). Test cast ngay sau khảm.
5. Món đã khảm khi giao dịch / chợ: mang theo `socketSkill` (xem câu hỏi mục 6).
6. Kiểm tra: mở rộng `check-gear-systems.js` (hiện có mục kiểm `grantsSkill`).

### Client web (repo này)
7. `public/js/ui/panels/smith.js`: tab "Khảm kỹ năng", danh sách sách trong túi, nút khảm / tháo, hiện phí.
8. `public/js/ui/ui.js:174,272,749`, `panels/skills.js:80-100`, `scene/skills.js:333`: lấy kỹ năng từ `socketSkill` qua `G.gearSkill` (đã đi qua một hàm nên đổi ít).
9. Tooltip đồ: hiện "Khảm: <tên kỹ năng>".

### Client Godot (`D:\Source\AnPhong-App`, **ngoài workspace này**)
10. Không sửa trong phiên này. Tài liệu hợp đồng API cho phiên làm app: action `socket {uid|slot, skill}`, `unsocket {uid|slot}`, trường `socketSkill` trên instance, bảng phí. Các file bản gốc đã liệt kê: `PanelShop.gd`, `Data.gd`, `PanelWidgets.gd`, `CombatSystem.gd`, `PanelSkills.gd`, `World.gd`, `NetSystem.gd`, `HudNotices.gd`, `tools/export/split_gamedata.js`, `tools/tests/ui_smoke.gd`.

## 5. Kịch bản kiểm thử
- Khảm kỹ năng khác class → ô V hiện, cast được, cấp = `floor(level / 8)`.
- Khảm xong cast ngay không bị `deny: unknown`.
- Tháo: mất kỹ năng, không hoàn sách, trừ đúng phí.
- Thiếu sách / xu / đá / phẩm chất `< 2` → từ chối.
- Mặc 2 món đều khảm: chỉ một kỹ năng hoạt động, UI báo.
- Món hỏng độ bền: không cho kỹ năng.
- 5 món gốc: có kỹ năng ngay khi rơi mới; không tháo được.
- Người chơi cũ đang mặc 5 món gốc: không đổi sức mạnh.
- Đổi class: kỹ năng khảm giữ nguyên vì không phụ thuộc class.
- Rủi ro cần xác minh: kỹ năng có yêu cầu loại vũ khí hay không, vì khảm cho class khác dùng. 5 món gốc hiện đã dùng chéo class nên nhiều khả năng ổn, cần thử.

## 6. Cần bạn quyết
1. Giữ **một** ô V, hay mở thêm ô cho nhiều kỹ năng khảm?
2. Món đã khảm giao dịch / bán chợ được không? Nếu được, giá món tăng theo kỹ năng, nên cân nhắc ràng buộc.
3. Phí khảm lấy bằng khắc ấn như bản gốc, hay tăng cao hơn vì kỹ năng chéo class mạnh hơn nhiều?
4. Cấp mượn `floor(level / 8)` tối đa 10 giữ nguyên, hay cho nâng riêng?
5. 5 món gốc khóa ổ khảm như đề xuất, hay cho tháo?
