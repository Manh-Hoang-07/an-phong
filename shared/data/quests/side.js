/*
 * Nhiệm vụ phụ tuyến.
 */
(function (G) {
  'use strict';

  // ---------------------------------------------------------------- Phụ tuyến
  // req: danh sách nhiệm vụ chính / phụ tuyến phải hoàn thành trước.
  // obj dùng cùng định dạng với nhiệm vụ chính: kill / collect / visit / level.
  // Thưởng thêm: bagPlus (+10 ô túi), shopDiscount (giảm giá), perk, unlockShop, title (danh hiệu).
  // Kinh nghiệm phụ tuyến = tỉ lệ cố định của expToNext(cấp) theo loại việc (cùng cơ chế với nhiệm vụ chính / ngày / tuần).
  //   collect: nhặt / gặp   hunt: hạ quái thường   elite: tinh anh / nhiều quái   boss: thủ lĩnh / chuỗi khó
  const SIDE_KIND = { collect: 0.12, hunt: 0.1, elite: 0.15, boss: 0.2 };
  const sx = (level, kind) => Math.round(G.expToNext(level) * SIDE_KIND[kind]);
  const SIDE_QUESTS = [
    // ---- Đội Bình Minh (Vy), mở sau c3q8
    { id: 'p1-4', name: 'Người thứ tư', npc: 'vy', req: ['c3q8'],
      start: [
        'Vy: Sau chuyện ở Kho bạc, tôi đã gặp lại Lam Sương. Cô ấy không còn là kẻ thù.',
        'Vy: Cô ấy nói đội Bình Minh chưa từng chết. Chỉ là chúng tôi đã quên cách sống cùng nhau.',
        'Vy: Đây là huy hiệu của đội. Từ hôm nay, nó thuộc về cậu. Đừng để nó rơi vào tay Hắc Nguyệt.',
      ],
      end: [
        'Vy: Đội Bình Minh không còn ai. Nhưng ít nhất, chúng tôi đã có người nhớ đến họ.',
        '[Hệ thống] Nhận nội tại: Đồng Đội Bình Minh.',
      ],
      obj: { visit: ['vy'] },
      reward: { exp: sx(25, 'collect'), gold: G.questGold(25, 'collect'), items: [['huy_hieu_binh_minh', 1]], perk: 'binh_minh' } },

    // ---- Cửa hàng mở rộng (Chủ tiệm Tư), mở sau chương 1
    { id: 'p2-1', name: 'Hàng thất lạc', npc: 'tap_hoa', req: ['q10'],
      start: [
        'Tư: Cậu đến đúng lúc! Lô hàng mới của tôi bị quái tha mất khi đi ngang Rừng Sương.',
        'Tư: Kiện hàng nào cũng có dấu đỏ của tiệm. Nhặt lại giúp tôi năm kiện, tôi giảm giá cho!',
        'Tư: Mà này, đừng kể với Bảo bên kho nhé. Hắn sẽ cười tôi cả tháng.',
      ],
      end: ['Tư: Ha! Đủ cả! Từ hôm nay, khách quen của Tư được giảm 10% mọi món.', 'Tư: Cầm lấy ít xu, coi như tiền công. Lần sau nhớ ghé!'] ,
      obj: { collect: { hang_that_lac: 5 } },
      reward: { exp: sx(10, 'collect'), gold: G.questGold(10, 'collect'), shopDiscount: 0.1 } },
    { id: 'p2-2', name: 'Chuyến hàng cuối', npc: 'tap_hoa', req: ['p2-1'],
      start: [
        'Tư: Lô hàng cuối nằm sâu trong cổng hạng C. Tôi già rồi, không dám vào.',
        'Tư: Tìm thêm tám kiện nữa. Xong chuyến này, tôi sẽ giảm giá 20% cho cậu và mở thêm hàng mới.',
      ],
      end: ['Tư: Tốt lắm! Từ giờ cậu là khách VIP của tiệm. Giảm 20%, nhớ đừng nói giá cho ai khác.', 'Tư: Mà này, nếu thấy món gì lạ trong cổng, mang về đây. Tôi trả giá cao.'] ,
      obj: { collect: { hang_that_lac: 8 } },
      reward: { exp: sx(16, 'collect'), gold: G.questGold(16, 'collect'), items: [['da_cuong_hoa_trung', 2]], shopDiscount: 0.2 } },

    // ---- Kho chật quá (Quản kho Bảo), mở sau c2q2
    { id: 'p3-1', name: 'Kho chật quá (1)', npc: 'thu_kho', req: ['c2q2'],
      start: [
        'Bảo: Kho của Hiệp Hội chật kín rồi. Tôi dọn ba ngày nay vẫn chưa thấy chìa khóa dự phòng.',
        'Bảo: Chắc nó rơi trong Đầm Lầy Mục lúc tôi đi kiểm kê. Nhặt giúp tôi sáu chiếc, tôi sẽ sửa lại kho cho cậu.',
      ],
      end: ['Bảo: Đây rồi! Từ hôm nay cậu được thêm 10 ô túi. Đừng nhồi nhét quá, hỏng hết đồ đấy.'] ,
      obj: { collect: { chia_khoa_kho: 6 } },
      reward: { exp: sx(12, 'collect'), gold: G.questGold(12, 'collect'), bagPlus: 1 } },
    { id: 'p3-2', name: 'Kho chật quá (2)', npc: 'thu_kho', req: ['p3-1'],
      start: [
        'Bảo: Kho vẫn chật. Cậu mang về nhiều đồ quá rồi đấy.',
        'Bảo: Tôi tìm thấy bản vẽ mở rộng tầng hai. Cần thêm tám chìa khóa nữa để mở cửa kho phụ.',
      ],
      end: ['Bảo: Xong! Thêm 10 ô nữa. Cậu mà làm hỏng kho là tôi bắt đền đấy.'] ,
      obj: { collect: { chia_khoa_kho: 8 } },
      reward: { exp: sx(14, 'collect'), gold: G.questGold(14, 'collect'), bagPlus: 1 } },
    { id: 'p3-3', name: 'Kho chật quá (3)', npc: 'thu_kho', req: ['p3-2'],
      start: [
        'Bảo: Tầng kho cuối cùng. Nếu mở được, cậu sẽ có chỗ chứa đồ thoải mái đến hết đời thợ săn.',
        'Bảo: Mười chìa khóa nữa. Tôi tin cậu.',
      ],
      end: ['Bảo: Thành công! Túi cậu giờ rộng gấp đôi người thường. Đừng khoe với Hội trưởng, ông ấy sẽ bắt tôi dọn kho tiếp.'] ,
      obj: { collect: { chia_khoa_kho: 10 } },
      reward: { exp: sx(16, 'collect'), gold: G.questGold(16, 'collect'), bagPlus: 1 } },

    // ---- Thuốc chữa nhiễm đỏ (Dược sư Lan), mở sau c2q2
    { id: 'p5-2', name: 'Thuốc chữa nhiễm đỏ', npc: 'ba_thuoc', req: ['c2q2'],
      start: [
        'Lan: Em trai tôi bị nước đỏ nhiễm vào người, thuốc thường không chữa được. Tôi cần độc tố đặc từ Nhện Cống Ngầm để trung hòa nó.',
        'Lan: Ba lọ là đủ. Cậu vào Thành Phố Chìm giúp tôi nhé.',
      ],
      end: [
        'Lan: Được rồi... Em tôi sẽ sống.',
        'Lan: Đây là thuốc chữa nhiễm đỏ tôi làm từ công thức mới. Từ giờ cậu mua được ở tiệm tôi, và tôi tặng cậu 5 bình.',
      ],
      obj: { collect: { doc_to_dac: 3 } },
      reward: { exp: sx(15, 'collect'), gold: G.questGold(15, 'collect'), items: [['thuoc_nhiem_do', 5]], unlockShop: 'thuoc_nhiem_do' } },
  ];

  // ---------------------------------------------------------------- Phụ tuyến mới (theo kế hoạch Tân Đô)
  // Phần thưởng kinh nghiệm theo cấp; title = danh hiệu hiện ở bảng Nhân vật
  SIDE_QUESTS.push(
    // ---- Rèn đồ cổ (Thiết), mở sau c3q10: tại Hiệp Hội, chỗ Thợ chế tác Thiết
    { id: 'p6-3', name: 'Khuôn rèn cổ', npc: 'tho_ren', req: ['c3q10'],
      start: ['Thợ chế tác Thiết: Khuôn rèn cổ của tổ tiên tôi bị Quỷ Búa Băng chiếm làm ổ trên đỉnh núi.', 'Thợ chế tác Thiết: Hạ 6 con để lấy lại. Nó cứng, cậu đừng đánh liều.'],
      end: ['Thợ chế tác Thiết: Khuôn đây rồi! Cậu giúp dòng họ tôi nhiều lắm. Từ nay ai hỏi, tôi nói cậu là học trò của ta.'],
      obj: { kill: { dai_thach_nhan: 6 } }, reward: { exp: sx(28, 'boss'), gold: G.questGold(28, 'boss'), title: 'Học Trò Thợ Rèn', items: [['sach_tiem_nang', 1]] } },

    // ---- Bảng truy nã (Hội trưởng Khải)
    { id: 'p7-2', name: 'Truy nã: kẻ cầm đầu', npc: 'lao_su', req: ['c3q7'],
      start: ['Hội trưởng Khải: Sau chuyện kho bạc, tôi muốn dọn nốt tàn dư của Hắc Nguyệt quanh Tân Đô.', 'Hội trưởng Khải: Hạ 10 Sát Thủ Bóng Tối. Chúng giỏi lẩn, nên cậu để ý bóng đổ.'],
      end: ['Hội trưởng Khải: Bảng truy nã sạch rồi. Cậu xứng đáng với danh hiệu này.'],
      obj: { kill: { sat_thu_bong_toi: 10 } }, reward: { exp: sx(26, 'elite'), gold: G.questGold(26, 'elite'), title: 'Thợ Săn Truy Nã', items: [['binh_mau_dac', 5]] } },

    { id: 'p7-3', name: 'Lá thư của Lam Sương', npc: 'lao_su', req: ['p7-2'],
      start: ['Hội trưởng Khải: Có tin Lam Sương làm rơi một lá thư khi gục ở Kho Bạc. Hắc Nguyệt chưa kịp thu hồi.', 'Hội trưởng Khải: Quay lại hạ cô ta lần nữa và mang lá thư về. Tôi muốn biết bọn chúng định làm gì với Cổng Vĩnh Hằng.'],
      end: ['Hội trưởng Khải: Chữ run lẩy bẩy... Cô ta viết cho Vy. Tôi sẽ chuyển tận tay, còn đây là phần thưởng của cậu.'],
      obj: { collect: { thu_lam_suong: 1 } }, reward: { exp: sx(26, 'boss'), gold: G.questGold(26, 'boss'), items: [['sach_tiem_nang', 1], ['da_cuong_hoa_cao', 3]] } },

    // ---- Nhật ký người Số 3 (Lữ khách)
    { id: 'p8-2', name: 'Nhật ký người Số 3 (1)', npc: 'lu_khach', req: ['c4q8'],
      start: ['Lữ khách: Ta từng viết nhật ký khi còn trong Hệ thống. Trang cuối của nó nằm trong tay Thủ Thư Vô Diện ở Đỉnh Tháp. Hắn đọc từng chữ rồi xóa nó.', 'Lữ khách: Hạ 4 tên Thủ Thư. Ta muốn đọc trang đó trước khi quên.'],
      end: ['Lữ khách: Trang cuối chỉ có một dòng: "Hãy là người chơi đầu tiên không bị nuốt." Cậu đã làm được rồi.'],
      obj: { kill: { thu_thu_vo_dien: 4 } }, reward: { exp: sx(38, 'boss'), gold: G.questGold(38, 'boss'), title: 'Người Đọc Ký Ức', items: [['sach_tiem_nang', 2]] } },

    { id: 'p8-3', name: 'Nhật ký người Số 3 (2)', npc: 'lu_khach', req: ['p8-2'],
      start: ['Lữ khách: Ngoài nhật ký của ta, Thư Viện còn nuốt cả nhật ký của những người chơi khác. Chúng rơi rải rác từ quái trong tháp.', 'Lữ khách: Gom giúp ta 8 trang. Ta muốn ghi tên họ vào chỗ nào đó trước khi chúng phai hết.'],
      end: ['Lữ khách: Tám người, tám giọng văn... Không ai trong họ than thở. Cảm ơn cậu, ta sẽ giữ chúng thay cho Hệ thống.'],
      obj: { collect: { nhat_ky_nguoi_choi: 8 } }, reward: { exp: sx(37, 'collect'), gold: G.questGold(37, 'collect'), items: [['sach_tiem_nang', 1], ['da_cuong_hoa_than_thoai', 2]] } },

    // ---- Lam Sương ở lại
    { id: 'p9-2', name: 'Lam Sương ở lại', npc: 'lam_suong', req: ['c5q9'],
      start: ['Lam Sương: Tôi muốn ở lại thật sự. Nhưng lũ Kỵ Sĩ Hư Không từng là thợ săn Hắc Nguyệt, bạn cũ của tôi.', 'Lam Sương: Hạ 10 tên. Tôi không dám tự tay làm.'],
      end: ['Lam Sương: ...Xong rồi. Tôi sẽ ở lại Tân Đô, thật sự ở lại. Cảm ơn, đồng đội.'],
      obj: { kill: { ky_si_hu_khong: 10 } }, reward: { exp: sx(49, 'boss'), gold: G.questGold(49, 'boss'), title: 'Bạn Của Lam Sương', items: [['da_cuong_hoa_than_thoai', 4]] } },

    // ---- Phụ tuyến Chương 8–10 (nhẹ, không chặn chính tuyến)
    { id: 'p12-1', name: 'Đo sao ở trạm quan trắc', npc: 'minh_triet', req: ['c8q5'],
      start: ['Minh Triết: Trạm quan trắc cần đo lại vị trí sao để tôi hiệu chỉnh bản vẽ. Nhưng Thợ Quan Trắc Méo cứ phá thiết bị.', 'Minh Triết: Hạ 15 con để tôi dựng lại máy đo.'],
      end: ['Minh Triết: Số liệu khớp! Tôi sẽ ghi tên cậu vào bản đồ sao. Ngoài ra, xin tặng cậu danh hiệu này.'],
      obj: { kill: { tho_quan_trac_meo: 15 } }, reward: { exp: sx(76, 'hunt'), gold: G.questGold(76, 'hunt'), title: 'Người Đo Sao', items: [['da_cuong_hoa_than_thoai', 3]] } },
    { id: 'p13-1', name: 'Giấc mơ về đội Bình Minh', npc: 'vy', req: ['c9q5'],
      start: ['Vy: Sau giấc mơ đó, tôi muốn nhớ đội Bình Minh lâu hơn một khoảnh khắc. Bóng Gương trong Mê Cung có giữ lại hình họ.', 'Vy: Hạ 20 con để tôi lấy lại hình ảnh.'],
      end: ['Vy: Họ vẫn cười như hôm ấy. Cảm ơn cậu đã đi cùng tôi tới đây.'],
      obj: { kill: { bong_guong: 20 } }, reward: { exp: sx(84, 'hunt'), gold: G.questGold(84, 'hunt'), title: 'Người Nhớ Bình Minh', items: [['da_cuong_hoa_than_thoai', 5]] } },
    { id: 'p14-1', name: 'Lời hứa cuối cùng', npc: 'lam_suong', req: ['c10q2'],
      start: ['Lam Sương: Tôi đã hứa với Vy sẽ ở lại. Giờ tôi muốn giữ lời hứa theo cách khác: bảo vệ lối vào Sáng Thế cho cậu.', 'Lam Sương: Hạ 20 Cá Ký Ức đang ăn ký ức người qua đường.'],
      end: ['Lam Sương: Lối này an toàn rồi. Giờ tôi mới thật sự là người của Hiệp Hội.'],
      obj: { kill: { ca_ky_uc: 20 } }, reward: { exp: sx(94, 'hunt'), gold: G.questGold(94, 'hunt'), title: 'Người Giữ Lời Hứa', items: [['da_cuong_hoa_than_thoai', 5], ['loi_tinh_van', 3]] } },
    // ---- Khảo hạch Tuyệt Kỹ (Sư phụ kỹ năng, mọi Tân Đô): thưởng sách tuyệt kỹ dùng chung, yếu hơn tuyệt kỹ của từng class.
    // teaches: tuyệt kỹ mà sách thưởng dạy; chỉ hiện khi đã có class, đủ cấp tuyệt kỹ và chưa học nó (xem sideAvailable).
    { id: 'ut-1', name: 'Khảo hạch Tuyệt Kỹ I', npc: 'su_pho', teaches: 'ulChung1', req: ['c3q10'],
      start: ['Sư phụ kỹ năng: Có những tuyệt kỹ không thuộc riêng class nào, ai đủ sức cũng học được. Ta còn giữ vài cuốn.', 'Sư phụ kỹ năng: Chứng minh cậu đủ sức: hạ 20 Yêu Tinh Băng và 8 Quỷ Búa Băng.'],
      end: ['Sư phụ kỹ năng: Đạt. Cuốn này dạy Thiên Địa Chấn Động. Đọc trong Túi đồ.'],
      obj: { kill: { yeu_tinh_bang: 20, dai_thach_nhan: 8 } }, reward: { exp: sx(28, 'boss'), gold: G.questGold(28, 'boss'), items: [['sach_tk_ulChung1', 1]] } },
    { id: 'ut-2', name: 'Khảo hạch Tuyệt Kỹ II', npc: 'su_pho', teaches: 'ulChung2', req: ['ut-1', 'c5q5'],
      start: ['Sư phụ kỹ năng: Khảo hạch thứ hai khó hơn. Thú Thủ Vô Diện lang thang ở nơi Hệ thống từng giấu dữ liệu.', 'Sư phụ kỹ năng: Hạ 10 con. Xong việc, ta trao Ý Chí Bất Diệt.'],
      end: ['Sư phụ kỹ năng: Ý chí cậu đã được chứng minh. Cầm lấy.'],
      obj: { kill: { thu_thu_vo_dien: 10 } }, reward: { exp: sx(40, 'elite'), gold: G.questGold(40, 'elite'), items: [['sach_tk_ulChung2', 1]] } },
    { id: 'ut-3', name: 'Khảo hạch Tuyệt Kỹ III', npc: 'su_pho', teaches: 'ulChung3', req: ['ut-2', 'c6q8'],
      start: ['Sư phụ kỹ năng: Khảo hạch cuối. Kỵ Sĩ Hư Không và Ma Thần Trắng Trơn xé toạc không gian mỗi khi xuất hiện.', 'Sư phụ kỹ năng: Hạ 10 Kỵ Sĩ Hư Không và 3 Ma Thần Trắng Trơn rồi ta trao Hư Không Tuyệt Trảm.'],
      end: ['Sư phụ kỹ năng: Cậu đủ tư cách. Hư Không Tuyệt Trảm là của cậu.'],
      obj: { kill: { ky_si_hu_khong: 10, ma_than_trang_tron: 3 } }, reward: { exp: sx(55, 'elite'), gold: G.questGold(55, 'elite'), items: [['sach_tk_ulChung3', 1]] } },
  );

  // ---- Người Gác Màn (Lữ khách giới thiệu). Xong 'bm-2' là mở vĩnh viễn NPC ẩn ở Tân Đô I (Ấn thức tỉnh, chức nghiệp 2, class đặc biệt).
  // secret: người đã mở NPC ẩn thì không thấy nữa. gate: điều kiện thêm ngoài req (xem sideGateLines trong shared/logic/quests.js).
  SIDE_QUESTS.push(
    { id: 'bm-1', name: 'Tiếng thì thầm sau màn', npc: 'lu_khach', secret: true, req: ['c2q12'], gate: { level: 20, rank: 'A', diligence: true },
      start: [
        'Lữ khách: Một tháng không bỏ ngày nào. Người kiên trì như cậu hiếm lắm.',
        'Lữ khách: Có một người đứng sau tấm màn của Hệ thống. Ấn thức tỉnh, con đường chức nghiệp thứ hai, đều qua tay người đó.',
        'Lữ khách: Nhưng ta không giới thiệu suông. Hạ 15 Thạch Vương và 15 Thủy Xà Vương rồi quay lại.',
      ],
      end: ['Lữ khách: Đủ rồi. Ta sẽ gửi lời. Phần còn lại cậu tự đi.'],
      obj: { kill: { thach_quy: 15, thuy_xa_vuong: 15 } },
      reward: { exp: sx(20, 'boss'), gold: G.questGold(20, 'boss') } },
    { id: 'bm-2', name: 'Lời giới thiệu', npc: 'lu_khach', secret: true, req: ['bm-1'],
      start: [
        'Lữ khách: Người Gác Màn đã đồng ý gặp. Hãy nhìn lên bục cao ở Khu Hiệp Hội, Tân Đô I.',
        'Lữ khách: Nói chuyện với người đó, rồi quay lại cho ta biết cậu còn nguyên vẹn.',
      ],
      end: ['Lữ khách: Cậu đã được nhìn thấy. Từ nay người đó luôn đứng đó chờ cậu.'],
      obj: { visit: ['npc_an'] },
      reward: { exp: sx(20, 'collect'), title: 'Người Thấy Sau Màn', unlockHidden: true } },
  );

  // Thử thách học kỹ năng thường (id 'sk-<kỹ năng>', NPC su_pho) được sinh ở shared/logic/quests.js,
  // vì cần hàm đường đi / cấp nhiệm vụ chỉ có sau khi nạp xong dữ liệu.

  Object.assign(G, { SIDE_QUESTS });
})(typeof module === 'object' && module.exports ? require('../../core') : self.GameData);
