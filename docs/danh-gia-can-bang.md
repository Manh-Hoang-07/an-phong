# Đánh giá cân bằng: kinh nghiệm, chỉ số, quái, thú, linh thú, bóng ma

Số liệu lấy bằng cách nạp `shared/` và chạy công thức thật (`calcStats`, `monCurve`, `shadowStats`, `summonLevelStats`...).
Giả định: người chơi mặc đủ bộ cùng cấp, phẩm Hiếm +6 (T2), điểm tiềm năng chia 40% STR / 30% VIT / 15% AGI / 15% SPI.
Mốc gear khác: T1 = phẩm Thường +0, T3 = Huyền thoại +12. Chưa tính kỹ năng có hiệu ứng đặc biệt, né đòn, hay hành vi AI quái.
Các ví dụ so sánh với game khác chỉ là định tính, không có số liệu chính xác của game đó.

## 1. Kinh nghiệm

- Công thức: `expToNext = 40 × cấp^1.7`. Tổng từ cấp 1 đến 100 là 3,67 triệu.
- Quái thường cho exp bằng `expToNext / (10 + 0,2 × cấp)`. Số quái cần hạ mỗi cấp chỉ từ 12 (cấp 10) đến 30 (cấp 100).
  Cả game cần khoảng 2.000 quái thường.
- Dữ liệu quái thường khớp đường cong (lệch tối đa 15%). Phần này nhất quán.
- Chuỗi 100 nhiệm vụ chính chỉ cần hạ 629 quái, gần hết là trùm hoặc thủ lĩnh, và đưa nhân vật lên khoảng cấp 89.
  Exp từ hạ quái nhiệm vụ là 2,31 triệu, chiếm 63% tổng exp cần có.
- Trùm đầu game cho nhiều hơn một cấp:

  | Trùm | Exp một lần hạ | Exp lên cấp tiếp |
  |---|---|---|
  | Thạch Vương, cấp 12 | 5.500 | 2.733 |
  | Lam Sương, cấp 15 | 7.675 | 3.994 |

  Sau cấp 60 thì một trùm chỉ còn khoảng 0,8 cấp.
- Hiệu quả exp theo máu: tinh anh ×6 exp cho ×10 máu, thủ lĩnh ×20 cho ×100 (nhân hệ số dốc), trùm ×25 cho ×200 (nhân hệ số dốc).
  Từ cấp 70, đánh quái càng "xịn" càng lãi ít exp trên mỗi máu. Tinh anh chỉ đạt 60% hiệu suất quái thường, thủ lĩnh 20%, trùm 12,5%.
- Lệch cấp: quái thấp hơn 5 cấp trở lên chỉ cho 40% exp, thấp hơn 8 cấp trở lên cho 10%. Quái cao hơn người chơi không được thưởng thêm.

## 2. Chỉ số nhân vật (T2, đánh thường vào quái thường cùng cấp)

| Cấp | Máu | Công | Thủ | Số đòn hạ quái | Số đòn quái hạ mình |
|---|---|---|---|---|---|
| 10 | 1.518 | 152 | 88 | 4,3 | 16 |
| 50 | 8.860 | 811 | 552 | 4,1 | 13,6 |
| 100 | 22.261 | 1.593 | 1.345 | 3,5 | 13 |

(Kiếm Sĩ.) Thiết kế mục tiêu "khoảng 5 đòn hạ quái, quái đánh ~7% máu" được giữ ổn từ cấp 5 đến 100. Không có vách đá khi đổi bộ trang bị.

Vấn đề:
1. **Trang bị chiếm phần lớn chỉ số.** Cấp 100 Kiếm Sĩ không đồ có 7.000 máu, 852 công, 401 thủ. Có đồ T2 thì 22.261 / 1.593 / 1.345, tức đồ đóng góp 69% máu, 47% công, 70% thủ.
   Vì vậy khác biệt giữa các class bị san phẳng: Tanker chỉ hơn Kiếm Sĩ 11% máu và 14% thủ.
2. **Chênh lệch đồ rất rộng.** Cấp 100: T1 chịu 8 đòn, T2 chịu 13 đòn, T3 chịu 22,7 đòn. Công T3 gấp 1,54 lần T1.
3. **Chí mạng chạm trần 60% quá sớm.** Cung Thủ và Sát Thủ chạm ở cấp 50, mọi class ở cấp 90. Sau đó dòng phụ chí mạng và điểm AGI vô dụng.
   Client còn kẹp tỉ lệ 90% trong khi chỉ số trang bị kẹp 60%.
