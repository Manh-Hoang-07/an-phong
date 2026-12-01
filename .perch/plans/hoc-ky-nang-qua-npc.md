# Kế hoạch 1 — Học kỹ năng thường qua NPC và nhiệm vụ (bỏ bán sách ở tiệm)

Trạng thái: **đã code và kiểm** (`npm run check:skill-learning`, 53 phép thử). Khác kế hoạch: Sư phụ kỹ năng là một NPC `su_pho` dùng chung id ở cả 7 Tân Đô kể cả Tân Đô I (không dùng `lao_su`, không nhân bản); nhiệm vụ được sinh trong `shared/logic/quests.js` (cần `questMinLevel` / `portalStatus`) thay vì `side.js`; phần thưởng chỉ có sách + kinh nghiệm, không có xu. Còn mở: các câu ở mục 6 dùng mặc định (phí = giá sách cũ). Làm trước kế hoạch 2 ([kham-ky-nang-trang-bi.md](kham-ky-nang-trang-bi.md)) vì khảm cần nguồn sách từ đây.

## 1. Mục tiêu
- Sách kỹ năng thường không còn bán ở tiệm trang bị `tap_hoa*`.
- Muốn có kỹ năng của class mình: tới một NPC, thỏa **đủ cấp**, **chưa học**, **hoàn thành nhiệm vụ NPC giao** thì nhận sách của kỹ năng đó.
- Sách là vật phẩm giao dịch được. Người chơi làm nhiệm vụ rồi không đọc có thể trao đổi / bán sách cho người khác (đây là nguồn sách khác class cho tính năng khảm).
- **Khôi phục giới hạn số kỹ năng đã học:** kỹ năng thường gốc **5** (mở rộng tối đa +2 = 7), tuyệt kỹ gốc **2** (mở rộng tối đa +1 = **3**); mở rộng bằng sách mở rộng ô (xem 3.5). Nhờ giới hạn này người chơi phải chọn kỹ năng, và sách thừa mới có giá trị giao dịch.

## 2. Hiện trạng đã đối chiếu code
| Việc | Chỗ trong code |
|---|---|
| Tiệm bày đủ 146 sách thường của mọi class | `shared/logic/shop.js:31-62` (`skillBookIds`, dòng `add(skillBookIds(player))` ở `shopItems`) |
| Đọc sách: kiểm class, đã học, cấp, rồi `learnNewSkill` | `server/game/actions/items.js:187-199` |
| Tặng 2 sách cấp thấp nhất khi đặt class | `server/game/core/progress.js:80-84` (`giveStarterBooks`) |
| Số sách thường | 146 (mỗi class 20, Toàn Năng 6), cấp kỹ năng 5–45 |
| Hệ nhiệm vụ phụ | `shared/data/quests/side.js`, `shared/logic/quests.js:175-205`, `server/game/actions/quests.js` (`side_accept`, `side_complete`), client `public/js/ui/panels/npc.js:61`, `ui.js:534` |
| Chỉ Tân Đô I có Hội trưởng Khải (`lao_su`) | `shared/data/maps/chapter1.js:19`; làng khác nhân bản NPC ở `shared/data/npcs/villages.js` |
| Giới hạn học đã bị gỡ ở commit `cb2435f` "bỏ giới hạn kỹ năng": `skillCap = () => Infinity` | `shared/logic/skills.js:97`; bản cũ: `SKILL_BASE_CAP + min(SKILL_EXPAND_MAX, player.skillExpand[loại])` |
| Hệ quả hiện tại: Lầu Trân Bảo vẫn bán `sach_mo_rong_thuong` (35 ngọc), `sach_mo_rong_tuyet_ky` (45 ngọc) nhưng đọc luôn báo "không còn giới hạn" | `services.js:26`, `items.js:201-209` (dòng `fail(...)` ở 204). Khôi phục giới hạn là cách sửa đúng, không phải gỡ sách |
| Hằng số hiện có | `shared/data/skills/index.js:35-36`: `SKILL_BASE_CAP = 5`, `SKILL_EXPAND_MAX = 2` (một giá trị cho cả hai loại, cần tách); `player.skillExpand = {normal, ult}` đã có ở `player.js:229`, `game/index.js:274`, lưu trong `sections.js:27` |
| UI đã sẵn hiển thị `đã học / giới hạn` | `public/js/ui/panels/skills.js:92-93` |
| Số ô thanh chiêu: thường 4 (+1 chỉ Toàn Năng), tuyệt kỹ 2 (+1 chỉ Toàn Năng) | `skills.js:84-85`, `data/skills/index.js:25-27` |

## 3. Thiết kế

