# App Godot: việc cần sửa sau đợt cân bằng thống nhất

**Tên gợi ý khi đưa vào kế hoạch app (Tab "Việc cần làm"):** *Đồng bộ công thức và dữ liệu với `shared/balance.js`*

**Mô tả ngắn:** Server và web đã đổi cách tính chỉ số nhân vật, quái, trang bị, nâng cấp, thú, bóng ma, vàng và đá. App phải xuất lại dữ liệu, port các công thức mới sang GDScript và so khớp bằng bộ kiểm thử vàng, nếu không chỉ số hiển thị và sát thương gửi lên server sẽ lệch (server chặn đòn vượt trần).

> **Trạng thái:** đã áp dụng vào `D:\Source\AnPhong-App` (xem `docs/CAN_BANG.md` của app). `calc_check` (125 ca) và `balance_check` (219 phép so) đều `lech=0`.

Nhánh web / server: `can-bang-thong-nhat`. Nguồn duy nhất của cân bằng: `shared/balance.js`.

---

## 1. Xuất lại dữ liệu (làm trước)

```
node server/tools/export-gamedata.js
```

File `gamedata.json` nay có thêm (đã sửa `server/tools/export-gamedata.js`):

| Khóa | Nội dung |
|---|---|
| `BALANCE` | `REF` (chỉ số chuẩn theo cấp), `KNOB`, `GRADE`, `FINAL`, `GRADE_RAMP`, `EXP_POW`, `BASE_FRAC`, `POINT`, `UPGRADE_PER_PLUS` (10 phần tử theo bộ đồ), `STONE_MUL`, `STONE_VALUE`, `GOLD`, `PET_CURVE`, `PET_FRAC`, `COMPANION_FRAC`, `SHADOW_FRAC`, `SUMMONS`, `MOUNTS`... |
| `AWAKENS` | Biến hình: hệ số, `drain`, `drainPct`, `cd` |
| `WEAPON_TYPES`, `STAMINA`, `REGEN` | Dùng để tính đòn đánh, thể lực, hồi phục |
| `CONSTANTS` | Thêm `CRIT_BASE`, `CRIT_CAP`, `CRIT_DMG_CAP` |
| `GOLDEN` | 32 ca kiểm thử: nhân vật + đồ đầu vào và chỉ số server tính ra |

`ITEMS`, `MONSTERS`, `SCHOOLS` đã chứa số liệu sinh sẵn (chỉ số đồ, máu / công / thủ / vàng / đá rơi của quái, `role` và `bonus` của class). App chỉ cần đọc, **không** tự tính lại chúng.

`dataHash` đã đổi, nên app cũ sẽ bị chặn bởi kiểm tra phiên bản nếu có.

---

## 2. Công thức phải port sang GDScript

Các hàm dưới đây nằm ở `shared/logic/player.js`, `shared/logic/items.js`, `shared/balance.js`.

### 2.1 Chỉ số nhân vật (`calcStats`)

Với class đã chọn (không phải chưa chọn class cấp 1–4):

```
base[k]  = ref(k, lv) * BASE_FRAC[k] * SCHOOLS[school].role[k] * (evolved ? EVOLUTION_MUL : 1)
maxHp    = base.hp  + vit * POINT.hp  * ref("hp",  lv) + eq.hp
maxMp    = base.mp  + spi * POINT.mp  * ref("mp",  lv) + eq.mp
atk      = base.atk + str * POINT.atk * ref("atk", lv) + eq.atk
def      = base.def + vit * POINT.def * ref("def", lv) + eq.def      # không còn floor(vit * 0.8)
```

- `ref(k, lv)` = nội suy tuyến tính bảng `BALANCE.REF[k]` (hàm `interp` đã port).
- Chưa chọn class (cấp 1–4): giữ công thức cũ (`NOVICE_CURVE`, str ×2, vit ×10 máu, spi ×6, def `floor(vit*0.8)`).
- `sc.bonus.skillPower` nay có ở Cung Thủ 1,15, Pháp Sư 1,1, Tanker 1,25, Trị Liệu 1,5 (đã nằm trong `SCHOOLS`, vẫn nhân vào `skillMul` như cũ).
- **Chỉ số mới `critDmg`** = `min(120, eq.critdmg)`. Thêm `critdmg` vào bảng cộng chỉ số trang bị (dòng phụ mới "Sát thương chí mạng").

