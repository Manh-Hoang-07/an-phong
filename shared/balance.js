/*
 * CÂN BẰNG: NGUỒN DUY NHẤT cho sức mạnh của người chơi, quái, kinh nghiệm, trang bị, thú, bóng ma.
 *
 * Mọi con số khác trong game là KẾT QUẢ TÍNH RA từ bảng ở file này. Chỉnh độ khó = sửa ĐÚNG ở đây.
 *
 *   REF      Người chơi chuẩn: tổng chỉ số (đã gồm class, điểm tiềm năng, trang bị phẩm Hiếm +6 đủ bộ) theo cấp.
 *   KNOB     Ba núm độ khó, đều TĂNG DẦN theo cấp (càng về sau càng khó):
 *              hitsToKill    số đòn thường của người chơi chuẩn để hạ 1 quái thường
 *              threat        % máu người chơi chuẩn mất mỗi đòn của quái thường
 *              killsPerLevel số quái thường phải hạ để lên 1 cấp
 *              mobReduce     % sát thương quái thường chặn bằng giáp (làm xuyên giáp / phá giáp có ý nghĩa)
 *   GRADE    Hệ số theo hạng quái (tinh anh, thủ lĩnh, trùm): MỘT bảng cho cả 10 chương.
 *   GEAR     Ngân sách chỉ số trang bị theo bộ (10 cấp / bộ) và tỉ lệ từng ô.
 *   ROLE     Trọng số vai trò của class lên phần chỉ số gốc.
 *   PET / SHADOW  Thú, linh thú, bóng ma là một tỉ lệ cố định của REF.
 *
 * Dữ liệu từng con quái / món đồ chỉ khai báo danh tính (tên, cấp, hạng, hình, đồ rơi...);
 * chỉ số sinh ra ở shared/data/monsters/grades.js và shared/data/items/index.js.
 */