4. **Điểm tiềm năng lệch giá trị.** Cấp 100: một điểm STR cho +0,126% sát thương; một điểm VIT cho +0,045% máu.
   SPI nâng `skillMul` với công thức `1 + SPI/(SPI+150)`, lợi hơn STR cho class dùng kỹ năng. VIT và AGI gần như thua mọi lựa chọn.
5. **Biến hình (Ấn I đến V) thực chất miễn phí.** Hao 1 đến 5 năng lượng và thể lực mỗi giây, nhưng hồi thể lực 12/giây đã bù đủ, hồi MP ≥ 0,5% tối đa/giây cũng bù.
   Vậy ai cũng bật vĩnh viễn. Ấn V ở cấp 100: máu ×2,6 (22k lên 58k), công ×2,7 (1.593 lên 4.301). Số đòn quái hạ mình từ 13 lên 48; số đòn hạ quái từ 3,5 xuống 1,3.
   Mở khóa cấp 20/40/60/80/100 theo đúng nhịp, nhưng chúng là chỉ số nền chứ không phải thưởng có đánh đổi.
6. **Cân bằng class (đánh thường + kỹ năng bền vững, cấp 100):**

   | Class | Đánh thường | Kỹ năng |
   |---|---|---|
   | Kiếm Sĩ | 5.332 | 7.135 |
   | Sát Thủ | 5.904 | 7.109 |
   | Cung Thủ | 4.035 | 5.389 |
   | Pháp Sư | 3.654 | 5.833 |
   | Tanker | 4.503 | 4.427 |
   | Trị Liệu | 2.849 | 2.947 |
   | Triệu Hồi | 3.203 | 2.673 |

   Tanker mất chưa tới 20% sát thương so với Kiếm Sĩ nhưng có thêm máu, thủ và hút máu. Sát Thủ ≥ Kiếm Sĩ về sát thương, thêm tốc chạy +15%.
   Kỹ năng đốt khoảng 50 MP/giây trong khi bể MP chỉ 2.300 đến 4.100 và hồi rất chậm ngoài giao chiến, nên phải dùng bình năng lượng.

## 3. Quái

- Quái thường nằm đúng đường cong: HP 130 lên 6.700, ATK 17 lên 3.500, DEF = 2 + 1,6 × cấp.
- **Phòng thủ quái gần như vô nghĩa:** `def/(def+60+12×cấp)` luôn chỉ khoảng 9 đến 12% ở mọi cấp. Những cơ chế "xuyên giáp", "phá giáp", `resist` thêm rất ít sát thương.
- **Hệ số hạng bị bỏ ở chương 6 đến 10:** `grades.js` ghi tinh anh ATK/DEF ×1,2 và thủ lĩnh ×1,4/×1,3, nhưng dữ liệu cho thấy tinh anh dưới cấp 50 có tỉ lệ 1,20, từ cấp 55 trở lên chỉ 1,00. Thủ lĩnh cấp 26 và 48 là 1,40, cấp 58 trở lên là 1,00. Trùm luôn 1,7 (trùm cuối cấp 50 là 2,0).
  Có thể cố ý, nhưng không khớp ghi chú.
- Thủ lĩnh và trùm cấp 100 (đã dốc xong) có 658.000 và 1,34 triệu máu. Ví dụ hạ trùm cấp 100: Kiếm Sĩ ~100 giây, Cung Thủ ~140 giây, Trị Liệu ~230 giây. Trùm đánh 4 đến 6 đòn là chết (T2), nên cần né; ổn.
- Chỉ có 74 loại quái (38 thường, 16 tinh anh, 7 thủ lĩnh, 13 trùm) cho 59 bản đồ. Mọi quái cùng cấp có HP/ATK/DEF như nhau, khác biệt chỉ ở tốc độ và kiểu tấn công.

## 4. Thú đồng hành (`MOUNTS`, mã quà tặng)

- Chỉ số cố định, không lên cấp: máu 2.200 đến 3.400, công 170 đến 240.
- Sát thương khoảng 175/giây ở mọi cấp, so với người chơi: cấp 10 khoảng 45% (Tri Liệu thì hơn), cấp 50 khoảng 7%, cấp 100 chỉ 3%.
- Chỉ nhận 18% sát thương người chơi chịu chia đều cho các thú, nên gần như không bao giờ chết. Trang bị thú cộng tối đa khoảng 20% công cho dây cương, vẫn không đủ.
- Hợp lý như thú "tặng khi mới chơi", nhưng sau cấp 30 chỉ còn là đồ trang trí.

## 5. Linh thú (Triệu Hồi Sư, `SUMMONS`)

