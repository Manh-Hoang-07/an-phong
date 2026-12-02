/*
 * Tính toán trang bị: bộ, chỉ số từng món, phẩm chất ngẫu nhiên, giá bán, nâng cấp.
 */
(function (G) {
  'use strict';
  const { r1, ITEMS, SET_LEVELS, SETS, QUALITY_MUL, QUALITY_AFFIX, QUALITY_PRICE, QUALITY_ODDS, AFFIXES, STAT_NAMES } = G;

  // Bộ của một cấp; cấp vượt quá bộ cuối thì thuộc bộ cuối
  function setOfLevel(level) {
    const lv = Math.max(1, Math.floor(level || 1));
    return SETS[Math.min(SETS.length - 1, Math.floor((lv - 1) / SET_LEVELS))];
  }
  // Bộ của một món trang bị (vật phẩm không phải trang bị thì trả về null).
  // Kỳ Nguyên không có `slot` nên tự động trả null — không cần special-case nữa.
  function setOfItem(def) { return def && def.slot ? setOfLevel(def.level || 1) : null; }

  // ---------------------------------------------------------------- Đếm món cùng bộ đang mặc
  // Trả về { [setId]: số món }. Chỉ đếm 10 ô trang bị thường; ô đặc biệt và đồ độc nhất (có desc,
  // không thuộc bộ) tự động không được tính vì setOfItem trả null cho chúng.
  function setCounts(player) {
    const out = {};
    for (const slot of G.SLOTS) {
      const it = player.equip && player.equip[slot];
      if (!it || isBroken(it)) continue;   // món hỏng không tính vào bộ
      const set = setOfItem(ITEMS[it.id]);
      if (!set) continue;
      out[set.id] = (out[set.id] || 0) + 1;
    }
    return out;
  }

  // Thưởng của bộ mạnh nhất đang mặc: { id, name, count, tier, mul, add, fx } hoặc null.
  // Chỉ MỘT bộ được tính (bộ có nhiều món nhất); hòa thì lấy bộ id nhỏ hơn.
  // tier: 0 = chưa đủ ngưỡng, 1 = đủ 6 món, 2 = đủ 10 món.
  function setBonusOf(player) {
    const counts = setCounts(player);
    let best = null;
    for (const id in counts) {
      const n = counts[id];
      if (!best || n > best.count) best = { id: Number(id), count: n };
    }
    if (!best || best.count < G.SET_TIER_LOW) return null;
    const def = G.SETS.find(s => s.id === best.id);
    const bonus = G.SET_BONUS[best.id];
    if (!def || !bonus) return null;
    const tier = best.count >= G.SET_TIER_HIGH ? 2 : 1;
    const part = tier === 2 ? bonus.at10 : bonus.at6;
    if (!part) return null;
    return { id: best.id, name: def.name, count: best.count, tier, mul: part.mul || null, add: part.add || null, fx: part.fx || null };
  }

  function statLabel(k) { return (AFFIXES[k] && AFFIXES[k].name) || STAT_NAMES[k] || k; }
  function statUnit(k) { return k === 'crit' || k === 'staRegen' || k === 'skill' || k === 'cdr' || k === 'lifesteal' || k === 'boss' || k === 'goldfind' || k === 'expfind' ? '%' : (AFFIXES[k] && AFFIXES[k].unit) || ''; }

  // Chi phí nâng cấp từ +plus lên +(plus+1) của món cấp itemLevel (xem balance.js): xu theo số lần hạ quái cùng cấp,
  // đá (quy ra đá thường) tăng theo bộ đồ.
  function upgradeCost(plus, itemLevel) {
    const lv = itemLevel || 1;
    return { gold: G.upgradeGold(lv, plus), stones: Math.max(1, Math.round(Math.ceil((plus + 1) / 3) * G.stoneMul(lv))) };
  }
  // Tổng đá trong túi quy ra đá thường (đá bậc cao tính theo giá trị)
  function stoneTotal(player) {
    let n = 0;
    for (const e of player.bag || []) if (G.STONE_VALUE[e.id]) n += G.STONE_VALUE[e.id] * (e.qty || 1);
    return n;
  }
  // Chỉ thất bại ở ngưỡng cuối (+11 → +12) mới giảm 1 cấp; các cấp thấp hơn thất bại thì giữ nguyên.
  function upgradeFailDrops(plus) { return plus + 1 >= 12; }

  // ---------------------------------------------------------------- Trang bị theo từng món
  // Mỗi món trang bị trong túi: { uid, id, qty, plus, q (phẩm chất), roll (0.8–1.2), aff: [[dòng phụ, giá trị, độ tốt 0..1]] }

  // Đồ cũ (trước khi có hệ thống ngẫu nhiên) được coi như chỉ số chuẩn
  function normalizeInst(e) {
    if (!e) return e;
    const def = ITEMS[e.id];
    if (def && def.slot) {
      if (e.q == null) e.q = def.minQ || 1;
      if (e.roll == null) e.roll = 1;
      if (!Array.isArray(e.aff)) e.aff = [];
      if (e.plus == null) e.plus = 0;
      // Món độc nhất mang sẵn một kỹ năng (grantsSkill): kỹ năng đó nằm ở ổ khảm của chính instance
      if (!e.socketSkill && def.grantsSkill) e.socketSkill = def.grantsSkill;
    }
    return e;
  }

  // Chỉ số của một món: chỉ số chính (nhân độ ngẫu nhiên, phẩm chất, cấp nâng) + dòng phụ
  function instStats(inst) {
    const def = ITEMS[inst.id];
    const main = {}, aff = {}, all = {};
    if (!def || !def.stats) return { main, aff, all };
    // Đồ nhiễm: chỉ số chính mạnh hơn đồ thường cùng cấp — đó là lý do người ta vẫn mặc nó
    const nhiemMul = nhiemStatMul(inst.nhiem);
    const mul = (inst.roll || 1) * QUALITY_MUL[inst.q || 1] * G.upgradeMul(def.level || 1, inst.plus || 0) * nhiemMul;
    for (const k in def.stats) {
      // Chí mạng trên đồ là số cố định: không nhân theo độ ngẫu nhiên, phẩm chất hay cấp cường hóa (để không chạm trần 60% quá sớm)
      main[k] = k === 'crit' ? r1(def.stats[k]) : Math.round(def.stats[k] * mul);
    }
    for (const [k, v] of inst.aff || []) aff[k] = r1((aff[k] || 0) + v);
    for (const k in main) all[k] = main[k];
    for (const k in aff) all[k] = r1((all[k] || 0) + aff[k]);
    return { main, aff, all };
  }

  function rollQuality(table, minQ) {
    const odds = QUALITY_ODDS[table] || QUALITY_ODDS.normal;
    let x = Math.random(), q = 1;
    for (let i = 0; i < odds.length; i++) { if (x < odds[i]) { q = i + 1; break; } x -= odds[i]; q = i + 1; }
    return Math.max(q, minQ || 1);
  }

  function rollAffixes(def, q, count) {
    const n = count != null ? count : QUALITY_AFFIX[q];
    const keys = Object.keys(AFFIXES);
    const out = [];
    while (out.length < n && keys.length) {
      const k = keys.splice(Math.floor(Math.random() * keys.length), 1)[0];
      const p = Math.random();
      out.push([k, affixValue(def, k, p), Math.round(p * 100) / 100]);
    }
    return out;
  }

  // Giá trị một dòng phụ ở độ tốt p (0..1) theo cấp món
  function affixValue(def, k, p) {
    const a = AFFIXES[k], lv = def.level || 1;
    const v = a.min(lv) + (a.max(lv) - a.min(lv)) * p;
    return a.unit === '%' ? r1(v) : Math.max(1, Math.round(v));
  }

  // Tạo một món mới. opts.plain = true: đồ cửa hàng (thường, chỉ số chuẩn 100%, không dòng phụ)
  function makeInst(id, opts = {}) {
    const def = ITEMS[id];
    if (!def.slot) return { id, qty: opts.qty || 1, plus: 0 };
    // Mua ở tiệm: luôn phẩm chất Thường, không dòng phụ (đồ Hiếm/Huyền thoại chỉ có từ quái, trùm).
    // Bán lại được 1/4 giá, nên không thể mua rồi bán lại để kiếm lời.
    if (opts.shop) return normalizeInst({ id, qty: 1, plus: 0, q: 1, roll: 1, aff: [] });
    if (opts.plain) return normalizeInst({ id, qty: 1, plus: 0, q: def.minQ || 1, roll: 1, aff: def.minQ ? rollAffixes(def, def.minQ) : [] });
    const q = opts.q || rollQuality(opts.table || 'normal', def.minQ);
    const roll = Math.round((0.8 + Math.random() * 0.4) * 1000) / 1000;
    // opts.plus: cấp cường hóa tặng sẵn (trang admin); mọi chỗ khác không truyền thì vẫn +0
    const plus = Math.max(0, Math.min(G.UPGRADE_MAX || 12, Math.floor(opts.plus) || 0));
    return normalizeInst({ id, qty: 1, plus, q, roll, aff: rollAffixes(def, q) });
  }

  // Độ hoàn hảo 0–100%: chỉ số chính và các dòng phụ ra cao hay thấp trong khoảng có thể
  function perfection(inst) {
    const parts = [((inst.roll || 1) - 0.8) / 0.4];
    for (const a of inst.aff || []) parts.push(a[2] != null ? a[2] : 0.5);
    return Math.round(parts.reduce((s, x) => s + x, 0) / parts.length * 100);
  }

  // ---------------------------------------------------------------- Vết Nhiễm (nhiễm đỏ)
  // Đồ rơi ở cổng đỏ (theme 'redgate') có thể dính Nhiễm đỏ — đúng thứ đã xuất hiện trong cốt truyện
  // từ chương 1 (Cổng đỏ chưa phân hạng) tới chương 5 (Cổng Vĩnh Hằng).
  //
  // Món nhiễm: chỉ số mạnh hơn đồ thường cùng cấp, bậc càng cao càng mạnh (NHIEM_STAT_MULS), nhưng khi ĐANG MẶC thì
  //   - máu tối đa bị trừ theo TỔNG bậc nhiễm (NHIEM_HP_PENALTY), không giới hạn mức trừ
  //   - không hồi máu ngoài giao chiến (regen tự nhiên bị chặn)
  // Đó là một câu hỏi thật mỗi lần nhặt đồ: ăn chỉ số, hay giữ máu hồi?
  //
  // Gột bằng Thuốc chữa nhiễm đỏ (thuoc_nhiem_do, đã có sẵn từ trước) ở Dược sư:
  // uống thuốc khi ĐANG MẶC món nhiễm sẽ gột sạch vết nhiễm của món đó, giữ nguyên chỉ số đã roll.
  const NHIEM_STAT_MULS = [1, 1.18, 1.24, 1.3];   // hệ số chỉ số chính theo bậc 0..3
  const NHIEM_HP_PENALTY = 0.06;    // mỗi bậc nhiễm trừ 6% máu tối đa
  const NHIEM_MAX = 3;              // bậc nhiễm tối đa
  const NHIEM_CHANCE = 0.35;        // tỉ lệ đồ rơi ở cổng đỏ bị nhiễm

  // Bản đồ này có phải cổng đỏ không (đọc theme của bản đồ)
  function isRedGate(mapId) {
    const m = G.MAPS && G.MAPS[mapId];
    return !!m && m.theme === 'redgate';
  }

  // Gieo vết nhiễm cho một món vừa rơi. Trả về inst (đã sửa tại chỗ) để chỗ gọi dùng luôn.
  // Chỉ đồ có ô và không phải đồ đặc biệt (đồ Linh Ngọc không nhiễm — nó đã là hàng trả tiền).
  function rollNhiem(inst, mapId) {
    if (!inst) return inst;
    const def = ITEMS[inst.id];
    if (!def || !def.slot || def.special) return inst;
    if (!isRedGate(mapId)) return inst;
    if (Math.random() >= NHIEM_CHANCE) return inst;
    // Bậc nhiễm: đồ càng hiếm càng dễ nhiễm nặng (1–3)
    const q = inst.q || 1;
    const maxTier = Math.min(NHIEM_MAX, Math.max(1, q));
    inst.nhiem = 1 + Math.floor(Math.random() * maxTier);
    return inst;
  }

  // Món này có đang bị nhiễm không
  const isNhiem = (inst) => !!(inst && inst.nhiem > 0);

  // Tổng bậc nhiễm của các món ĐANG MẶC
  function nhiemLoad(player) {
    let n = 0;
    for (const slot of G.SLOTS) {
      const it = player.equip && player.equip[slot];
      if (it && it.nhiem > 0 && !isBroken(it)) n += it.nhiem;
    }
    return n;
  }

  // Hệ số máu do nhiễm: trừ 6% mỗi bậc theo tổng, không có trần (calcStats vẫn giữ ít nhất 1 máu)
  const nhiemHpMul = (load) => Math.max(0, 1 - NHIEM_HP_PENALTY * (load || 0));
  // Hệ số chỉ số chính của một món theo bậc nhiễm của nó
  function nhiemStatMul(tier) { return NHIEM_STAT_MULS[Math.max(0, Math.min(NHIEM_MAX, Math.floor(tier || 0)))]; }

  // Gột sạch vết nhiễm của một món (giữ nguyên chỉ số đã roll)
  function cleanseNhiem(inst) {
    if (!inst || !(inst.nhiem > 0)) return false;
    delete inst.nhiem;
    return true;
  }

  // Mô tả ngắn để hiện trong bảng chi tiết
  function nhiemText(tier) {
    const t = Math.max(1, Math.min(NHIEM_MAX, tier || 1));
    return `Nhiễm đỏ bậc ${t}: +${Math.round((nhiemStatMul(t) - 1) * 100)}% chỉ số, −${Math.round(NHIEM_HP_PENALTY * t * 100)}% máu tối đa, không hồi máu ngoài giao chiến`;
  }

  // ---------------------------------------------------------------- Khắc ấn (đồ hoàn hảo)
  // Đồ đạt PERFECT_MIN% độ hoàn hảo trở lên được khắc ấn MỘT LẦN ở Thợ rèn: thêm 1 dòng phụ thứ tư.
  // Đây là chỗ duy nhất độ hoàn hảo có tác dụng thật, không chỉ để hiển thị.
  // Khắc ấn xong thì đóng dấu `seal` để không khắc lại được (dòng phụ thứ tư là vĩnh viễn).
  const PERFECT_MIN = 80;
  const SEAL_AFFIX_COUNT = 4;
  function canSeal(inst) {
    const def = ITEMS[inst.id];
    if (!def || !def.slot || def.special) return false;
    if (inst.seal) return false;
    if ((inst.q || 1) < 2) return false;            // đồ Thường không có dòng phụ để nhân bản
    if ((inst.aff || []).length >= SEAL_AFFIX_COUNT) return false;
    return perfection(inst) >= PERFECT_MIN;
  }
  // Chi phí khắc ấn: đắt hơn tẩy luyện vì kết quả là vĩnh viễn
  function sealCost(inst) {
    const def = ITEMS[inst.id];
    return { gold: 120 * (inst.q || 1) * Math.max(2, def.level || 1), stones: (inst.q || 1) * 2 };
  }

  // ---------------------------------------------------------------- Khảm kỹ năng vào trang bị (Thợ rèn)
  // inst.socketSkill = id kỹ năng thường đã khảm; món đang mặc cho dùng kỹ năng đó ở ô V (xem gearSkill, logic/skills.js).
  // Khảm tốn 1 Sách Kỹ Năng đúng kỹ năng + phí như khắc ấn; tháo tốn phí như tẩy luyện, không hoàn sách.
  const SOCKET_MIN_Q = 2;
  function socketCost(inst) { return sealCost(inst); }
  function unsocketCost(inst) {
    const def = ITEMS[inst.id];
    return { gold: 60 * (inst.q || 1) * Math.max(2, (def && def.level) || 1), stones: inst.q || 1 };
  }
  // Lý do không khảm / tháo được (chuỗi), hoặc null nếu được. Dùng chung cho server và giao diện.
  function socketBlock(inst, skillId) {
    const def = inst && ITEMS[inst.id];
    if (!def || !def.slot) return 'Chỉ khảm được vào trang bị.';
    if (def.special) return 'Món đặc biệt không khảm được.';
    if (inst.socketSkill) return 'Món này đã khảm kỹ năng, hãy tháo trước.';
    if ((inst.q || 1) < SOCKET_MIN_Q) return 'Cần trang bị phẩm chất Tốt trở lên.';
    const sk = skillId && G.SKILLS[skillId];
    if (!sk || sk.ult || sk.superUlt) return 'Chỉ khảm được kỹ năng thường.';
    return null;
  }
  function unsocketBlock(inst) {
    const def = inst && ITEMS[inst.id];
    if (!def || !def.slot) return 'Chỉ tháo được từ trang bị.';
    if (!inst.socketSkill) return 'Món này chưa khảm kỹ năng.';
    if (def.grantsSkill) return 'Kỹ năng của món độc nhất này gắn liền với nó, không tháo được.';
    return null;
  }

  // ---------------------------------------------------------------- Độ bền
  // inst.dur = điểm độ bền hiện tại; thiếu trường = đầy. Tối đa tính từ cấp của món (durMax), UI chỉ hiện %.
  // Về 0 = hỏng: bị bỏ khỏi calcStats / specialFx / setCounts, không mặc được, nhưng vẫn sửa được ở Thợ rèn.
  // Đồ Linh Ngọc / đặc biệt (def.special hoặc def.priceNgoc) có độ bền vô hạn: không hao, không hỏng.
  const DUR = () => G.DURABILITY;
  const durInfinite = (def) => !def || !def.slot || !!def.special || !!def.priceNgoc;

  // Quái cấp cao đánh nặng hơn: 1 + cấp / 20
  const mobFactor = (lv) => 1 + Math.max(1, lv || 1) / DUR().MOB_LEVEL_DIV;

  // Hệ số hạng quái (thường 1, tinh anh 1,5, thủ lĩnh 2, trùm 3)
  const gradeWear = (mdef) => DUR().GRADE_WEAR[G.gradeOf(mdef)] || 1;

  // Độ bền tối đa theo bộ đồ (cấp giữa của bộ). Nhân mobFactor cùng hệ số hao → số đòn để hỏng đều ở mọi tầng.
  function durMax(def) {
    if (durInfinite(def)) return Infinity;
    const set = setOfItem(def);
    const mid = set ? (set.min + set.max) / 2 : (def.level || 1);
    const hits = def.slot === 'weapon' ? DUR().HITS_WEAPON : DUR().HITS_ARMOR;
    return Math.round(hits * mobFactor(mid));
  }

  function durCur(inst) {
    const def = inst && ITEMS[inst.id];
    const max = durMax(def);
    if (max === Infinity) return Infinity;
    return inst.dur == null ? max : Math.max(0, Math.min(max, inst.dur));
  }
  function isBroken(inst) {
    // Đường nóng (calcStats chạy rất nhiều): chưa hao hoặc còn độ bền thì chắc chắn chưa hỏng, khỏi tính durMax
    if (!inst || inst.dur == null || inst.dur > 0) return false;
    const def = ITEMS[inst.id];
    if (!def || durMax(def) === Infinity) return false;
    return durCur(inst) <= 0;
  }
  // % hiển thị (0–100); đồ vô hạn trả null. Còn một chút thì hiện tối thiểu 1% để không nhầm với hỏng.
  function durPct(inst) {
    const def = inst && ITEMS[inst.id];
    const max = durMax(def);
    if (max === Infinity) return null;
    const cur = durCur(inst);
    if (cur <= 0) return 0;
    return Math.max(1, Math.min(100, Math.round(cur / max * 100)));
  }

  // Điểm hao của vũ khí cho một đòn trúng quái: loại đòn (0 thường, 1 kỹ năng, 2 tuyệt kỹ, 3 siêu) × cấp & hạng quái
  function weaponWearPts(kind, mdef) {
    return (DUR().WEAPON_WEAR[kind] || 1) * mobFactor(mdef && mdef.level) * gradeWear(mdef);
  }
  // Điểm hao của một ô giáp cho một cú bị quái đánh trúng
  function armorWearPts(mdef) {
    return DUR().ARMOR_WEAR * mobFactor(mdef && mdef.level) * gradeWear(mdef);
  }

  // Trừ độ bền, giữ số nguyên. Trả { changed, broke, pct }. Đồ vô hạn không đổi.
  function applyWear(inst, pts) {
    const def = inst && ITEMS[inst.id];
    const max = durMax(def);
    if (max === Infinity || !(pts > 0)) return { changed: false, broke: false, pct: durPct(inst) };
    const before = durCur(inst);
    if (before <= 0) return { changed: false, broke: false, pct: 0 };
    inst.dur = Math.max(0, Math.round(before - pts));
    return { changed: inst.dur !== before, broke: inst.dur <= 0, pct: durPct(inst) };
  }

  // Chết: mọi ô đang mặc mất DEATH_PCT độ bền tối đa. Trả danh sách ô vừa hỏng.
  function applyDeathWear(player) {
    const broke = [];
    for (const slot of G.SLOTS) {
      const it = player.equip && player.equip[slot];
      if (!it) continue;
      const max = durMax(ITEMS[it.id]);
      if (max === Infinity) continue;
      if (applyWear(it, max * DUR().DEATH_PCT).broke) broke.push(slot);
    }
    return broke;
  }

  // Chi phí sửa: tỉ lệ theo phần độ bền còn thiếu. Món 0% sửa đầy tốn nhất. Trả { gold, stones, pct } hoặc null nếu không cần sửa.
  function repairCost(inst) {
    const def = inst && ITEMS[inst.id];
    const max = durMax(def);
    if (max === Infinity) return null;
    const missing = max - durCur(inst);
    if (missing <= 0) return null;
    const frac = missing / max;
    const lv = def.level || 1;
    const set = setOfItem(def);
    const base = Math.max(def.price || 0, 40 * lv);
    return {
      gold: Math.max(1, Math.ceil(frac * base * 0.4 * QUALITY_PRICE[inst.q || 1])),
      stones: Math.max(1, Math.ceil(frac * (2 + (set ? set.id : 1) * 1.5))),
      pct: Math.round(frac * 100),
    };
  }
  function repairFull(inst) { if (inst) { delete inst.dur; delete inst.warned; } return inst; }

  function sellPrice(inst) {
    const def = ITEMS[inst.id];
    if (!def || !def.price || def.kind === 'quest') return 0;
    if (!def.slot) return Math.floor(def.price / 4);
    const base = Math.floor(def.price / 4 * QUALITY_PRICE[inst.q || 1] * (1 + (inst.plus || 0) * 0.25));
    return isBroken(inst) ? Math.floor(base * DUR().BROKEN_SELL) : base;
  }

  Object.assign(G, { durInfinite, mobFactor, gradeWear, durMax, durCur, isBroken, durPct, weaponWearPts, armorWearPts, applyWear, applyDeathWear, repairCost, repairFull, setOfLevel, setOfItem, setCounts, setBonusOf, statLabel, statUnit, upgradeCost, stoneTotal, upgradeFailDrops, normalizeInst, instStats, rollQuality, rollAffixes, affixValue, makeInst, perfection, sellPrice,
    PERFECT_MIN, SEAL_AFFIX_COUNT, canSeal, sealCost, SOCKET_MIN_Q, socketCost, unsocketCost, socketBlock, unsocketBlock,
    NHIEM_STAT_MULS, nhiemStatMul, NHIEM_HP_PENALTY, NHIEM_MAX, NHIEM_CHANCE, isRedGate, rollNhiem, isNhiem, nhiemLoad, nhiemHpMul, cleanseNhiem, nhiemText });
})(typeof module === 'object' && module.exports ? require('../core') : self.GameData);