(function (root) {
  'use strict';
  const G = (typeof module === 'object' && module.exports) ? require('./core') : root.GameData;
  const I = (pts, x) => G.interp(pts, x);
  const clampL = (L) => Math.max(1, Math.min(G.MAX_LEVEL, L || 1));

  // ------------------------------------------------------------ Người chơi chuẩn
  // Cấp 1–4 chưa có class / trang bị: mốc lấy theo nhân vật mới (tay không); cấp 5 trở đi đo từ Kiếm Sĩ mặc đủ bộ cùng cấp, phẩm Hiếm +6, điểm chia 40% STR / 30% VIT / 15% AGI / 15% SPI.
  const REF = {
    hp:  [[1, 150], [4, 300], [5, 650], [10, 1500], [20, 3200], [30, 4800], [40, 6500], [50, 8700], [60, 11000], [70, 13500], [80, 16300], [90, 19300], [100, 22500]],
    atk: [[1, 18], [4, 51], [5, 84], [10, 145], [20, 245], [30, 360], [40, 510], [50, 760], [60, 930], [70, 1100], [80, 1270], [90, 1440], [100, 1610]],
    def: [[1, 5], [4, 14], [5, 55], [10, 90], [20, 190], [30, 300], [40, 420], [50, 555], [60, 700], [70, 840], [80, 990], [90, 1160], [100, 1340]],
    mp:  [[1, 40], [4, 75], [5, 110], [10, 290], [20, 540], [30, 800], [40, 1150], [50, 1500], [60, 1750], [70, 2050], [80, 2350], [90, 2600], [100, 2850]],
  };
  function ref(key, L) { return I(REF[key], clampL(L)); }

  // ------------------------------------------------------------ Núm độ khó (tăng dần theo cấp)
  const KNOB = {
    hitsToKill:    [[1, 5], [10, 4.5], [20, 4.6], [50, 5.4], [75, 6.2], [100, 7]],
    threat:        [[1, 0.07], [10, 0.07], [20, 0.07], [50, 0.08], [75, 0.088], [100, 0.095]],
    killsPerLevel: [[1, 8], [10, 10], [30, 18], [50, 30], [75, 45], [100, 60]],
    mobReduce:     [[1, 0.10], [20, 0.18], [50, 0.26], [75, 0.31], [100, 0.35]],
    // Tỉ lệ chí mạng trung bình của người chơi chuẩn (để đổi sát thương đòn thường ra sát thương trung bình)
    refCrit:       [[1, 0.05], [20, 0.18], [50, 0.43], [100, 0.60]],
  };
  function knob(name, L) { return I(KNOB[name], clampL(L)); }

  // ------------------------------------------------------------ Hạng quái
  // hp: nhân máu (thủ lĩnh / trùm còn bị GRADE_RAMP giảm ở cấp thấp, xem monsters/grades.js)
  // atk / def: nhân công / thủ. Một bảng cho MỌI chương: không được viết tay số khác.
  const GRADE = {
    normal: { hp: 1,   atk: 1,   def: 1 },
    elite:  { hp: 10,  atk: 1.2, def: 1.2 },
    leader: { hp: 100, atk: 1.3, def: 1.25 },
    boss:   { hp: 200, atk: 1.7, def: 1.5 },
  };
  // Trùm cuối: nhân thêm lên hệ số trùm
  const FINAL = { hp: 20 / 12, atk: 2 / 1.7, def: 1.7 / 1.5 };
  // Kinh nghiệm theo hạng: exp ∝ (hệ số máu hiệu dụng)^EXP_POW. Quái trâu hơn thì lời hơn nhưng không tuyến tính,
  // một quy tắc chung cho mọi hạng thay cho các hệ số ×6 / ×20 / ×25 rời rạc.
  const EXP_POW = 0.65;
  // Hạ mức độ (cấp quái thấp hơn người chơi) và kinh nghiệm cho linh thú / bóng ma
  // (giữ chỗ ở đây để mọi hệ số kinh nghiệm cùng một nơi)
  const COMPANION_EXP = { summon: 60, shadow: 25, pow: 1.5 };

  // ------------------------------------------------------------ Quái thường theo cấp (suy ra từ REF + KNOB)
  // HP = số đòn × sát thương trung bình một đòn của người chơi chuẩn × (1 − giáp quái)
  // ATK = % máu người chơi chuẩn mỗi đòn ÷ (1 − giáp người chơi chuẩn)
  // DEF sao cho giáp chặn đúng mobReduce
  function monBase(level) {
    const L = clampL(level);
    const r = knob('mobReduce', L);
    const hit = ref('atk', L) * (1 + 0.6 * knob('refCrit', L));
    const pdef = ref('def', L) / (ref('def', L) + 60 + 12 * L);
    return {
      hp: knob('hitsToKill', L) * hit * (1 - r),
      atk: knob('threat', L) * ref('hp', L) / (1 - pdef),
      def: r / (1 - r) * (60 + 12 * L),
      exp: G.expToNext(L) / knob('killsPerLevel', L),
    };
  }

  // ------------------------------------------------------------ Chỉ số gốc của class
  // chỉ số gốc = REF × BASE_FRAC × ROLE (phần còn lại của REF đến từ điểm tiềm năng và trang bị)
  const BASE_FRAC = { hp: 0.43, atk: 0.48, def: 0.45, mp: 0.49 };
  function classBase(role, key, L) { return ref(key, L) * BASE_FRAC[key] * ((role && role[key]) || 1); }

  // Giá trị một điểm tiềm năng: tỉ lệ cố định của REF (mọi điểm giá trị ngang nhau ở mọi cấp)
  const POINT = { atk: 0.0010, hp: 0.0008, def: 0.0005, mp: 0.0010 };

  // ------------------------------------------------------------ Trang bị
  // Tổng chỉ số trang bị phẩm Hiếm +6 (nhân 1,2 × 1,48) đủ bộ = GEAR_FRAC × REF tại cấp cuối bộ.
  const GEAR_FRAC = { hp: 0.45, atk: 0.36, def: 0.45, mp: 0.45 };
  // Chí mạng cố định trên đồ giảm còn 60% để không chạm trần quá sớm; phần còn lại là Sát thương chí mạng (dòng phụ critdmg)
  const GEAR_CRIT_MUL = 0.6;
  // Tỉ lệ của từng ô trong tổng chỉ số một bộ (mỗi chỉ số cộng lại = 1)
  const GEAR_SHARE = {
    weapon:     { atk: 0.672, hp: 0.058, def: 0.035, mp: 0.250 },
    mu:         { hp: 0.115, def: 0.138, mp: 0.221 },
    ao:         { hp: 0.172, def: 0.207 },
    quan:       { hp: 0.138, def: 0.166 },
    giay:       { hp: 0.092, def: 0.110 },
    gang_tay:   { atk: 0.152, hp: 0.086, def: 0.104 },
    dai_lung:   { hp: 0.098, def: 0.117 },
    nhan:       { atk: 0.176 },
    day_chuyen: { hp: 0.138, mp: 0.308 },
    ngoc_boi:   { hp: 0.103, def: 0.123, mp: 0.221 },
  };
  // Vũ khí khác loại so với kiếm
  const WEAPON_TYPE = { kiem: {}, cung: { atk: 0.951, def: 0, mp: 1 }, truong: { atk: 0.8, mp: 1.5 } };
  const setIndexOf = (itemLevel) => Math.min(10, Math.floor((Math.max(1, itemLevel) - 1) / 10) + 1);

  // ------------------------------------------------------------ Nâng cấp trang bị
  // Mỗi cấp + cộng một tỉ lệ cố định vào chỉ số chính; tỉ lệ đặt theo bước nhảy giữa hai bộ đồ để +12 ≈ UPGRADE_SETS bậc bộ
  // (đồ cũ +12 hơn đồ bộ kế tiếp +0 vừa phải, không để việc nâng cấp làm bộ đồ mới vô nghĩa).
  const UPGRADE_SETS = 1.5;
  const UPGRADE_STEPS = 12;
  function setStep(s) {   // bước nhảy sức mạnh từ bộ s lên bộ s+1 (kẹp 1,1 đến 1,7)
    const a = Math.min(s, 9);
    return Math.max(1.1, Math.min(1.7, ref('hp', 10 * (a + 1)) / ref('hp', 10 * a)));
  }
  function upgradePerPlus(itemLevel) { return UPGRADE_SETS * (setStep(setIndexOf(itemLevel)) - 1) / UPGRADE_STEPS; }
  function upgradeMul(itemLevel, plus) { return 1 + upgradePerPlus(itemLevel) * Math.max(0, plus || 0); }
  // Hệ số điển hình của đồ phẩm Hiếm +6 (nền để tính ngân sách trang bị)
  function typicalMul(itemLevel) { return 1.2 * upgradeMul(itemLevel, 6); }
  // Ngân sách một chỉ số (hp / atk / def / mp) của cả bộ đồ (10 ô cộng lại, chưa nhân phẩm chất / cường hóa)
  function gearBudget(key, itemLevel) {
    return ref(key, setIndexOf(itemLevel) * 10) * GEAR_FRAC[key] / typicalMul(itemLevel);
  }
  // Chỉ số sinh ra của một món trang bị thường (slot + cấp dùng + loại vũ khí)
  function gearStatsFor(slot, itemLevel, wtype) {
    const sh = GEAR_SHARE[slot];
    if (!sh) return null;
    const tm = (slot === 'weapon' && WEAPON_TYPE[wtype]) || {};
    const out = {};
    for (const k in sh) {
      const mul = tm[k] !== undefined ? tm[k] : 1;
      if (!mul) continue;
      const v = Math.round(gearBudget(k, itemLevel) * sh[k] * mul);
      if (v > 0) out[k] = v;
    }
    return out;
  }

  // ------------------------------------------------------------ Thú, linh thú, bóng ma
  // Tỉ lệ so với REF cùng cấp
  const PET_FRAC = { hp: 0.40, atk: 0.35, def: 0.50 };
  const COMPANION_FRAC = 0.7;      // thú đồng hành (mã quà) yếu hơn linh thú của Triệu Hồi Sư
  const SHADOW_FRAC = { atk: 0.38, hp: 0.15, def: 0.06, mp: 0.15, sta: 0.15 };
  // Giá của bóng ma, tính theo MP chuẩn cùng CẤP BÓNG: summon = trả một lần khi gọi / gọi lại; upkeep = mỗi giây khi đang gọi.
  // Bóng tinh anh tốn gấp `elite` lần.
  const SHADOW_COST = { summon: 0.04, upkeep: 0.0015, elite: 1.5 };
  // Quái phản đòn bóng ma: mỗi `every` ms đánh `targets` bóng (thủ lĩnh / trùm: `bossTargets`), sát thương = ATK quái × `mul`.
  // Bóng tự hồi `regen` máu tối đa mỗi giây sau `calm` ms không bị đánh.
  const SHADOW_HIT = { every: 1600, mul: 0.25, targets: 1, bossTargets: 2, regen: 0.03, calm: 3000 };

  // Linh thú của Triệu Hồi Sư:
  //   SUMMON_COMBAT_REGEN: tỉ lệ MP / thể lực tối đa hồi mỗi giây khi ĐANG đánh (ngoài giao chiến hồi như cũ, không thấp hơn mức này).
  //   SUMMON_HIT: quái đang bị linh thú đánh phản đòn mỗi `every` ms, sát thương = ATK quái × `mul`.
  //   SUMMON_RECALL: phí gọi lại linh thú đã gục = MP chuẩn cùng cấp linh thú × `mp`, tối thiểu `min`.
  const SUMMON_COMBAT_REGEN = { mp: 0.011, sta: 0.018 };
  const SUMMON_HIT = { every: 1600, mul: 0.15 };
  const SUMMON_RECALL = { mp: 0.1, min: 40 };
  // Thú đồng hành: bị phản đòn như linh thú (SUMMON_HIT); phí gọi lại = phí linh thú × PET_RECALL (tính theo cấp chủ).
  // PET_COMBAT_REGEN: tỉ lệ MP / thể lực tối đa của thú hồi mỗi giây khi đang đánh.
  const PET_RECALL = 0.5;
  const PET_COMBAT_REGEN = { mp: 0.025, sta: 0.035 };

  // ------------------------------------------------------------ Vàng, giá, đá cường hóa
  // Vàng rơi mỗi quái thường theo cấp: một đường cong liên tục (không có bước nhảy giữa các chương)
  const GOLD = [[1, 2], [10, 20], [20, 45], [30, 70], [40, 160], [50, 400], [60, 700], [70, 1000], [80, 1300], [90, 1550], [100, 1800]];
  const goldPerKill = (L) => I(GOLD, clampL(L));
  const GRADE_GOLD = { normal: 1, elite: 3, leader: 10, boss: 40 };
  // Giá trang bị thường = số lần hạ quái cùng cấp quy ra vàng (theo từng ô)
  const GEAR_PRICE_KILLS = 25;
  const GEAR_PRICE_SLOT = { weapon: 1.6, mu: 1, ao: 1.2, quan: 1.1, giay: 0.9, gang_tay: 1, dai_lung: 0.9, nhan: 1.2, day_chuyen: 1.2, ngoc_boi: 1.3 };
  const gearPrice = (slot, itemLevel) => Math.max(1, Math.round(goldPerKill(itemLevel) * GEAR_PRICE_KILLS * (GEAR_PRICE_SLOT[slot] || 1)));
  // Chi phí nâng cấp lên +12 (kỳ vọng, tính cả lần thất bại) quy ra số lần hạ quái cùng cấp: càng về sau càng tốn công
  const UPGRADE_KILLS = [[1, 100], [10, 150], [50, 350], [100, 600]];
  const UPGRADE_FAIL_FACTOR = 2.2;   // kỳ vọng tổng chi phí / chi phí không thất bại
  function upgradeGold(itemLevel, plus) {
    const L = clampL(itemLevel), n = (plus || 0) + 1;
    return Math.max(1, Math.round(goldPerKill(L) * I(UPGRADE_KILLS, L) / (UPGRADE_FAIL_FACTOR * 650) * n * n));
  }
  // Đá: một loại để nâng cấp / sửa / tẩy luyện; đá bậc cao quy ra giá trị (bán 1 đá thần thoại = 27 đá thường, Lõi Tinh Vân = 54)
  const STONE_VALUE = { da_cuong_hoa: 1, da_cuong_hoa_trung: 3, da_cuong_hoa_cao: 9, da_cuong_hoa_than_thoai: 27, loi_tinh_van: 54 };
  const stoneMul = (itemLevel) => 1 + 0.15 * (setIndexOf(itemLevel) - 1);   // món cấp cao tốn nhiều đá hơn
  // Giá trị đá rơi trung bình mỗi quái thường theo cấp (quy ra đá thường), và bậc đá rơi theo cấp quái
  const STONE_DROP = [[1, 0.15], [10, 0.2], [30, 0.4], [50, 0.5], [100, 0.8]];
  const STONE_TIER = [[1, 'da_cuong_hoa'], [11, 'da_cuong_hoa_trung'], [21, 'da_cuong_hoa_cao'], [31, 'da_cuong_hoa_than_thoai']];
  const stoneTierOf = (L) => STONE_TIER.filter(([lo]) => L >= lo).pop()[1];
  // Giá đá ở tiệm: giá đá thường theo cấp người chơi; đá bậc cao nhân theo giá trị
  const stoneShopPrice = (id, playerLevel) => Math.max(80, Math.round(goldPerKill(playerLevel) * 0.4)) * (STONE_VALUE[id] || 1);

  // Thuốc: hồi một tỉ lệ của máu / năng lượng chuẩn ở cấp mục tiêu của bậc; giá = vàng một quái ở cấp bậc × 3
  const POTION_TIER = { nho: { target: 5, priceLv: 2 }, vua: { target: 10, priceLv: 7 }, lon: { target: 20, priceLv: 15 }, dac: { target: 30, priceLv: 25 }, than_thoai: { target: 100, priceLv: 40 } };
  const POTION_HP = 0.3, POTION_MP = 0.8, POTION_PRICE_KILLS = 3;
  function potionStats(tier) {
    const t = POTION_TIER[tier];
    return { hp: Math.round(ref('hp', t.target) * POTION_HP), mp: Math.round(ref('mp', t.target) * POTION_MP), price: Math.max(1, Math.round(goldPerKill(t.priceLv) * POTION_PRICE_KILLS)) };
  }
  // Phần thưởng vàng nhiệm vụ / phí dịch vụ quy ra số lần hạ quái cùng cấp (một đơn vị tiền duy nhất)
  const QUEST_GOLD_KILLS = { story: 12, hunt: 25, elite: 40, boss: 100, collect: 30 };
  const DAILY_GOLD_KILLS = 14, WEEKLY_GOLD_KILLS = { kills: 60, bosses: 90 };
  const questGold = (level, kind) => Math.round(goldPerKill(level) * (QUEST_GOLD_KILLS[kind] || 25));
  const RESET_KILLS = 50, TELEPORT_KILLS = 8;
  const resetPointsCost = (level) => Math.max(10, Math.round(goldPerKill(level) * RESET_KILLS));
  const teleportCost = (level) => Math.max(30, Math.round(goldPerKill(level) * TELEPORT_KILLS));

  Object.assign(G, { POTION_TIER, potionStats, QUEST_GOLD_KILLS, DAILY_GOLD_KILLS, WEEKLY_GOLD_KILLS, questGold, resetPointsCost, teleportCost, REF, ref, KNOB, knob, GRADE, FINAL, EXP_POW, COMPANION_EXP, monBase, BASE_FRAC, classBase, POINT,
    GEAR_FRAC, GEAR_SHARE, WEAPON_TYPE, GEAR_CRIT_MUL, gearStatsFor, UPGRADE_SETS, UPGRADE_STEPS, setStep, upgradePerPlus, upgradeMul, typicalMul, gearBudget,
    GOLD, goldPerKill, GRADE_GOLD, GEAR_PRICE_KILLS, gearPrice, UPGRADE_KILLS, UPGRADE_FAIL_FACTOR, upgradeGold, STONE_VALUE, stoneMul, STONE_DROP, stoneTierOf, stoneShopPrice, setIndexOf, PET_FRAC, COMPANION_FRAC, SHADOW_FRAC, SHADOW_COST, SHADOW_HIT, SUMMON_COMBAT_REGEN, SUMMON_HIT, SUMMON_RECALL, PET_RECALL, PET_COMBAT_REGEN });
  if (typeof module === 'object' && module.exports) module.exports = G;
})(typeof self !== 'undefined' ? self : this);