### 2.2 Sát thương chí mạng

```
crit_mul = (Cung Thủ ? 1.8 : 1.6) + critDmg / 100
Sát Thủ, chí mạng đầu tiên sau kỹ năng lướt: 2.5 + critDmg / 100
```

(Đã lỗi thời: từ nhánh chiến đấu do server tính, server tự tính sát thương; xem `docs/chien-dau-server.md`.)

### 2.3 Chỉ số một món đồ sau nâng cấp (`instStats`)

```
set      = min(10, floor((item_level - 1) / 10) + 1)
mult     = roll * QUALITY_MUL[q] * (1 + UPGRADE_PER_PLUS[set - 1] * plus) * nhiem_mul
```

Trước đây là `1 + 0.08 * plus` cho mọi cấp. Chí mạng trên đồ vẫn là số cố định, không nhân.

### 2.4 Chi phí nâng cấp, đá, giá

```
gold_per_kill(L)   = interp(BALANCE.GOLD, L)
upgrade_gold       = round(gold_per_kill(lv_do) * interp(UPGRADE_KILLS, lv_do) / (UPGRADE_FAIL_FACTOR * 650) * (plus+1)^2)
upgrade_stones     = max(1, round(ceil((plus+1)/3) * STONE_MUL[set - 1]))
stone_total        = tổng STONE_VALUE[id] * qty trong túi   # trung 3, cao 9, thần thoại 27
gia_da_o_tiem(id)  = max(80, round(gold_per_kill(cap_nguoi_choi) * 0.4)) * STONE_VALUE[id]
phi_dich_chuyen    = max(30, round(gold_per_kill(cap) * 8))   # về Hiệp Hội vẫn miễn phí
phi_tay_diem       = max(10, round(gold_per_kill(cap) * 50))
```

Các vật phẩm đá có trường `stoneId` trong `ITEMS`; dùng nó để biết món nào áp dụng giá động.
Server trừ đá theo thứ tự: thường trước, rồi đá bậc cao, phần dư trả lại đá thường. App chỉ cần hiển thị `stone_total` và gửi action như cũ.

### 2.5 Quái

`MONSTERS` đã có `hp`, `atk`, `def`, `exp`, `gold` sinh sẵn. Hai hàm còn phải port:

```
hp_that   = round(hp * GRADE[hang].hp * ramp * (finalBoss ? FINAL.hp : 1))
ramp      = (hang là thủ lĩnh / trùm) ? interp(GRADE_RAMP, level) : 1
exp_that  = exp * pow(GRADE[hang].hp * ramp * (finalBoss ? FINAL.hp : 1), EXP_POW)
```

(`hang` suy ra từ cờ `boss` / `finalBoss` / `leader` / `elite` như hàm `gradeOf`.)

### 2.6 Thú, linh thú, bóng ma

- `PET_CURVE` đã đổi (nay bằng `PET_FRAC` × `REF`); linh thú vẫn dùng `summonLevelStats` cũ nhưng với đường cong mới.
- **Thú đồng hành lớn theo cấp chủ**, không còn chỉ số cố định:
  `maxHp = interp(PET_CURVE.hp, lv) * COMPANION_FRAC * (mount.stats.hp / trung_binh_hp_cac_loai)`, công và thủ tương tự. `maxMp`, `maxSta` vẫn lấy từ `mount.stats`.
- **Bóng ma** (`shadowStats`), `lv` là cấp bóng:
  ```
  atk = ref("atk", lv) * SHADOW_FRAC.atk * GRADE[hang].atk
  hp  = round(ref("hp", lv) * SHADOW_FRAC.hp * sqrt(GRADE[hang].hp))
  def = round(ref("def", lv) * SHADOW_FRAC.def * GRADE[hang].def)
  ```
  Không còn dùng nguyên ATK quái. Dung hợp: `mp += ref("mp", lv) * SHADOW_FRAC.mp`, `sta += (STAMINA.base + STAMINA.perLevel * (lv - 1)) * SHADOW_FRAC.sta`.
