/*
 * Nhân vật: chỉ số cuối cùng, dùng được trang bị không, nội tại, thức tỉnh, nhân vật mới.
 */
(function (G) {
  'use strict';
  const { BAG_SIZE, r1, SCHOOLS, AWAKENS, PASSIVES, PERKS, SKILL_SLOTS, ITEMS, SLOTS, NEW_PLAYER_MAP, QUEST_VERSION, normalizeInst, instStats, baseSchool, setBonusOf, nhiemLoad, nhiemHpMul } = G;

  // Kỳ Nguyên đang bật: logic nằm ở logic/ky-nguyen.js (trụ riêng, không phải chỉ số nhân vật).
  // Ở đây chỉ gọi G.kyNguyenActive() trong calcStats / specialFx.

  function nextAwaken(player) {
    const next = (player.awakenTier || 0) + 1;
    return AWAKENS.find(a => a.tier === next) || null;
  }
  function awakenOf(player) {
    const t = player.awakenTier || 0;
    return (t >= 1 && t <= AWAKENS.length) ? AWAKENS[t - 1] : null;
  }

  // Ấn thức tỉnh đi theo NGƯỜI chơi, không theo nghề: chức nghiệp 1 hay chức nghiệp 2 đều dùng chung Ấn I / Ấn II.
  function canAwaken(player) { return (player.awakenTier || 0) >= 1; }

  // Nội tại: chức nghiệp 2 giữ nội tại của class nền, trừ nhánh có nội tại riêng (Tử Linh Thuật Sư).
  // Toàn Năng có cả 3 nội tại.
  function passivesOf(player) {
    const school = player.school;
    if (!school) return [];
    if (baseSchool(school) === 'toan_nang') return Object.keys(PASSIVES);
    if (PASSIVES[school]) return [school];
    const base = baseSchool(school);
    return PASSIVES[base] ? [base] : [];
  }

  function perksOf(player) { return (player.perks || []).filter(id => PERKS[id]); }

  function canUseItem(player, def) {
    if (!def || !def.slot) return false;
    if ((def.level || 1) > player.level) return false;
    if (def.slot === 'weapon') return canUseWeapon(player, def);
    return true;
  }
  // Mỗi class chỉ dùng đúng loại vũ khí của mình (SCHOOLS[...].weapon). Chức nghiệp 2 dùng chung vũ khí class nền.
  // Ngoại lệ: Toàn Năng dùng Thần Binh và mọi vũ khí của class khác (cầm vũ khí class nào thì hiện hình class đó).
  // Chưa chọn class: chỉ dùng vũ khí luyện tập (không thuộc class nào).
  function canUseWeapon(player, def) {
    if (!player.school) return !def.school;
    if (baseSchool(player.school) === 'toan_nang') return true;
    return def.wtype === G.classWeapon(player.school);
  }

  // Tính chỉ số cuối cùng của nhân vật từ cấp, điểm tiềm năng, trang bị và class
  function calcStats(player, opts = {}) {
    const lv = player.level;
    const p = player.points;
    const eq = { hp: 0, mp: 0, atk: 0, def: 0, crit: 0, critdmg: 0, lifesteal: 0, cdr: 0, speed: 0, boss: 0, goldfind: 0, expfind: 0, sta: 0, staRegen: 0, skill: 0 };
    for (const slot of SLOTS) {
      const it = player.equip[slot];
      if (!it || G.isBroken(it)) continue;   // món hỏng: không cộng chỉ số
      const s = instStats(normalizeInst(it)).all;
      for (const k in s) eq[k] = (eq[k] || 0) + s[k];
    }
    // Kỳ Nguyên đang bật: chỉ số cố định, cộng dồn như một tầng riêng (không qua phẩm chất / cường hóa).
    for (const def of G.kyNguyenActive(player)) {
      const s = def.stats || {};
      for (const k in s) eq[k] = (eq[k] || 0) + s[k];
    }
    // Chỉ số gốc theo đường cong RIÊNG của từng class: [cơ bản, mỗi cấp] (chưa chọn class dùng NOVICE_CURVE).
    // Chức nghiệp 2 không khai báo curve riêng: lấy đường cong class nền rồi nhân EVOLUTION_MUL (×1.3).
    const sc = player.school && SCHOOLS[player.school];
    const base = sc && sc.base && SCHOOLS[sc.base];
    const evoMul = sc && sc.evolved ? G.EVOLUTION_MUL : 1;
    let hp, mp, atk, def;
    if (sc && sc.role) {
      // Đã chọn class: chỉ số gốc = REF × tỉ lệ × vai trò; mỗi điểm tiềm năng là một tỉ lệ cố định của REF (xem shared/balance.js)
      const role = sc.role, P = G.POINT;
      hp = G.classBase(role, 'hp', lv) * evoMul + p.vit * P.hp * G.ref('hp', lv) + eq.hp;
      mp = G.classBase(role, 'mp', lv) * evoMul + p.spi * P.mp * G.ref('mp', lv) + eq.mp;
      atk = G.classBase(role, 'atk', lv) * evoMul + p.str * P.atk * G.ref('atk', lv) + eq.atk;
      def = G.classBase(role, 'def', lv) * evoMul + p.vit * P.def * G.ref('def', lv) + eq.def;
    } else {
      // Chưa chọn class (cấp 1–4): đường cong chung, giữ công thức cũ cho người mới
      const cv = G.NOVICE_CURVE, lvl = (a) => a[0] + a[1] * (lv - 1);
      hp = lvl(cv.hp) + p.vit * 10 + eq.hp;
      mp = lvl(cv.mp) + p.spi * 6 + eq.mp;
      atk = lvl(cv.atk) + p.str * 2 + eq.atk;
      def = lvl(cv.def) + Math.floor(p.vit * 0.8) + eq.def;
    }
    let crit = 3 + p.agi * 0.4 + eq.crit;
    const perkMul = { hp: 1, mp: 1, atk: 1, def: 1 };
    const perkAdd = { crit: 0, boss: 0, cdr: 0, goldfind: 0, expfind: 0, skill: 0, speed: 0, lifestealAdd: 0 };
    for (const id of perksOf(player)) {
      const pk = PERKS[id];
      for (const k in pk.mul || {}) perkMul[k] *= pk.mul[k];
      for (const k in pk.add || {}) perkAdd[k] += pk.add[k];
    }
    // Nội tại thú đồng hành đang theo (đi qua cùng trần như các nguồn khác)
    const pet = G.mountPassive(player);
    perkAdd.goldfind += pet.goldfind || 0; perkAdd.boss += pet.boss || 0; perkAdd.speed += pet.speed || 0;
    perkAdd.lifestealAdd += pet.lifesteal || 0;
    if (pet.def) perkMul.def *= 1 + pet.def;
    // Sức mạnh kỹ năng theo Tinh thần: có trần ×2 (SPI/(SPI+150)), không tăng vô hạn như trước. Chỉ nhân vào sát thương kỹ năng (không nhân hồi máu / buff).
    let skillMul = 1 + p.spi / (p.spi + 150);
    // Kỳ Nguyên Tụ Linh: cộng thẳng % sát thương kỹ năng, ngoài điểm Tinh thần
    if (eq.skill) skillMul *= 1 + eq.skill / 100;
    if (perkAdd.skill) skillMul *= 1 + perkAdd.skill / 100;   // nội tại kết cục (Người Viết Lại)
    let costMul = 1;
    if (sc) {
      const b = sc.bonus;
      if (b.critAdd) crit += b.critAdd;
      if (b.skillPower || sc.skillPower) skillMul *= b.skillPower || sc.skillPower;
      if (sc.skillCost) costMul = sc.skillCost;
    }
    // bonus speed nhân (sat_thu: speed: 1.15 — nhân trực tiếp vào base speed)
    const scSpeed = sc && sc.bonus && sc.bonus.speed ? sc.bonus.speed : 1;
    hp *= perkMul.hp; mp *= perkMul.mp; atk *= perkMul.atk; def *= perkMul.def;
    // Thưởng mặc đủ bộ (xem setBonusOf trong shared/logic/items.js).
    // Nhân SAU nội tại cốt truyện và TRƯỚC thức tỉnh, để bộ là một tầng riêng cộng dồn.
    const setB = setBonusOf(player);
    if (setB && setB.mul) {
      if (setB.mul.hp) hp *= setB.mul.hp;
      if (setB.mul.mp) mp *= setB.mul.mp;
      if (setB.mul.atk) atk *= setB.mul.atk;
      if (setB.mul.def) def *= setB.mul.def;
    }
    // Thức tỉnh (biến hình): chỉ nhân thêm khi ĐANG BIẾN HÌNH (opts.form, do client bật/tắt).
    // Đi theo người chơi, không theo nghề: chức nghiệp 1 hay chức nghiệp 2 đều dùng chung Ấn I / Ấn II.
    // Server tính không có opts → chỉ số thường.
    const aw = !opts.form ? null : AWAKENS[(G.awakenTierOf(player.formChoice) || 1) - 1];
    let formSta = 1;   // hệ số thể lực của ấn đang bật (theo hệ số năng lượng của ấn)
    const applyMul = (m) => {
      if (!m) return;
      formSta *= m.mp || 1;
      if (m.hp) hp *= m.hp;
      if (m.mp) mp *= m.mp;
      if (m.atk) atk *= m.atk;
      if (m.def) def *= m.def;
    };
    // Chức nghiệp 2 đã cộng 30% vào đường cong nền ở trên (evoMul); ở đây chỉ còn hệ số của Ấn thức tỉnh.
    if (aw) applyMul(aw.mul);
    crit += perkAdd.crit;
    // Thưởng bộ: chỉ số cộng phẳng (crit, cdr, lifesteal, boss...) cộng vào perkAdd để đi qua trần như mọi nguồn khác
    if (setB && setB.add) for (const k in setB.add) perkAdd[k] = (perkAdd[k] || 0) + setB.add[k];
    const w = player.equip.weapon;
    const wtype = w ? ITEMS[w.id].wtype : 'tay';
    // bonus lifesteal và cdr từ class
    const scLifesteal = sc && sc.bonus && sc.bonus.lifestealAdd ? sc.bonus.lifestealAdd : 0;
    const scCdr = sc && sc.bonus && sc.bonus.cdrAdd ? sc.bonus.cdrAdd : 0;
    // speed: tính trước clamp, nhân thêm hệ số class (sat_thu)
    const speedFinal = Math.round(Math.min(290, Math.min(260, 190 + p.agi * 2) * scSpeed + eq.speed + (perkAdd.speed || 0)));
    // Thể lực tối đa: dạng thường x1.3 (STAMINA.maxMul). Ấn có hệ số thể lực riêng (theo MP),
    // nhưng biến hình KHÔNG ĐƯỢC làm thể lực tụt xuống dưới dạng thường — Ấn I (1.2) từng lấy 1.3 → 1.2.
    // Lấy max để ấn yếu vẫn giữ nguyên mức thường, ấn mạnh (≥1.5) mới tăng thêm.
    const staMul = aw ? Math.max(formSta, G.STAMINA.maxMul) : G.STAMINA.maxMul;
    // Vết Nhiễm: món đang mặc bị nhiễm đỏ thì trừ máu tối đa (6% mỗi bậc, tính theo tổng, không có trần).
    // Đây là cái giá của việc mặc đồ nhiễm — ăn chỉ số thì mất máu.
    const nhiem = nhiemLoad(player);
    if (nhiem) hp *= nhiemHpMul(nhiem);
    // TUYỆT PHẨM Tử Linh Dung Hợp: bóng ma đã dung hợp thì cộng thẳng chỉ số vào người.
    // `player.fusion` do server ghi khi dùng chiêu (kèm bản sao bộ sưu tập, vì roster bị xoá ngay);
    // hết hạn thì điều kiện `until > now` tự loại. Cộng SAU các tầng nhân để không bị nhân lên.
    const fu = player.fusion && player.fusion.until > Date.now() ? G.shadowFusion(player, player.fusion.souls) : null;
    if (fu) { hp += fu.hp; mp += fu.mp; def += fu.def; }
    return {
      maxHp: Math.max(1, Math.round(hp)), maxMp: Math.round(mp), atk: Math.round(atk), def: Math.round(def),
      maxSta: Math.round((G.STAMINA.base + G.STAMINA.perLevel * (lv - 1) + G.STAMINA.perAgi * (p.agi || 0)) * staMul * (sc && sc.bonus && sc.bonus.sta ? sc.bonus.sta : 1)) + eq.sta + (fu ? fu.sta : 0),
      crit: Math.min(60, r1(crit)), critDmg: Math.min(120, r1(eq.critdmg)), speed: speedFinal, skillMul, costMul, wtype,
      // Số bậc nhiễm đang mang — client đọc để chặn hồi máu ngoài giao chiến và hiện cảnh báo
      nhiem,
      // Hệ số hồi thể lực (Cánh): 0 = không có gì, 15 = hồi nhanh thêm 15%
      staRegen: Math.max(0, r1(eq.staRegen)),
      lifesteal: Math.min(15, r1(eq.lifesteal + scLifesteal + perkAdd.lifestealAdd)),
      cdr: Math.min(30, r1(eq.cdr + perkAdd.cdr + scCdr)),
      // Trần cộng dồn: sát thương lên trùm 80%, xu rơi thêm 100%, kinh nghiệm thêm 60%
      boss: Math.min(80, r1(eq.boss + perkAdd.boss)), goldfind: Math.min(100, r1(eq.goldfind + perkAdd.goldfind)), expfind: Math.min(60, r1(eq.expfind + perkAdd.expfind)),
    };
  }

  // Tăng cường đang có hiệu lực (Bùa nhân đôi kinh nghiệm...): player.boosts = { exp: mốc hết hạn (ms) }
  const BOOST_MAX_MS = 24 * 3600 * 1000;
  function boostLeft(player, kind, now) { return Math.max(0, ((player.boosts || {})[kind] || 0) - now); }
  function expBoostMul(player, now) { return boostLeft(player, 'exp', now) > 0 ? 2 : 1; }

  // ---------------------------------------------------------------- Hiệu ứng trang bị
  // Gom hiệu ứng (trường fx) của MỌI món đang mặc thành một bảng theo loại hiệu ứng.
  // Mỗi ô chỉ có một món nên không cộng dồn trong cùng một loại; gom hết để client đọc một chỗ.
  //   undying    { dur, cd }           máu cạn thì không chết, giữ 1 máu `dur` giây (Kỳ Nguyên Bất Tử)
  //   everyNth   { n, mult }           đòn thứ n nặng hơn (Kỳ Nguyên Sát Kiếp)
  //   dodge      { chance }            né đòn (Kỳ Nguyên Phiêu Diêu)
  //   skillPower { mul }               % sát thương kỹ năng (Kỳ Nguyên Tụ Linh) — đã cộng vào skillMul
  //   onKill     { hp, mp }            hồi theo % tối đa khi hạ quái (Kỳ Nguyên Trấn Hồn)
  //   pierce     { minLevel, maxLevel } bỏ qua phòng thủ quái trong khoảng cấp (Thần Kiếm Vĩnh Hằng)
  //   slowAura   { range, mul }        quái trong tầm bị giảm tốc (Thượng Băng Sương)
  //   setStone   { cd }                khiên đá: đỡ trọn 1 đòn mỗi `cd` giây (bộ Thạch Vương 10 món)
  //   setFreeze  { chance, dur }       đòn đánh có cơ hội đóng băng quái (bộ Băng Long 10 món)
  //   setFreeCast{ }                   kỹ năng đầu tiên mỗi trận không tốn năng lượng (bộ Lưu Trữ 10 món)
  //   setPhase   { cd }                lướt qua đòn đánh mỗi `cd` giây (bộ Vĩnh Hằng 10 món)
  //
  // Quét 10 ô trang bị: đồ độc nhất rơi từ trùm cũng thiết kế được bằng fx (pierce, slowAura...).
  // Sau đó thêm fx của Kỳ Nguyên đang bật. Kỳ Nguyên được xét SAU trang bị nên nếu trùng loại
  // hiệu ứng thì Kỳ Nguyên thắng (giữ đúng thứ tự cũ: đồ đặc biệt từng nằm cuối SLOTS).
  function specialFx(player) {
    const out = {};
    for (const slot of SLOTS) {
      const it = player.equip && player.equip[slot];
      if (!it || G.isBroken(it)) continue;
      const def = ITEMS[it.id];
      if (!def || !def.fx) continue;
      out[def.fx.kind] = def.fx;
    }
    // Kỳ Nguyên đang bật (chỉ những cái active mới có tác dụng).
    for (const def of G.kyNguyenActive(player)) {
      if (def.fx) out[def.fx.kind] = def.fx;
    }
    // Hiệu ứng của bộ trang bị (chỉ ở ngưỡng 10 món). Đặt sau cùng nên thắng nếu trùng loại.
    const setB = setBonusOf(player);
    if (setB && setB.fx) out[setB.fx.kind] = setB.fx;
    return out;
  }

  function newPlayer(name) {
    return {
      name,
      level: 1, exp: 0, gold: 50, linhNgoc: 0,
      school: null,
      awakenTier: 0, formChoice: 'awaken1', formActive: false, hiddenNpcActive: false, villages: ['lang'], titles: [], choices: {},
      kyNguyen: { owned: [], active: [] },   // 5 phúc duyên: đã mua / đang bật (active ⊆ owned)
      advancement: { quest: null, done: {}, unlocked: {} },
      diligence: {},   // chuỗi chăm chỉ liên tiếp { day, week }: { last, streak, done } (xem streakRecord)
      points: { str: 5, vit: 5, agi: 5, spi: 5 }, freePoints: 0,
      hp: null, mp: null,
      map: NEW_PLAYER_MAP, x: null, y: null,
      equip: Object.fromEntries(SLOTS.map(sl => [sl, null])),
      bag: [], storageByMap: {}, bagPlus: 0,   // storageByMap: kho riêng từng làng { mapId: [vật phẩm] }
      skillSlots: Array(SKILL_SLOTS).fill(null),
      skills: {}, skillPoints: 0, skillExpand: { normal: 0, ult: 0 },
      // TUYỆT PHẨM: trụ riêng, không cấp, không điểm, không ô học. { id: true }
      superUlts: {},
      unlocks: {}, redeemed: [], perks: [], boosts: {}, rank: 'E',
      mounts: { owned: [], active: null, summoned: [], skill: 'bite', skills: {} },   // giữ active / skill để đọc dữ liệu client cũ
      pets: {},
      summons: { enabled: false, states: {} },   // linh thú mặc định của Triệu Hồi Sư (kỹ năng th5)
      shadows: { roster: [], active: [], enabled: false, nextId: 1 },
      pet: { hp: null, mp: null, sta: null },   // trạng thái thú cũ, migrate chuyển sang pets
      quest: { step: 0, state: 'none', progress: {}, ver: QUEST_VERSION },
      side: { active: {}, done: [] },
      dailyByMap: {}, weeklyByMap: {}, shopDiscount: 0,   // bảng nhiệm vụ ngày / tuần riêng từng làng { mapId: ... }
      respawnByMap: {},   // điểm hồi sinh do người chơi đặt tại Trạm, riêng từng làng { mapId: {x, y} }
      kills: {},
      nextUid: 1,
      created: Date.now(),
    };
  }

  // Kho của làng (mảng, chỉ đọc nếu chưa có). mapId bỏ trống = bản đồ đang đứng.
  function storageOf(player, mapId) {
    return (player.storageByMap && player.storageByMap[mapId || player.map]) || [];
  }

  // Điểm hồi sinh đã đặt tại làng (hoặc null nếu chưa đặt). mapId bỏ trống = bản đồ đang đứng.
  function respawnPointOf(player, mapId) {
    const pt = player.respawnByMap && player.respawnByMap[mapId || player.map];
    return pt && Number.isFinite(pt.x) && Number.isFinite(pt.y) ? pt : null;
  }

  function bagSize(player) {
    return BAG_SIZE + 10 * Math.min(3, Math.max(0, player.bagPlus || 0));
  }

  Object.assign(G, { nextAwaken, awakenOf, canAwaken, passivesOf, perksOf, canUseItem, canUseWeapon, calcStats, specialFx, newPlayer, bagSize, storageOf, respawnPointOf, BOOST_MAX_MS, boostLeft, expBoostMul });
})(typeof module === 'object' && module.exports ? require('../core') : self.GameData);