### 3.1 NPC dạy kỹ năng
- Tân Đô I: dùng **Hội trưởng Khải** (`lao_su`), ông đã lo tẩy kỹ năng và khảo hạch tuyệt kỹ.
- Các làng II–VII: NPC mới `su_pho_<n>` ("Sư phụ kỹ năng"), nhân bản trong `villages.js` giống `STAFF`, dùng cùng danh sách nhiệm vụ như `lao_su`. Cần thêm 1 ký tự NPC vào 6 file `shared/maps/tan_do_*.txt` và khai báo trong `npcs` của map ở `shared/data/maps/chapter*.js`.
- Giai đoạn 1 có thể chỉ làm Tân Đô I rồi mở rộng làng sau, nhưng người chơi chương cao sẽ phải quay về.

### 3.2 Nhiệm vụ sinh tự động
Không viết tay 146 nhiệm vụ. Sinh trong `side.js` (sau khi `SKILLS`, `MONSTERS`, `MAPS`, `ITEMS` đã nạp) cho mọi kỹ năng thường (`!ult && !superUlt`):

```
id:     'sk-<skillId>'
name:   'Học <tên kỹ năng>'
npc:    'lao_su'   (các làng: NPC tương ứng, xem 3.1)
skill:  <skillId>                       // cờ để nhận diện
obj:    { kill: { <quái hợp cấp>: N }, level: sk.level }
fee:    giá sách cũ (giữ nguồn tiêu vàng)
reward: { exp, gold nhỏ, items: [[skillBookId, 1]] }
```
- **Quái:** chọn quái thường (không `boss`, không `leader`) đang đặt trên bản đồ, cấp gần `sk.level` nhất, ưu tiên không vượt cấp người chơi cần có.
- **Số lượng:** khoảng `10 + sk.level / 2`, làm tròn bội 5 (cấp 5 → 15, cấp 45 → 30).
- **Khóa phụ tuyến hiện có:** `sideAvailable` thêm luật cho nhiệm vụ có `skill`: kỹ năng nằm trong `G.availableSkills(p)`, chưa học (`G.skillLevel(p, id) === 0`), `p.level >= sk.level`. Mỗi người chỉ thấy khoảng 20 nhiệm vụ của class mình.
- **Chống lặp:** `side.done` đã chặn làm lại. Ai làm xong, không đọc sách, đem giao dịch thì **không** làm lại để lấy sách thứ hai.
- **Phí:** trừ lúc nhận (`side_accept`), thêm trường `q.fee`.
- **Tặng khởi đầu:** `giveStarterBooks` đánh dấu luôn `sk-<id>` vào `side.done` cho 2 sách tặng, để không nhận trùng.

### 3.3 Bỏ bán sách
- `shared/logic/shop.js`: bỏ dòng `if (player.school) add(skillBookIds(player));` ở `shopItems`. Giữ `skillBookIds`, `bookFits`, `bookLine` nếu client còn dùng (kiểm tra `public/js/ui/panels/shop.js:27,50`, `actions.js:132`).
- **Giữ** `sach_mo_rong_thuong` và `sach_mo_rong_tuyet_ky` ở Lầu Trân Bảo: sau khi khôi phục giới hạn (3.5) chúng dùng được trở lại, không còn là hàng vô dụng.
- Sách đang nằm trong túi người chơi cũ vẫn đọc được. Không thu hồi.

### 3.5 Giới hạn số kỹ năng đã học (mục mới)
- `shared/data/skills/index.js`: tách hằng số theo loại: `SKILL_BASE_CAP = 5` và `SKILL_EXPAND_MAX = 2` cho thường (tối đa 7); `SKILL_BASE_CAP_ULT = 2` và `SKILL_EXPAND_MAX_ULT = 1` cho tuyệt kỹ (tối đa **3**).
- `shared/logic/skills.js:97`: `skillCap(player, ult)` = trần gốc theo loại + `min(trần mở rộng theo loại, player.skillExpand[ult ? 'ult' : 'normal'])`.
- `server/game/actions/items.js:204`: bỏ dòng `fail('Số kỹ năng học được không còn giới hạn...')` để sách mở rộng chạy lại; lúc đọc sách mở rộng phải chặn khi đã đủ trần mở rộng của loại đó (thường 2, tuyệt kỹ 1); hiện lệnh cộng không chặn trần, và sách không bị tiêu khi bị chặn.
- Chỗ đọc sách kiểm trần đã có sẵn: `items.js:180` (tuyệt kỹ), `items.js:194` (thường).
- **Người chơi cũ đang học quá trần:** giữ nguyên những kỹ năng đã có, chỉ không học thêm được (phép kiểm `>=` đã đúng cách đó). Không tự xóa kỹ năng của ai.
- Không tính vào trần: Tuyệt Phẩm (`learnedIds` đã loại `superUlt`), kỹ năng mượn qua khảm (kế hoạch 2).
- Tẩy kỹ năng ở Hội trưởng Khải giải phóng ô như trước; đổi class làm mất kỹ năng class cũ cũng trả ô.
- **Nhiệm vụ học kỹ năng không bị chặn bởi trần.** Người chơi đã đủ 5 kỹ năng vẫn làm được nhiệm vụ và nhận sách để bán / đổi; chỉ lúc **đọc sách** mới kiểm trần. Giao diện NPC chú thích "đã đầy ô học".
- **Quà chọn class / đổi class: chỉ tặng 1 sách, là kỹ năng thường yếu nhất** (cấp thấp nhất) của class đó. `giveStarterBooks` ở `progress.js:78-84` đổi `slice(0, 2)` thành `slice(0, 1)`; nó chỉ được gọi từ `setSchool` (`progress.js:112`) nên phủ cả chọn lần đầu lẫn đổi class. Không cần cơ chế chống lặp riêng: đã kiểm `setSchool` chỉ gọi từ `choose_school` (chỉ một lần, `character.js:14`), `awaken_special` (chỉ vào class đặc biệt, hiện chỉ Toàn Năng, không quay lại class nền được) và Sách Tiến Hóa Chức Nghiệp (`items.js:150`). Chuyển class là một chiều nên mỗi người chỉ nhận tối đa vài cuốn trong cả đời nhân vật. Quà vẫn nằm trong trần 5.