- Công thức exp lên cấp của linh thú / bóng ma dùng `COMPANION_EXP` (`summon: 60`, `shadow: 25`, `pow: 1.5`).

### 2.7 Biến hình

- Hệ số ấn đã giảm (Ấn V: máu ×1,9, công ×2,1); đọc từ `AWAKENS`.
- Hao năng lượng mỗi giây = `max(drain, round(maxMp * drainPct / 100))`; hao thể lực vẫn `drain`. Hồi phục vẫn chạy (thực nhận = hồi − hao).
- **Hồi chiêu:** sau khi tắt (kể cả tự hết) phải chờ `AWAKENS[tier].cd` giây. Server lưu mốc ở `player.formCdUntil` (mili giây). App không bật khi `now < formCdUntil`; server từ chối action `form_toggle` bằng lỗi "Biến hình đang hồi chiêu".

---

## 3. Thay đổi giao thức và dữ liệu cần biết

| Mục | Thay đổi |
|---|---|
| Trường người chơi mới | `formCdUntil` (số, ms). |
| Vật phẩm | Thuốc đổi lượng hồi và giá; đá có `stoneId`; vật phẩm trang bị `stats` đã sinh lại (không còn số viết tay). |
| Quái | Vàng rơi theo đường cong vàng; bảng rơi đá do hệ thống sinh (trùm giữ bảng riêng). |
| Phần thưởng | Vàng nhiệm vụ chính / phụ / ngày / tuần tính lại; kinh nghiệm nhiệm vụ phụ theo `SIDE_KIND`. Server vẫn là nơi tính thật, app chỉ hiển thị. |
| Dòng phụ | Thêm `critdmg` (Sát thương chí mạng). Các dòng hp / mp / atk / def có khoảng giá trị mới. |
| `upgrade` action | Server tính phí theo cấp món đồ; app phải hiển thị đúng `upgrade_gold` / `upgrade_stones` ở trên. |

---

## 4. Giao diện cần cập nhật

- Bảng nhân vật: thêm dòng **Sát thương chí mạng**; mô tả điểm tiềm năng theo cấp (mỗi điểm = `POINT[k] * ref(k, lv)`: `+x tấn công`, `+y máu, +z phòng thủ`, `+w năng lượng`).
- Thợ rèn: hiện phí và đá theo công thức mới, tổng đá quy ra đá thường.
- Cửa hàng: giá đá theo cấp; giá đồ đọc từ `ITEMS` (đã sinh).
- Biến hình: hiện đếm ngược hồi chiêu; thanh năng lượng hao theo % MP tối đa.
- Trạm dịch chuyển và tẩy điểm: phí theo cấp.
- Mô tả vật phẩm / dòng phụ: dùng tên "Sát thương chí mạng".

---

## 5. Kiểm thử bắt buộc trước khi phát hành

1. Xuất `gamedata.json` mới, kiểm `dataHash` khớp `/api/version` (khi đã có).
2. Chạy bộ **`GOLDEN`**: dựng nhân vật từ `points` + `equip`, gọi hàm `calc_stats` GDScript, so với `expect` (sai lệch tối đa 1 đơn vị do làm tròn; `skillMul` sai tối đa 0,0001).
3. So sánh vài giá trị mẫu cho: `upgrade_gold`, `upgrade_stones`, `stone_total`, `hp_that` và `exp_that` của một trùm, `shadowStats`, `companionStats`.
4. Chơi thử đánh thường và kỹ năng trên bản đồ có người chơi web cùng lúc, kiểm tra server không chặn đòn (xem mục "Di chuyển và đòn đánh do client báo" trong Tab 1).

Công cụ kiểm tra phía server để đối chiếu: `npm run check:balance` (56 kiểm tra), `npm run check:awaken-regen`.
