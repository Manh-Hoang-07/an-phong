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

  // ---------------------------------------------------------------- Chăm chỉ liên tiếp (điều kiện được giới thiệu tới Người Gác Màn)
  // days: số ngày LIÊN TIẾP nhận thưởng hoàn thành cả 3 nhiệm vụ ngày (ở bất kỳ làng nào, mỗi ngày tính một lần).
  // weeks: số tuần LIÊN TIẾP nhận đủ cả thưởng diệt quái và thưởng trùm trên cùng một bảng làng.
  // Lỡ một ngày / tuần thì chuỗi đó đếm lại từ đầu; đã đạt mốc một lần thì giữ luôn.
  const DILIGENCE = { days: 30, weeks: 4 };

  Object.assign(G, { DILIGENCE, DAILY_COUNT, DAILY_BONUS, WEEKLY_KILLS, WEEKLY_BOSSES, WEEKLY_NGOC });
})(typeof module === 'object' && module.exports ? require('../../core') : self.GameData);