### 3.4 Giao dịch sách
- Kiểm tra `server/game/core/exchange.js`, `actions/market.js`: `skill_book` không phải `quest` nên đang giao dịch được. Giữ nguyên, ghi vào test.

## 4. Việc cần làm theo file
1. `shared/data/quests/side.js`: bộ sinh nhiệm vụ + trường `fee`, `skill`.
2. `shared/logic/quests.js`: luật `sideAvailable` cho nhiệm vụ kỹ năng.
3. `server/game/actions/quests.js`: `side_accept` trừ `fee`, báo thiếu vàng.
4. `server/game/core/progress.js`: `giveStarterBooks` đánh dấu `side.done`.
5. `shared/logic/shop.js`: bỏ bán sách thường (giữ Lầu Trân Bảo như cũ).
5b. Khôi phục giới hạn: `shared/data/skills/index.js`, `shared/logic/skills.js`, `server/game/actions/items.js` (mục 3.5). **Làm bước này đầu tiên**, nhỏ và độc lập.
6. `shared/data/npcs/villages.js`, 6 file map `.txt`, `shared/data/maps/chapter*.js`: NPC làng.
7. Client web: `public/js/ui/panels/npc.js` (danh sách nhiệm vụ lọc theo cấp, hiện phí), kiểm `ui.js:534`.
8. Kiểm tra: sửa `check-skill-books.js` (luật nguồn sách), thêm vào `check-quests.js` kiểm mỗi nhiệm vụ kỹ năng có quái đi tới được và sách tồn tại.

## 5. Kịch bản kiểm thử
- Người chơi mới: chọn class → có 2 sách → không thấy nhiệm vụ của 2 kỹ năng đó.
- Kỹ năng chưa đủ cấp: không hiện. Đủ cấp: hiện. Đã học: không hiện.
- Làm xong, không đọc, giao dịch sách đi: nhiệm vụ không hiện lại.
- Thiếu vàng ở bước nhận: báo lỗi, không trừ.
- Tiệm trang bị không còn sách; Lầu Trân Bảo vẫn bán sách mở rộng và đọc được.
- Học đủ 5 kỹ năng thường rồi đọc sách thứ 6: bị từ chối; đọc sách mở rộng rồi đọc lại: học được; mở quá 2 lần: bị chặn.
- Học tuyệt kỹ thứ 3 khi chưa mở rộng: bị từ chối; sau 1 sách mở rộng: học được; tuyệt kỹ thứ 4 và sách mở rộng thứ 2: bị chặn.
- Chọn class, tiến hóa chức nghiệp, mở Toàn Năng: mỗi lần nhận đúng 1 sách thường yếu nhất của class mới.
- Người chơi cũ đang có 8 kỹ năng thường: giữ nguyên cả 8, không học thêm được.
- Người chơi đầy ô vẫn nhận được sách từ nhiệm vụ.

## 6. Cần bạn quyết
1. Dùng `lao_su` ở Tân Đô I và NPC mới ở các làng, hay chỉ Tân Đô I trước?
2. Phí học bằng giá sách cũ có phù hợp không, hay miễn phí?
3. (Đã chốt) Thường tối đa 7, tuyệt kỹ tối đa 3.
3b. Sách mở rộng giữ giá 35 / 45 Linh Ngọc hay đổi?
4. Phần thưởng nhiệm vụ: chỉ sách, hay thêm exp / vàng nhỏ như phụ tuyến thường?
