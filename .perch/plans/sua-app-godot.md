# Kế hoạch sửa app Godot theo các thay đổi mới ở server

Trạng thái: **đã sửa app** (mục 1 và 2.1–2.5; chưa commit). Đã chạy lại export, bake 8 bản đồ, `check_scripts.gd` 0 lỗi, chụp `ui_smoke` các màn Sư phụ kỹ năng, tab Khảm kỹ năng và bảng kỹ năng (đã học x/y). Chưa thử với server thật trên máy hay cảm ứng thật. App nằm ở `D:\Source\AnPhong-App`. Nguyên tắc của app (README): không sửa luật ở client, số liệu lấy từ `shared/` qua các script export; mỗi lần sửa UI chạy `check_scripts.gd` rồi chụp ảnh `ui_smoke.gd`.

Các thay đổi đã xong ở server và web, app cần theo:

| Mã | Thay đổi ở server | Kế hoạch |
|---|---|---|
| A | Học kỹ năng thường qua **Sư phụ kỹ năng** (NPC `su_pho`) bằng 146 nhiệm vụ `sk-<kỹ năng>`; sách không còn bán ở tiệm xu | `kế hoạch 1` |
| B | Giới hạn học: thường 5 (+2), tuyệt kỹ 2 (+1); sách mở rộng ô dùng được | `kế hoạch 1` |
| C | **Khảm kỹ năng** vào trang bị ở Thợ rèn (`socket`, `unsocket`), trường `socketSkill` trên instance | `kham-ky-nang-trang-bi.md` |
| D | Linh Ngọc kiếm trong game: mốc cốt truyện + thưởng tuần theo làng | `kiem-linh-ngoc-trong-game.md` |
| E | Nhiệm vụ tuần **không còn** thưởng sách kỹ năng | vừa làm |
| F | `loi_tinh_van` thành đá cường hóa (giá trị 54); `c10q6` thu 8 kỷ vật; quái / nhiệm vụ phụ mới (`soi_dau_do`, `p7-3`, `p8-3`) | đợt dọn vật phẩm |

## 1. Việc chỉ cần chạy lại script export (không sửa code)

Chạy theo thứ tự trong README của app:

```powershell
node D:\Source\AnPhong\server\tools\export-gamedata.js
node D:\Source\AnPhong-App\tools\export\split_gamedata.js
node D:\Source\AnPhong-App\tools\export\export_calc.js
node D:\Source\AnPhong-App\tools\export\export_quests.js
powershell -ExecutionPolicy Bypass -File D:\Source\AnPhong-App\tools\sync\sync_maps.ps1
```

Kết quả cần kiểm sau khi chạy:
- `data/game/npcs.json` có `su_pho` (có `look: 'lao_su'` nên app dùng lại ảnh `npc_lao_su`, không cần xuất ảnh mới).
- 7 file map `lang`, `tan_do_2`, `tan_do_3`, `tan_do_4`, `tan_do_bt`, `tan_do_6`, `tan_do_7` có ký tự `W` ở hàng NPC; `data/game/maps.json` có `W: su_pho` trong `npcs` của 7 bản đồ làng. Hai map có thay đổi nhỏ khác: `hem_nui` (ô `z` mới cho `soi_dau_do`).
- `export_calc.js` đã xuất `STONE_VALUE` (nhờ vậy `Formulas.stone_total` tự tính Lõi Tinh Vân 54 đá, không sửa code). Kiểm lại `data/calc.json`.
- Bản đồ nền bake sẵn (`assets/mapcache`) phải bake lại vì layout đổi: `tools/export/bake_maps.ps1`.

**Đã sửa ở server (export-gamedata.js):** `data.CONSTANTS` giờ xuất thêm `SKILL_BASE_CAP`, `SKILL_EXPAND_MAX`, `SKILL_BASE_CAP_ULT`, `SKILL_EXPAND_MAX_ULT`, `SLOTS` (thứ tự ô trang bị), `GEAR_SKILL_KEY`, `SOCKET_MIN_Q`, `WEEKLY_KILLS`, `WEEKLY_BOSSES`, `WEEKLY_NGOC`, `NGOC_MILESTONES`. Đã chạy thử ra file tạm (không ghi đè dữ liệu của app): đủ các khóa, `su_pho` có `look: lao_su` và có trong map làng.

