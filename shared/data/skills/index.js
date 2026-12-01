/*
 * Kỹ năng: gộp từng class lại thành một bảng SKILLS.
 *
 * Thư mục:
 *   classes/<class>.js     kỹ năng chức nghiệp 1 (mở ở cấp 5–40)
 *   evolution/evo-*.js     kỹ năng chức nghiệp 2 (nhánh tiến hóa, cấp 25–35)
 *   ult/ult-*.js           tuyệt kỹ học bằng sách (mỗi tuyệt kỹ một cuốn sach_tk_<id>)
 *   Kỹ năng thường học bằng sách sach_kn_<id> (sinh trong data/items/index.js); mỗi nhân vật học tối đa 5 thường + 5 tuyệt kỹ.
 *   perks.js               nội tại cốt truyện
 *
 * Thêm kỹ năng: thêm vào file class tương ứng. Thêm class mới: tạo file mới trong classes/
 * và thêm require vào shared/index.js + public/index.html.
 */
(function (G) {
  'use strict';

  const SKILLS = {};
  for (const part of G.SKILL_PARTS || []) Object.assign(SKILLS, part);
  delete G.SKILL_PARTS;

  const SKILL_MAX = 10;

  const SKILL_SLOTS = 8;
  const ULT_SLOT = 5;
  const EXTRA_SLOT = 4;
  const ULT_SLOTS = [5, 6, 7];
  const ULT_EXTRA_SLOT = 7;

  // Id vật phẩm sách của một tuyệt kỹ
  const ultBookId = (id) => 'sach_tk_' + id;
  // Sách học kỹ năng thường: sach_kn_<id>
  const skillBookId = (id) => 'sach_kn_' + id;

  // Giới hạn số kỹ năng ĐÃ HỌC: thường gốc 5 (mở rộng tối đa +2 = 7), tuyệt kỹ gốc 2 (mở rộng tối đa +1 = 3), mở rộng bằng sách mở rộng ô
  const SKILL_BASE_CAP = 5;
  const SKILL_EXPAND_MAX = 2;
  const SKILL_BASE_CAP_ULT = 2;
  const SKILL_EXPAND_MAX_ULT = 1;

  // Sách kỹ năng (sach_ky_nang): mỗi nhân vật đọc TỐI ĐA 7 cuốn = +7 điểm kỹ năng từ sách.
  // Điểm kỹ năng còn lại đến từ thăng cấp. Đếm riêng ở p.skillBooks để không lẫn với điểm thăng cấp.
  const SKILL_BOOK_MAX = 7;


  Object.assign(G, { SKILL_MAX, SKILLS, SKILL_SLOTS, ULT_SLOT, EXTRA_SLOT, ULT_SLOTS, ULT_EXTRA_SLOT, ultBookId, skillBookId, SKILL_BASE_CAP, SKILL_EXPAND_MAX, SKILL_BASE_CAP_ULT, SKILL_EXPAND_MAX_ULT, SKILL_BOOK_MAX });
})(typeof module === 'object' && module.exports ? require('../../core') : self.GameData);