- Chỉ số theo đường cong thú, cấp tối đa bằng cấp chủ, nhân (1 + 0,12 × (cấp th5 − 1)): ở th5 cấp 10 là ×2,08.
- Cấp 100, th5 cấp 10: Linh Hồ 15.900 máu / 1.102 công, sát thương đánh thường ~920/giây, kỹ năng thêm ~2.600/giây. Khoảng 70% công và 70% máu người chơi, tức bằng một người chơi thứ hai.
- Mỗi lần chỉ gọi một con. Kinh nghiệm lên cấp: 23 đến 36 quái mỗi cấp, chậm hơn chủ (12 đến 30) nhưng theo kịp.
- Cân bằng ổn so với class triệu hồi trong các game khác (thú chiếm phần đáng kể sát thương, nhưng không áp đảo). Khác biệt giữa 4 loài hợp lý: Linh Hồ sát thương, Linh Thằn máu.

## 6. Bóng ma (Tử Linh Thuật Sư)

Đây là điểm mất cân bằng lớn nhất.

- Bóng dùng NGUYÊN ATK của quái (`shadowAtk`), nhưng ATK quái được chỉnh theo máu người chơi (mục tiêu "7% máu mỗi đòn"), không theo công người chơi.
- Hệ quả: cấp 100, ATK quái 3.500 so với công người chơi 1.593 (gấp 2,2 lần). Mỗi bóng đánh ×0,82 mỗi 1,25 giây, 7 bóng cho 14.241/giây,
  trong khi chính người chơi đánh thường 2.639/giây.
- Tỉ lệ bóng so với người chơi tăng theo cấp: 2,2 lần ở cấp 10, 3,6 lần ở cấp 50, 5,4 lần ở cấp 100.
  Tổng sát thương (bóng + người + linh thú) của Tử Linh ước tính gần gấp 1,5 lần Kiếm Sĩ, mà bóng không tốn MP, thể lực, không bị đánh trúng.
- Bóng lên cấp rất chậm: mỗi cấp bóng cần 150 đến 230 lần hạ quái (exp chia cho 7 bóng, người chơi hạ chỉ cho 50%), vì thế sức mạnh bóng thực sự quyết định bởi quái bị thu phục (cấp, ATK).
- Điều kiện thu phục: chỉ quái thường và tinh anh, không trùm/thủ lĩnh. Tinh anh cho HP gấp 10 nhưng DPS gần như không khác quái thường. Chỉ bóng tinh anh chương 1 đến 5 có ATK ×1,2.
- **Dung hợp 20 bóng:** cấp 100 cộng +1,34 triệu máu, +70.000 MP, +3.240 thể lực, +3.440 thủ trong 60 giây (hồi 240 giây), mất toàn bộ bóng.
  Thực chất tác dụng là giáp: giảm sát thương từ 50% lên mức trần 75%. Máu và MP hiện tại không tăng, chỉ tăng trần. Con số quá phô trương nhưng hiệu ứng thật vừa phải.
  Cần kiểm lại: nếu bình thuốc/hồi theo % thì +1,34 triệu máu sẽ bị lợi dụng (hiện bình là số cố định, nên chưa phải vấn đề).

So sánh: trong Solo Leveling: Arise, shadow soldier là nhân vật cần nâng cấp bằng tài nguyên, kho có giới hạn, mỗi trận chỉ ra một số ít.
Ở các game minion kiểu ARPG (ví dụ Necromancer trong Diablo 3 hoặc Path of Exile), sát thương minion thường tính theo cấp/gear của chủ và các hệ số riêng, chứ không đặt bằng ATK quái.

## 7. Đề xuất ưu tiên

1. **Bóng ma:** đổi `shadowAtk` thành `ATK quái × k` với k ≈ 0,3 đến 0,4, hoặc quy ra theo ATK người chơi (ví dụ 0,25 đến 0,4 × ATK chủ × hệ số hạng), để 7 bóng chỉ bằng khoảng 60 đến 100% DPS người chơi. Cho tinh anh ATK/HP cao hơn bóng thường để có lý do bắt tinh anh.
2. **Biến hình:** thêm cái giá thật (hao nặng hơn, hồi bị khóa khi biến, hoặc giới hạn thời gian + hồi chiêu), hoặc coi đây là chỉ số nền và giảm hệ số.
3. **Trần chí mạng 60%:** nâng trần hoặc cho thêm "sát thương chí mạng" làm chỉ số để dòng phụ không vô dụng.
4. **Phòng thủ quái:** tăng DEF quái (ví dụ `4 × cấp`) để phá giáp/xuyên giáp có ý nghĩa, hoặc bỏ các cơ chế đó.
5. **Hệ số hạng ch6 đến 10:** thống nhất cho tinh anh/thủ lĩnh theo `grades.js`, hoặc sửa ghi chú.
6. **Thú đồng hành:** cho lên cấp theo cấp chủ (dùng `PET_CURVE`) hoặc thành đồ cosmetic rõ ràng.
7. **Tốc độ lên cấp:** nếu muốn game dài hơn, nâng hệ số `expKills` (10 + 0,2 × cấp) lên vài lần ở cấp cao hoặc giảm exp trùm đầu game.
8. **Class:** giảm thủ/sát thương Tanker, hoặc giảm Sát Thủ để không vượt Kiếm Sĩ; Trị Liệu/Triệu Hồi cần kỹ năng mạnh hơn nếu muốn chơi solo.