**Còn phải sửa ở app:** `tools/export/split_gamedata.js` đã tự chép `CONSTANTS` nên không cần sửa. Riêng script quest: `tools/export/export_quests.js` dòng 5, hàm `pick` chỉ xuất `id, name, npc, req, obj, start, end, reward`. Nhiệm vụ học kỹ năng cần thêm `skill` và `fee`. Thiếu hai trường này app không phân biệt được nhiệm vụ kỹ năng và không biết học phí. Kích thước `side.json` tăng khoảng 146 mục, chấp nhận được.

## 2. Việc sửa code, theo thứ tự làm

### 2.1 Nền tảng dữ liệu (`src/autoload/Data.gd`, `src/logic/Formulas.gd`)
Mirror lại luật shared, không tự nghĩ luật mới.

1. **`side_available`** ([Data.gd:444](D:/Source/AnPhong-App/src/autoload/Data.gd)): thêm luật cho nhiệm vụ có `skill`, giống `sideAvailable` ở `shared/logic/quests.js`: kỹ năng nằm trong `available_skills(pl)`, `skill_lv(pl, id) == 0`, `pl.level >= cấp kỹ năng`, và đã qua `q6` (có sẵn trong `req`). Lưu ý `skill_lv` hiện trả **1** cho kỹ năng không có trong danh sách học (dòng 127-143): phải dùng bản "chỉ cấp đã học" (đọc thẳng `pl.skills`), không dùng bản mượn.
2. **Giới hạn học**: thêm `skill_cap(pl, ult)` và `used_skill_slots(pl, ult)` (hằng số `SKILL_BASE_CAP`, `SKILL_EXPAND_MAX`, `SKILL_BASE_CAP_ULT`, `SKILL_EXPAND_MAX_ULT` đã được thêm vào `data.CONSTANTS` của `server/tools/export-gamedata.js`, app đọc từ `constants.json` sau khi chạy lại export). Hiện app không có hàm này (grep không thấy).
3. **`shop_items`** ([Data.gd:288](D:/Source/AnPhong-App/src/autoload/Data.gd)): bỏ nhánh thêm sách kỹ năng thường vào quầy `kind == "gear"` (sau đoạn `pet_ids`, dòng ~307 trở đi). Hàm `_shop_book_ids` (dòng 225) có thể xóa nếu không còn nơi gọi khác.
4. **Kỹ năng mượn** (khảm): viết **một** hàm `Data.gear_skill(pl) -> Dictionary` `{id, level}` thay cho ba bản sao hiện có: [Data.gd:127-143](D:/Source/AnPhong-App/src/autoload/Data.gd) (`skill_lv`), [CombatSystem.gd:147](D:/Source/AnPhong-App/src/scenes/world/CombatSystem.gd) (`_gear_skill_id`), [PanelSkills.gd:121](D:/Source/AnPhong-App/src/ui/panels/PanelSkills.gd) (`_gear_skill_of`). Luật: duyệt trang bị theo thứ tự ô, bỏ món hỏng, lấy `id = it.socketSkill` (nếu rỗng thì `def.grantsSkill`), phải là kỹ năng thường (`!ult && !superUlt`), cấp = `clamp(floor(level / 8), 1, 10)`. Thứ tự duyệt phải **khớp `G.SLOTS` của server**, không dùng thứ tự `keys()` của Dictionary (hiện đang dùng `.keys()`, dễ lệch món nào thắng khi mặc hai món khảm).
5. **Học phí / nhiệm vụ kỹ năng**: thêm tiện ích `Data.side_fee(q)` đọc `fee`.

### 2.2 NPC và nhiệm vụ
1. **[NpcDialog.gd:240-252](D:/Source/AnPhong-App/src/ui/NpcDialog.gd)**: vòng "Phụ tuyến do NPC này giao" liệt kê mọi nhiệm vụ của NPC. Với `su_pho` sẽ ra tới ~20 nút. Làm như web (`public/js/ui/panels/npc.js`): nhiệm vụ có `skill` hiển thị `📘 Học <tên> (cấp N) · <phí> xu`; nút "Nhận" mở hộp thoại xác nhận có dòng "Học phí: … xu, trừ khi nhận" thay vì gửi `side_accept` ngay. Thêm dòng chú thích "Đã học x/y kỹ năng thường" và các nút khóa ("Hãy thức tỉnh class trước", "Chưa có chiêu hợp class và cấp") giống web.
2. **[PanelQuest.gd:201](D:/Source/AnPhong-App/src/ui/panels/PanelQuest.gd)**: danh sách phụ tuyến "có thể nhận" phải **loại** nhiệm vụ có `skill` (web làm ở `ui.js` `sidePanelHtml`), nếu không bảng nhiệm vụ ngập 20 dòng.
3. **Phần thưởng nhiệm vụ chính** ([PanelQuest.gd:119 `_reward_chips`, dòng 172](D:/Source/AnPhong-App/src/ui/panels/PanelQuest.gd)): thêm chip "💎 N Linh Ngọc" khi `reward.linhNgoc > 0` (có ở 11 nhiệm vụ mốc, đã nằm sẵn trong `data/quests/main.json` sau khi export lại; kiểm `export_quests.js` xuất `reward` nguyên khối).
4. **Hướng dẫn nhiệm vụ `c10q6`** (thu 8 kỷ vật): kiểm `quest_obj_lines` / hiển thị `collect` hoạt động với vật phẩm loại `quest` không có quái rơi; không cần code mới nếu danh sách mục tiêu đã hiện `Tên: có/cần`.

