/*
 * Thú đồng hành (mã quà tặng) và kỹ năng của thú.
 *
 * Thú đồng hành là thú HỖ TRỢ: mỗi lần chỉ gọi 1 con; chỉ số lớn theo cấp chủ (pets/gear.js), thêm trang bị thú.
 * atk là hệ số sát thương của loài nhân lên chỉ số tấn công; guard: phần sát thương đỡ thay chủ;
 * passive: nội tại cho chủ khi thú đang theo và còn sống (goldfind / boss / speed / lifesteal cộng thẳng, def là tỉ lệ,
 * loot: tự nhặt đồ rơi quanh người).
 */
(function (G) {
  'use strict';

  const MOUNTS = {
    soi_xam: { name: 'Sói Xám', icon: '🐺', level: 1, stats: { hp: 2400, mp: 60, sta: 100, atk: 180, def: 150 }, look: 'wolf', tint: 0xb8c1cc, atk: 1, desc: 'Sói đồng hành nhanh nhẹn, lao vào cắn mục tiêu.',
      guard: 0.08, passive: { loot: true, goldfind: 10 }, passiveText: 'Tự nhặt đồ rơi quanh người · +10% vàng' },
    than_lan: { name: 'Thằn Lằn Đầm', icon: '🦎', level: 1, stats: { hp: 2800, mp: 60, sta: 100, atk: 170, def: 190 }, look: 'lizard', tint: 0xffffff, atk: 1.05, desc: 'Thằn lằn đồng hành, dùng vuốt cào mục tiêu.',
      guard: 0.15, passive: { def: 0.05 }, passiveText: 'Đỡ thay 15% sát thương · +5% phòng thủ' },
    soi_tuyet: { name: 'Sói Tuyết Bạc', icon: '🐺', level: 1, stats: { hp: 3000, mp: 60, sta: 100, atk: 210, def: 170 }, look: 'wolf', tint: 0xe5f3ff, atk: 1.12, desc: 'Sói núi tuyết khỏe hơn, chuyên tấn công áp sát.',
      guard: 0.08, passive: { speed: 15 }, passiveText: '+15 tốc độ chạy' },
    hac_may: { name: 'Hắc Long', icon: '🐉', level: 1, stats: { hp: 2200, mp: 70, sta: 110, atk: 200, def: 130 }, look: 'dragon', tint: 0xffffff, atk: 1.08, desc: 'Hắc long đồng hành, dùng vuốt và đuôi tấn công quái.',
      guard: 0.08, passive: { boss: 6 }, passiveText: '+6% sát thương lên thủ lĩnh và trùm' },
    ky_lan: { name: 'Dơi Huyết', icon: '🦇', level: 1, stats: { hp: 3400, mp: 80, sta: 110, atk: 240, def: 200 }, look: 'bat', tint: 0xffffff, atk: 1.15, desc: 'Dơi huyết đồng hành, bay lượn và cắn mục tiêu.',
      guard: 0.08, passive: { lifesteal: 2 }, passiveText: '+2% hút máu' },
  };
  const PET_SKILLS = {
    bite: { name: 'Cắn Xé', icon: '🦷', mp: 4, sta: 8, cooldown: 1800, range: 74, mult: 1.35, desc: 'Đánh một mục tiêu, rẻ và nhanh.' },
    pounce: { name: 'Vồ Mồi', icon: '🐾', mp: 8, sta: 14, cooldown: 3600, range: 115, mult: 2.4, slow: 1.5, desc: 'Đòn lớn vào một mục tiêu, làm chậm 1,5 giây.' },
    howl: { name: 'Gầm Hống', icon: '🌟', mp: 12, sta: 20, cooldown: 6000, range: 150, mult: 1.8, radius: 140, desc: 'Gây sát thương lan quanh mục tiêu.' },
  };

  Object.assign(G, { MOUNTS, PET_SKILLS });
})(typeof module === 'object' && module.exports ? require('../../core') : self.GameData);
