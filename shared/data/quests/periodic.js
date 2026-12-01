/*
 * Hằng số nhiệm vụ hằng ngày / hằng tuần.
 */
(function (G) {
  'use strict';

  // ---------------------------------------------------------------- Nhiệm vụ hằng ngày (bảng nhiệm vụ Hiệp Hội)
  // Mỗi ngày 3 nhiệm vụ, làm mới lúc 0 giờ (giờ Việt Nam). Xong cả 3 nhận thêm thưởng.
  // KHÔNG có sách kỹ năng ở nhiệm vụ ngày (sách điểm kỹ năng bán ở Lầu Trân Bảo bằng Linh Ngọc).
  const DAILY_COUNT = 3;
  // 6 đá/ngày (tăng từ 2) để vòng lặp ngày có giá trị thật khi nâng cấp +10 trở đi.
  // Nhiệm vụ ngày và tuần đều không thưởng sách kỹ năng.
  const DAILY_BONUS = { stones: 6, items: [] };

  // ---------------------------------------------------------------- Nhiệm vụ hằng tuần
  const WEEKLY_KILLS = 200;
  const WEEKLY_BOSSES = 5;

  // Linh Ngọc của nhiệm vụ tuần ở bảng Tân Đô VII (cao nhất); các làng thấp hơn nhận theo hệ số làng bình phương (xem weeklyReward)
  const WEEKLY_NGOC = { kills: 5, bosses: 15 };

  Object.assign(G, { DAILY_COUNT, DAILY_BONUS, WEEKLY_KILLS, WEEKLY_BOSSES, WEEKLY_NGOC });
})(typeof module === 'object' && module.exports ? require('../../core') : self.GameData);