## 8. Đã áp dụng (nhánh can-bang-thong-nhat)

Mọi thứ nay suy ra từ `shared/balance.js`; xem README mục *Cân bằng sức mạnh*. Kiểm tra: `npm run check:balance`.

- **Quái:** HP / ATK / DEF / exp sinh từ cấp + hạng (một bảng `GRADE` cho cả 10 chương). DEF quái tăng để giáp chặn 10% (cấp 1) → 35% (cấp 100), HP được bù để số đòn hạ quái không đổi.
- **Độ khó tăng dần:** số đòn hạ quái 4,8 → 6,9; số quái / cấp 8 → 60; % máu mất mỗi đòn quái 7% → 9,5%.
- **Kinh nghiệm:** exp quái = `expToNext / killsPerLevel`; theo hạng = (hệ số máu)^0,65. Làm hết nhiệm vụ chính tới khoảng cấp 75.
- **Trang bị / class / điểm:** chỉ số trang bị thường sinh từ ngân sách theo bộ; class dùng trọng số vai trò (`ROLE`) lên phần chỉ số gốc; mỗi điểm tiềm năng là tỉ lệ cố định của chỉ số chuẩn.
- **Thú, linh thú, bóng ma:** tỉ lệ cố định của chỉ số chuẩn. Bóng ma không còn lấy nguyên ATK quái (7 bóng ≈ 1 lần sát thương đánh thường của chủ); thú đồng hành lớn theo cấp chủ.
- **Chí mạng:** chí mạng% trên đồ giảm còn 60%; thêm chỉ số Sát thương chí mạng (dòng phụ `critdmg`, cộng vào hệ số chí mạng ở cả client và server).
- **Nhiệm vụ phụ:** cả 28 nhiệm vụ nay tính exp = tỉ lệ cố định của `expToNext(cấp)` theo loại việc (`SIDE_KIND` trong `quests/side.js`), không còn số viết tay.
- **Biến hình:** hệ số giảm (Ấn V: máu ×1,9, công ×2,1), hao năng lượng theo % MP tối đa, có hồi chiêu sau khi tắt (15 đến 40 giây, server kiểm).
- **Vàng, giá, nâng cấp, đá:** vàng rơi theo một đường cong liên tục (`goldPerKill`, không còn bước nhảy ở chương 6) nhân hệ số hạng; giá trang bị thường = 25 lần vàng một quái cùng cấp nhân hệ số ô.
  Mỗi cấp +, giá trị tính theo bước nhảy giữa hai bộ đồ để +12 ≈ 1,5 bậc bộ (×1,25 đến ×2,05 tuỳ cấp, trước đây luôn ×1,96). Phí nâng cấp quy ra số lần hạ quái (kỳ vọng lên +12 khoảng 150 lần ở cấp 10, khoảng 600 ở cấp 100).
  Đá cường hóa dùng chung một đơn vị (đá trung = 3, cao = 9, thần thoại = 27 đá thường), quái thường / tinh anh / thủ lĩnh rơi đá theo cấp, giá đá ở tiệm theo cấp người chơi. Dòng phụ máu / năng lượng / công / thủ bằng 5–12% ngân sách bộ đồ cùng cấp.
- **Thuốc, tiền thưởng, dịch vụ:** lượng hồi thuốc = 30% máu (80% năng lượng) chuẩn ở cấp mục tiêu của bậc, giá theo đường cong vàng. Vàng thưởng nhiệm vụ chính / phụ / ngày / tuần, phí tẩy điểm kỹ năng, phí dịch chuyển, giá trang bị thú đều quy ra số lần hạ quái cùng cấp (`questGold`, `resetPointsCost`, `teleportCost` trong `balance.js`).
- **Class:** Cung Thủ ×1,15, Pháp Sư ×1,1, Tanker ×1,25, Trị Liệu ×1,5 sát thương kỹ năng để sát thương tổng cấp 100 nằm trong 0,5 đến 1,0 lần Kiếm Sĩ.

- **Chiến đấu do server tính:** sát thương, MP, thể lực, hồi chiêu, buff, máu, bị quái đánh, chết, thú / bóng ma, đòn trùm đều nằm ở server; xem [chien-dau-server.md](chien-dau-server.md).
