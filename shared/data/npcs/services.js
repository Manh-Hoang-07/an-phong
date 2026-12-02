/*
 * NPC dịch vụ ở Tân Đô I: bảng nhiệm vụ, thợ chế tác, dược sư, chủ tiệm, trạm dịch chuyển, quản kho, NPC ẩn.
 *
 * shop: danh sách id vật phẩm bán sẵn. gearShop: tự bày đủ mọi bộ trang bị thường
 * (xem shopItems trong shared/logic/shop.js). shopKind: mở bán thêm hàng khi xong phụ tuyến tương ứng.
 */
(function (G) {
  'use strict';

  const NPCS = (G.NPCS = G.NPCS || {});

  Object.assign(NPCS, {
    bang_nv: { name: 'Bảng nhiệm vụ', role: 'daily', color: 0x3b4a5a,
      greet: 'Bảng nhiệm vụ của Hiệp Hội. Mỗi ngày có 3 việc mới, làm mới lúc 0 giờ.' },
    tho_ren: { name: 'Thợ chế tác Thiết', role: 'smith', color: 0x5d4a3a,
      greet: 'Đồ rơi từ cổng thì phải qua tay ta mới thành vũ khí thật sự. Đưa đây xem nào!' },
    ba_thuoc: { name: 'Dược sư Lan', role: 'shop', color: 0x2f7d6d,
      greet: 'Vào cổng mà không mang thuốc là tự sát đấy, cậu nhóc.',
      shop: ['binh_mau_nho', 'binh_nl_nho', 'binh_mau_vua', 'binh_nl_vua',
        'binh_mau_lon', 'binh_nl_lon', 'binh_mau_dac', 'binh_nl_dac',
        'binh_mau_than_thoai', 'binh_nl_than_thoai', 'thuoc_nhiem_do',
        'da_cuong_hoa', 'da_cuong_hoa_trung', 'da_cuong_hoa_cao', 'da_cuong_hoa_than_thoai'] },
    // Chỉ bán bằng Linh Ngọc (xem ngocShopItems trong shared/logic/shop.js); sách tuyệt kỹ tự sinh từ G.SKILLS. Chỉ đứng ở Tân Đô I.
    tran_bao: { name: 'Lầu Trân Bảo', role: 'shop', color: 0x8a6a2f, ngocShop: true,
      greet: 'Xu mua được đồ thường. Ngọc thì mua được thứ người ta không bán cho ai.',
      shop: ['bua_x2_kinh_nghiem', 'sach_ky_nang', 'sach_tay_ky_nang', 'sach_mo_rong_thuong', 'sach_mo_rong_tuyet_ky'] },
    // Sư phụ kỹ năng: đứng ở cả 7 Tân Đô (cùng một id), giao nhiệm vụ học kỹ năng thường cho class của người chơi.
    // Nhiệm vụ sinh tự động ở shared/data/quests/side.js (id 'sk-<kỹ năng>'), thưởng là sách kỹ năng.
    su_pho: { name: 'Sư phụ kỹ năng', role: 'quest', color: 0x2f7a5a, look: 'lao_su',
      greet: 'Muốn học một chiêu thì phải chứng minh mình đủ sức. Chọn chiêu cậu cần, trả học phí, rồi ra trận.' },
    tap_hoa: { name: 'Chủ tiệm Tư', role: 'shop', color: 0x6b4fa0,
      greet: 'Trang bị cho thợ săn mới vào nghề đây! Bán gì cũng mua, giá hữu nghị.',
      // gearShop: tự bày đủ mọi bộ trang bị thường (xem shopItems trong shared/logic/shop.js)
      gearShop: true,
      shop: ['da_cuong_hoa', 'da_cuong_hoa_trung', 'da_cuong_hoa_cao'] },
    tram: { name: 'Trạm dịch chuyển', role: 'teleport', color: 0x3fd0ff,
      greet: 'Trạm dịch chuyển của Hiệp Hội. Đưa cậu tới Tân Đô nào cậu đã từng ghé, mỗi lượt 300 xu. Đi bộ thì miễn phí.' },
    ha_phong: { name: 'Hạ Phong', role: 'quest', color: 0x2f6b8a,
      greet: 'Tôi đứng ở bến này hai mươi năm rồi. Sông nào, cổng nào, tôi đều biết đường. Nhưng mấy tháng nay có những người đi qua mà không trở về.' },
    minh_triet: { name: 'Viện trưởng Minh Triết', role: 'quest', color: 0x5a3a8a,
      greet: 'À, cậu đến rồi. Xin lỗi, tôi đã quên ăn trưa. Tôi đang đo xem năm Vùng rơi xuống theo quy luật nào. Cậu có muốn nhìn bản vẽ không?' },
    thu_kho: { name: 'Quản kho Bảo', role: 'storage', color: 0x3b4a5a,
      greet: 'Kho của Hiệp Hội, khóa ba lớp. Gửi gì cũng giữ nguyên vẹn.' },
    // Chợ người chơi: một NPC đứng ở làng, không phải nút trên HUD của người chơi
    cho: { name: 'Chợ người chơi', role: 'market', color: 0x8a6a2f,
      greet: 'Chợ của thợ săn. Ai có đồ thừa thì treo lên, ai cần thì mua. Ta giữ tin 48 giờ, thu 5% khi bán được.' },
    // Người dẫn khu: KHÔNG khai báo trong npcs của bản đồ. Client tự đặt 2 người mỗi bản đồ (bản đồ rộng 3 người), xem buildZoneNpcs
    // trong public/js/scene/map.js. Bấm vào thì mở danh sách 30 khu (public/js/ui/khu.js).
    khu_su: { name: 'Người dẫn khu', role: 'zone', color: 0x3fd0ff, look: 'tram',
      greet: 'Mỗi bản đồ chia thành 30 khu, mỗi khu tối đa 20 người. Cậu muốn sang khu nào?' },
    lu_khach: { name: 'Lữ khách bí ẩn', role: 'mystic', color: 0x3a2a55,
      greet: 'Cậu cũng nghe thấy giọng nói của Hệ thống, phải không? Nó không chọn ngẫu nhiên đâu. Nếu cậu biết mật mã, ta sẽ chỉ cho cậu một con đường khác.',
      // Lữ khách đi cùng cậu qua Chương 4: ở Tân Đô I trước và sau, giữa chừng đứng ở nơi nhiệm vụ cần
      appear: {
        lang: [['q0', 'c3q10'], ['c5q1', 9999]],   // xong cốt truyện vẫn ở lại (người giới thiệu Người Gác Màn)
        tan_do_3: [['c3q11', 'c4q1']], vac_da: [['c4q1', 'c4q2']], cong_khai_hoan: [['c4q1', 'c4q2']],
        tan_do_4: [['c4q2', 'c4q3b'], ['c4q7', 'c4q8']],
        thu_vien: [['c4q4', 'c4q4b']], phong_luu_tru: [['c4q4b', 'c4q5']], dinh_thap: [['c4q6', 'c4q6']],
        sanh_cho: [['c5q3', 'c5q3b']], tan_do_7: [['c8q9', 'c9q9']],
      } },
  });
})(typeof module === 'object' && module.exports ? require('../../core') : self.GameData);
