# Chiến đấu do server tính

Từ nhánh `can-bang-thong-nhat`, **server là nguồn sự thật của chiến đấu**. Client (web và app Godot) chỉ gửi ý định và vẽ kết quả.

## Trước và sau

| Thứ | Trước | Sau |
|---|---|---|
| Sát thương người chơi gây ra | client tính, gửi `hit {d, c}`; server chỉ chặn nếu vượt trần | server tự tính từ chỉ số, buff, chí mạng, giáp quái; client chỉ báo `hit {u, id, w}` |
| MP, thể lực, hồi chiêu, buff | client | server (`cstate.js`, `pcombat.js`) |
| Máu người chơi, bị quái đánh | client tự kiểm va chạm rồi trừ máu, gửi `die` | server phát hiện va chạm (`mobs.js`), tính sát thương, trừ máu, báo `php` / `pdie` |
| Chết / hồi sinh | client gọi action `die` bất cứ lúc nào | action `die` chỉ chạy khi server đã xác nhận gục |
| Thuốc, hút máu, hồi máu kỹ năng | client cộng rồi báo | server cộng (cầu nối cache) |
| Hồi phục máu / MP / thể lực, hao biến hình | client | server, mỗi 100 ms |
| Thú, linh thú, bóng ma | client mô phỏng và gửi gói sát thương gộp | server mô phỏng (`assist.js`), client chỉ vẽ |
| Đòn đặc biệt của trùm (dậm đất, đạn, quét sàn, sóng) | client tự tính trúng | server (`bossatk.js`) |

## Giao thức (khi `hello.combat == 2`)

Client → server:

| Gói | Ý nghĩa |
|---|---|
| `cast {id}` | dùng kỹ năng. Server kiểm đã học / đang gắn / hồi chiêu / số lần, trừ MP và thể lực, bật buff, khiên, hồi máu |
| `swing {}` | vung vũ khí (đánh thường). Server trừ thể lực, giữ nhịp đánh |
| `hit {u, id?, w?, dir}` | đòn trúng quái `u`. `id` = kỹ năng (bỏ trống = đánh thường). `w` = nhát nào: `p` thường, `f` nhát cuối có finisher, `l` nhát cuối, `a` nhát nối, `ch` dây chuyền, `c1` / `c3` (Vạn Pháp). **Không có sát thương.** |
| `pos {..., tg}` | `tg` = uid quái chỉ định tay (âm = không) |

Server → client:

| Gói | Ý nghĩa |
|---|---|
| `ps {hp, mp, sta, mh, mm, ms, lk, dead}` | máu / MP / thể lực thật (tối đa 4 lần/giây khi có đổi) |
| `pb {l:[buff...]}` | danh sách buff đang bật |
| `php {k, d, hp, dir, push}` | mình bị đánh. `k`: `hit`, `dodge`, `phase`, `stone`, `absorb`, `laststand`, `laststand_on` |
| `pdie` | mình đã gục |
| `pheal {hp, mp}` | hồi máu / MP từ kỹ năng |
| `cast_ok {id, cd}` / `cast_no {id, why}` | kết quả dùng chiêu (`why`: mp, sta, cd, lock, rate...) |
| `ast {pets, sum}` | máu / MP / thể lực của thú và linh thú |
| `aact {k, id, u}` | một thú / bóng vừa đánh (chỉ để vẽ) |
| `pslow {ms}` | bị làm chậm |
| `bsh` / `bsx` | đạn của trùm xuất hiện / biến mất |
| `form_end {why}` | biến hình tự kết thúc (hết MP / thể lực) |
| `mhit {d, c, hp, by, src}` | quái trúng đòn (đã có, nay `d` là số server tính) |

## Mã nguồn

- `server/realtime/cstate.js`: trạng thái chiến đấu theo userId, hồi phục, buff, cầu nối với cache (`pull` trước hành động, `push` sau hành động).
- `server/realtime/pcombat.js`: `cast`, `swing`, `hit` (tính sát thương), `hurt` (nhận sát thương), `die`.
- `server/realtime/assist.js`: thú đồng hành, linh thú, bóng ma.
- `server/realtime/bossatk.js`: đòn đặc biệt của trùm.
- `server/realtime/mobs.js`: phát hiện quái lao trúng người (`hooks.mobStrike`), đòn trùm (`hooks.bossAct`).
- `server/storage/cache.js`: `setBridge` / `peekPlayer`.
- Web: `public/js/scene/svcombat.js` (xử lý gói server), sửa `combat.js`, `skills.js`, `player.js`, `boss.js`, `remote.js`, `core/realtime.js`.
- App: `src/scenes/world/LifeSystem.gd` (`on_server_msg`), `CombatSystem.gd`, `FormSystem.gd`, `NetSystem.gd`, `src/autoload/Socket.gd`.

## Kiểm thử

```
npm run check:combat       # mô phỏng trong bộ nhớ: đánh, kỹ năng, buff, bị đánh, chết, hồi phục, thú / bóng, trùm
npm run check:combat-e2e   # WebSocket thật: vào phòng, swing / hit, cast, quái lao trúng người, chết
```

App: `tools/tests/svcombat_test.gd`, `combat_test.gd` (chế độ cũ), `calc_check.gd`, `balance_check.gd`.

## Giới hạn đã biết

- **Vị trí vẫn do client báo** (`pos`); server chỉ dùng để kiểm tầm đánh và va chạm, chưa kiểm tốc độ di chuyển.
- **Hình học đòn đánh do client báo**: client quyết định đòn trúng quái nào; server kiểm tầm xa, nhịp (`swing`, `cast`) và số đòn mỗi giây.
- **Thú / linh thú / bóng ma** không có vị trí trên server: coi như luôn trong tầm khi mục tiêu cách chủ dưới 700 × 360 px, cộng 0,5 giây chạy tới mỗi lần đổi mục tiêu.
- **Đòn trùm**: số liệu bê từ client cũ; vùng nổ tính theo vị trí người chơi lúc nổ. Hiệu ứng trọng lực giai đoạn 3 của trùm Thiên vẫn do client diễn.
- **Độ trễ**: số sát thương hiện sau một vòng mạng (không còn dự đoán ở client).
- **Client cũ** (không hiểu `combat: 2`) không chơi đúng được: máu và buff do server giữ.
- **Chế độ chơi riêng lẻ** của web (mất WebSocket) vẫn chạy luật cũ ở client; app yêu cầu server.
- Chưa chạy thử trong game thật với nhiều người chơi; kiểm bằng script mô phỏng và WebSocket giả lập.
