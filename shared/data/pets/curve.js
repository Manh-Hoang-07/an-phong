/*
 * Đường cong chỉ số thú / linh thú theo CẤP CỦA THÚ.
 *
 * Thú ĐỘC LẬP với chủ: chỉ số chỉ phụ thuộc cấp của thú (cấp thú vẫn bị kẹp tối đa bằng cấp chủ),
 * không cộng gì từ chỉ số chủ. Bằng PET_FRAC (40% máu / 35% công / 50% giáp) của người chơi chuẩn cùng cấp.
 */
(function (G) {
  'use strict';

  // Sinh từ người chơi chuẩn (shared/balance.js): PET_FRAC × REF cùng cấp. Muốn thú mạnh / yếu hơn: sửa PET_FRAC.
  const POINTS = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  const PET_CURVE = {};
  for (const k of ['hp', 'atk', 'def']) PET_CURVE[k] = POINTS.map(L => [L, Math.round(G.ref(k, L) * G.PET_FRAC[k])]);
  Object.assign(G, { PET_CURVE });
})(typeof module === 'object' && module.exports ? require('../../core') : self.GameData);