### 2.3 Thợ rèn: tab Khảm kỹ năng ([PanelShop.gd](D:/Source/AnPhong-App/src/ui/panels/PanelShop.gd))
1. `SMITH_TABS` (dòng 8) thêm `["socket", "Khảm kỹ năng"]`; `SMITH_DESC` (dòng 10) thêm mô tả; thẻ gợi ý ở dòng ~171.
2. Trong `build_smith()` (dòng 135): khi tab = `socket`:
   - đồ chưa khảm: liệt kê sách `skill_book` trong túi (loại kỹ năng thường), nút **Khảm** gửi `act("socket", {uid|slot, skill})`;
   - đồ đã khảm: hiện kỹ năng, phí tháo, nút **Tháo** gửi `act("unsocket", {uid|slot})`; nếu món có `grantsSkill` thì khóa, hiện "gắn liền, không tháo được";
   - đồ phẩm chất Thường: hiện "Cần phẩm chất Tốt trở lên".
3. Phí (mirror `shared/logic/items.js`): khảm = `120 * q * max(2, level)` xu, `2 * q` đá; tháo = `60 * q * max(2, level)` xu, `q` đá. Đã có `Data.SMITH_*` cho khắc ấn / tẩy luyện ([Data.gd:515-540](D:/Source/AnPhong-App/src/autoload/Data.gd)), thêm `smith_socket_cost`, `smith_unsocket_cost` cạnh chúng. Không tự đặt số khác.
4. Hằng số `SOCKET_MIN_Q = 2`.

### 2.4 Chi tiết đồ và ô V
- **[PanelWidgets.gd:671](D:/Source/AnPhong-App/src/ui/PanelWidgets.gd)** (`d.get("grantsSkill")`): đổi sang `entry.get("socketSkill", d.get("grantsSkill"))`; thêm dòng "Tháo kỹ năng khỏi món ở Thợ rèn" khi không phải món độc nhất. Hàm có tham số `entry` (đã có trong `item_detail`), cần truyền `entry` xuống `detail_box` thay vì chỉ `iid`.
- **[World.gd:340](D:/Source/AnPhong-App/src/scenes/World.gd)** (`set_skill_visible(8, combat._gear_skill_id() != "")`): giữ, nhưng gọi hàm chung mới. Sau khi khảm / tháo / mặc / tháo đồ phải cập nhật lại ô 8 (đang cập nhật theo sự kiện patch? kiểm).
- **[CombatSystem.gd](D:/Source/AnPhong-App/src/scenes/world/CombatSystem.gd) dòng 141-147**: ô 8 trả `Data.gear_skill(pl).id`; gửi `cast` như cũ (server đã kiểm tra bằng `conn.gearSkillId`, đã thử ở web: chiêu khảm được chấp nhận, chiêu không khảm bị `cast_no: unknown`).
- Bảng kỹ năng ([PanelSkills.gd:184-188](D:/Source/AnPhong-App/src/ui/panels/PanelSkills.gd)): khối "kỹ năng từ trang bị" đọc `Data.gear_skill`; hiện `đã học x/y` cho thường và tuyệt kỹ.

### 2.5 Nhiệm vụ tuần ([PanelQuest.gd](D:/Source/AnPhong-App/src/ui/panels/PanelQuest.gd))
1. **Xóa** `const WEEKLY_BOOKS := 1` (dòng 8), dòng chú thích "mỗi tuần nhận %d cuốn" (dòng 296) → "Nhiệm vụ ngày và tuần không còn thưởng sách kỹ năng.", và đoạn `", %d sách k…"` cuối dòng 315.
2. `_weekly_reward` (dòng 220): thêm `ngoc` = `max(1, round(mức × k²))`, `k = _village_reward_mult(map_id)`, mức = `WEEKLY_NGOC.kills (5)` và `.bosses (15)` (xuất từ `constants.json` nếu có, nếu chưa thì thêm vào `split_gamedata`). `_reward_text` thêm tham số ngọc, hiện "💎 N Linh Ngọc".
3. Bỏ mục `items` sách kỹ năng trong dữ liệu `weeklyReward` nếu app còn đọc.

### 2.6 Sự kiện thông báo
- Server thêm thông báo `msg` cho Linh Ngọc / khảm / học phí; app đã chuyển mọi `msg` qua `Game.on_events` nên **không cần làm gì mới**. Chỉ kiểm tra màu `#b388ff` hiển thị được.

## 3. Kiểm thử cho app

Chạy theo README của app, rồi test thật với server cục bộ (server thử đang có kịch bản trong phiên này: dựng DB riêng `anphong_test_claude`, cổng 3101, tài khoản thử, rồi xóa):

1. `godot --headless --script res://tools/tests/check_scripts.gd` (không lỗi parse).
2. `ui_smoke.gd`: chụp `shop` (tab Thợ rèn / Khảm kỹ năng), `skills`, `quest` (tuần, mục phụ tuyến), NPC Sư phụ kỹ năng. Thêm kịch bản dữ liệu giả có `socketSkill`.
3. Test tay với server thật:
   - Sư phụ kỹ năng ở Tân Đô I: danh sách theo class và cấp; nhận (trừ phí), hạ quái, trả, nhận sách, đọc sách; đầy ô thì báo đúng lỗi.
   - Khảm kỹ năng khác class vào mũ, mặc vào: ô 8 hiện, bấm cast được; tháo ra mất; tháo bằng nút `Tháo` trừ đúng phí.
   - Thợ rèn: 5 món độc nhất không có nút tháo.
   - Bảng tuần ở Tân Đô VII hiện "+15 / +5 Linh Ngọc" và nhận đúng.
   - Tiệm trang bị không còn sách kỹ năng.

## 4. Rủi ro và điều cần biết
- **Thứ tự ô trang bị:** nếu app duyệt `equip.keys()` thay vì `G.SLOTS`, hai món khảm cho kết quả khác web. Phải lấy thứ tự ô từ `constants.json` (`SLOTS`, đã xuất).
- **Ô V và ô 8:** web gọi phím V, app gọi ô số 8 (nút trên cung kỹ năng). Chỉ đổi tên hiển thị nếu app có nhãn "F" / "V".
- **Bản bake map:** layout 8 file map đổi, thiếu bước bake lại thì Sư phụ kỹ năng có thể đứng giữa không khí hoặc bị chôn trong nền cũ.
- **Cache dữ liệu app:** app đọc `data/*.json` đóng gói; bản app đã cài trên máy người chơi vẫn dùng dữ liệu cũ tới khi phát hành bản mới. Server hiện **chưa có** `/api/version` (app gọi `Net.request("/api/version")` ở [Net.gd:116](D:/Source/AnPhong-App/src/autoload/Net.gd) và so `dataHash`, nhưng chấp nhận server cũ không có endpoint), nên chưa phát hiện được dữ liệu cũ. Thêm endpoint này (trả `dataHash` do `export-gamedata.js` tính) là việc nhỏ ở server nếu muốn cảnh báo "cần cập nhật app". Cần quyết định có buộc cập nhật app không (người dùng bản cũ sẽ không thấy Sư phụ kỹ năng và nhiệm vụ học kỹ năng, nhưng tiệm đã bỏ bán sách nên họ **không học được kỹ năng mới**).
- **Số liệu mirror:** `_weekly_reward` và `_village_reward_mult` trong `PanelQuest.gd` là bản sao tay của `weeklyReward` / `villageRewardMult`. Nên đưa vào export (một nguồn) để lần sau không phải sửa hai nơi.

## 5. Cần bạn quyết
1. Có buộc người dùng cập nhật app (vì bản cũ không học được kỹ năng mới) không, hay giữ tạm sách bán ở tiệm cho tới khi đa số cập nhật?
2. Nhãn ô khảm trong app gọi là "ô V" như web hay "ô 8" / tên riêng?
3. Làm đủ cả 6 mục 2.1–2.6 trong một đợt, hay tách thành hai (A+B+E trước: học kỹ năng và giới hạn; sau đó C+D khảm và ngọc)?
