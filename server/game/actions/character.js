'use strict';
/* Luật chơi phía server · Hành động nhân vật: chọn class, cộng điểm, kỹ năng, thức tỉnh, mật mã. */
const G = require('../../../shared');
const codes = require('../../accounts/codes');
const { fail, fmt } = require('../core/util');
const rewards = require('../core/rewards');
const { setSchool, resetCost } = require('../core/progress');
const { removeItem, countItem } = require('../core/inventory');
const { questActive, onCurrentMapNpc } = require('../core/quests');

const redeemTries = new Map();

// Trừ MP gọi các bóng ma; không đủ thì báo lỗi (không gọi con nào)
function spendShadowMp(p, souls) {
  const costMul = G.calcStats(p, { form: !!p.formActive }).costMul || 1;
  const cost = souls.reduce((n, soul) => n + G.shadowSummonCost(soul, costMul), 0);
  if ((p.mp || 0) < cost) fail(`Không đủ MP để gọi bóng (cần ${cost} MP).`);
  p.mp -= cost;
  return cost;
}

const actions = {
  choose_school(p, a, ev) {
    if (p.school) fail('Bạn đã thức tỉnh class rồi.');
    if (p.level < 5) fail('Cần đạt cấp 5.');
    if (!questActive(p, 'q6')) fail('Hãy nhận nhiệm vụ "Thức tỉnh lần hai" từ Hội trưởng Khải.');
    const sc = G.SCHOOLS[a.school];
    if (!sc) fail('Class không hợp lệ.');
    // Bảng chọn chỉ có class nền: class đặc biệt (Toàn Năng) mở bằng mật mã,
    // chức nghiệp 2 chỉ mở bằng Sách Tiến Hóa Chức Nghiệp ở NPC ẩn.
    if (sc.special) fail('Class này không chọn được ở đây. Hãy tìm NPC ẩn hoặc dùng mật mã.');
    if (sc.evolved) fail('Chức nghiệp 2 chỉ mở bằng Sách Tiến Hóa Chức Nghiệp từ NPC ẩn.');
    setSchool(p, a.school, ev);
  },

  add_stat(p, a) {
    const n = Math.max(1, Math.min(p.freePoints, Math.floor(Number(a.n) || 1)));
    if (!['str', 'vit', 'agi', 'spi'].includes(a.stat)) fail('Chỉ số không hợp lệ.');
    if (p.freePoints < 1) fail('Không còn điểm tiềm năng.');
    p.points[a.stat] += n;
    p.freePoints -= n;
  },

  set_skill(p, a) {
    const slot = Number(a.slot);
    if (!Number.isInteger(slot) || slot < 0 || slot >= G.SKILL_SLOTS) fail('Ô kỹ năng không hợp lệ.');
    if ((slot === G.EXTRA_SLOT || slot === G.ULT_EXTRA_SLOT) && G.baseSchool(p.school) !== 'toan_nang') fail('Ô này chỉ dành cho Toàn Năng.');
    if (!a.skill) { p.skillSlots[slot] = null; return; }
    const sk = G.SKILLS[a.skill];
    if (!sk || !G.availableSkills(p).includes(a.skill)) fail('Kỹ năng không thuộc class của bạn.');
    // Tuyệt Phẩm: sở hữu ở p.superUlts, không có cấp. Vẫn phải hợp class (ultFits) mới gắn được.
    if (sk.superUlt) {
      if (!G.ownsSuperUlt(p, a.skill)) fail('Hãy đọc Sách Tuyệt Phẩm trước.');
      if (!G.ultFits(p, sk)) fail('Tuyệt Phẩm này không phù hợp với class của bạn.');
    } else if (!G.skillLevel(p, a.skill)) fail('Hãy học kỹ năng này trước.');
    if (sk.ult && !G.isUltSlot(slot)) fail('Tuyệt kỹ chỉ đặt được ở ô tuyệt kỹ.');
    if (!sk.ult && G.isUltSlot(slot)) fail('Ô tuyệt kỹ chỉ dành cho tuyệt kỹ.');
    const other = p.skillSlots.indexOf(a.skill);
    if (other >= 0) p.skillSlots[other] = null;
    p.skillSlots[slot] = a.skill;
  },

  // Nâng cấp kỹ năng ĐÃ HỌC bằng điểm kỹ năng (học mới: đọc sách trong Túi đồ)
  learn_skill(p, a, ev) {
    const sk = G.SKILLS[a.skill];
    if (!sk || !G.availableSkills(p).includes(a.skill)) fail('Kỹ năng không thuộc class của bạn.');
    // Tuyệt Phẩm không có cấp để nâng: chặn trước mọi thứ khác, kể cả khi đã sở hữu.
    if (sk.superUlt) fail('Tuyệt Phẩm không cộng cấp — sở hữu là dùng được ngay, chỉ số cố định.');
    const lv = G.skillLevel(p, a.skill);
    if (!lv) fail(sk.ult ? 'Cần dùng Sách Tuyệt Kỹ để học tuyệt kỹ này.' : 'Cần đọc Sách Kỹ Năng để học kỹ năng này.');
    if (lv >= G.SKILL_MAX) fail('Kỹ năng đã đạt cấp tối đa.');
    if (p.skillPoints < 1) fail('Không còn điểm kỹ năng.');
    p.skillPoints -= 1;
    p.skills[a.skill] = lv + 1;
    const milestone = (lv + 1 === 5 && sk.t5) || (lv + 1 === 10 && sk.t10);
    ev.push({ t: 'msg', text: `${sk.name} lên cấp ${lv + 1}.${milestone ? ' Mở hiệu ứng: ' + milestone : ''}`, color: '#4fc3f7' });
  },

  // Tẩy điểm kỹ năng ở Hội trưởng: các kỹ năng đã học giữ nguyên nhưng về cấp 1, hoàn điểm đã cộng.
  // Tốn 1 Sách Tẩy Kỹ Năng + xu. Sách là điều kiện bắt buộc, không còn cách nào xóa kỹ năng trực tiếp.
  reset_skills(p, a, ev) {
    if (!onCurrentMapNpc(p, 'lao_su')) fail('Hãy đến gặp Hội trưởng Khải.');
    // Chỉ quét kỹ năng thật. TUYỆT PHẨM nằm ở p.superUlts nên không bị Sách Tẩy làm mất.
    const ids = Object.keys(p.skills).filter(id => G.skillLevel(p, id) > 0 && !G.isSuperUlt(id));
    const spent = ids.reduce((x, id) => x + G.skillLevel(p, id) - 1, 0);
    if (!spent) fail('Bạn chưa cộng điểm kỹ năng nào.');
    if (countItem(p, 'sach_tay_ky_nang') < 1) fail('Cần 1 Sách Tẩy Kỹ Năng (mua bằng Linh Ngọc ở Lầu Trân Bảo).');
    const cost = resetCost(p);
    if (p.gold < cost) fail('Không đủ xu.');
    removeItem(p, 'sach_tay_ky_nang', 1);
    p.gold -= cost;
    p.skillPoints += spent;
    for (const id of ids) p.skills[id] = 1;
    ev.push({ t: 'msg', text: `Đã tẩy điểm kỹ năng, nhận lại ${spent} điểm (-${fmt(cost)} xu, -1 Sách Tẩy Kỹ Năng).`, color: '#ffd54f' });
  },

  // Thức tỉnh class đặc biệt ở NPC ẩn (Người Gác Màn): chỉ class mở bằng mật mã, không phải chức nghiệp 2.
  // Lữ khách bí ẩn chỉ nhận mật mã, không chuyển chức.
  awaken_special(p, a, ev) {
    if (p.map !== 'lang' || !G.hiddenNpcUnlocked(p)) fail('Hãy gặp Người Gác Màn ở Tân Đô I (cần được Lữ khách giới thiệu trước).');
    const sc = G.SCHOOLS[a.school];
    if (!sc || !sc.special) fail('Class này chưa mở khóa.');
    if (sc.evolved) fail('Chức nghiệp 2 chỉ mở bằng Sách Tiến Hóa Chức Nghiệp từ NPC ẩn.');
    if (!p.unlocks[a.school]) fail('Bạn chưa mở khóa class này.');
    if (p.school === a.school) fail('Bạn đã là ' + sc.name + ' rồi.');
    if (p.level < 5) fail('Cần đạt cấp 5.');
    setSchool(p, a.school, ev);
  },

  // Bật / thu hồi một thú đồng hành (giữ tên hành động để tương thích client cũ)
  mount_set(p, a) {
    const id = a.id;
    if (!G.MOUNTS[id]) fail('Không có thú đồng hành này.');
    if (!p.mounts.owned.includes(id)) fail('Bạn chưa có thú này. Nhận qua mã quà tặng ở Lữ khách bí ẩn.');
    if (p.level < (G.MOUNTS[id].level || 1)) fail(`Cần đạt cấp ${G.MOUNTS[id].level} để triệu hồi ${G.MOUNTS[id].name}.`);
    if (p.mounts.summoned.includes(id)) p.mounts.summoned = p.mounts.summoned.filter(petId => petId !== id);
    else {
      const summonCost = 10;
      if (p.mp < summonCost) fail(`Không đủ MP để triệu hồi (cần ${summonCost} MP).`);
      p.mp -= summonCost;
      p.mounts.summoned = [id];   // mỗi lần chỉ 1 thú đồng hành: con cũ tự về
    }
    p.mounts.active = p.mounts.summoned[0] || null;
    if (p.mounts.active) p.pet = p.pets[p.mounts.active];
  },

  // Gọi lại thú đồng hành đã gục: trả MP, thú đứng dậy đầy máu / MP / thể lực
  mount_recall(p, a, ev) {
    const id = G.activeMount(p);
    if (!id) fail('Bạn chưa triệu hồi thú đồng hành.');
    if (!G.mountDown(p, id)) fail('Thú chưa gục.');
    const cost = G.mountRecallCost(p, G.calcStats(p, { form: !!p.formActive }).costMul || 1);
    if ((p.mp || 0) < cost) fail(`Không đủ MP để gọi lại (cần ${cost} MP).`);
    p.mp -= cost;
    const st = G.companionStats(p, id);
    p.pets[id] = { hp: st.maxHp, mp: st.maxMp, sta: st.maxSta };
    ev.push({ t: 'msg', text: `Đã gọi lại ${G.MOUNTS[id].name} (−${cost} MP).`, color: '#8be9ff' });
  },

  pet_skill_set(p, a) {
    if (!p.mounts.summoned.length) fail('Hãy triệu hồi ít nhất một thú trước.');
    if (!G.PET_SKILLS[a.skill]) fail('Kỹ năng thú đồng hành không hợp lệ.');
    p.mounts.skill = a.skill;
    const ids = a.id ? [a.id] : p.mounts.summoned;
    if (ids.some(id => !p.mounts.summoned.includes(id))) fail('Thú này chưa được triệu hồi.');
    for (const id of ids) p.mounts.skills[id] = a.skill;
  },

  // Bật / thu hồi linh thú mặc định của Triệu Hồi Sư (kỹ năng th5)
  summon_toggle(p, a, ev) {
    if (!G.skillLevel(p, 'th5')) fail('Hãy học kỹ năng "Triệu Hồi Linh Thú" trước.');
    p.summons = p.summons || { enabled: false, states: {} };
    p.summons.units = p.summons.units || {};
    p.summons.enabled = !p.summons.enabled;
    const cid = G.summonChoice(p), clv = G.summonUnitLv(p, cid);
    const down = p.summons.enabled && G.summonDown(p, cid);
    ev.push({ t: 'msg', text: down ? `${G.SUMMONS[cid].name} đang gục, hãy trả MP gọi lại.` : p.summons.enabled ? `Đã gọi ${G.SUMMONS[cid].name} (cấp ${clv}).` : 'Đã thu hồi linh thú.', color: '#8be9ff' });
  },

  // Gọi lại linh thú đang chọn đã gục: trả MP, linh thú đứng dậy đầy máu / MP / thể lực
  summon_recall(p, a, ev) {
    if (!G.skillLevel(p, 'th5')) fail('Hãy học kỹ năng "Triệu Hồi Linh Thú" trước.');
    if (!p.summons?.enabled) fail('Bạn chưa gọi linh thú.');
    const id = G.summonChoice(p);
    if (!G.summonDown(p, id)) fail('Linh thú chưa gục.');
    const cost = G.summonRecallCost(p, id, G.calcStats(p, { form: !!p.formActive }).costMul || 1);
    if ((p.mp || 0) < cost) fail(`Không đủ MP để gọi lại (cần ${cost} MP).`);
    p.mp -= cost;
    const st = G.summonUnitStats(p, id);
    p.summons.states[id] = { hp: st.maxHp, mp: st.maxMp, sta: st.maxSta };
    ev.push({ t: 'msg', text: `Đã gọi lại ${G.SUMMONS[id].name} (−${cost} MP).`, color: '#8be9ff' });
  },

  // Chọn linh thú sẽ gọi ra (mỗi lần chỉ 1 con); đang gọi thì đổi con ngay
  summon_pick(p, a, ev) {
    if (!G.skillLevel(p, 'th5')) fail('Hãy học kỹ năng "Triệu Hồi Linh Thú" trước.');
    if (!G.SUMMONS[a.id]) fail('Không có linh thú này.');
    p.summons = p.summons || { enabled: false, states: {} };
    p.summons.units = p.summons.units || {};
    p.summons.choice = a.id;
    const lv = G.summonUnitLv(p, a.id);
    ev.push({ t: 'msg', text: p.summons.enabled ? `Đã đổi linh thú: ${G.SUMMONS[a.id].name} (cấp ${lv}) theo bạn.` : `Đã chọn ${G.SUMMONS[a.id].name} (cấp ${lv}). Dùng kỹ năng Triệu Hồi Linh Thú để gọi.`, color: '#8be9ff' });
  },

  shadow_toggle(p, a, ev) {
    if (p.school !== 'tu_linh_thuat_su') fail('Chỉ Tử Linh Thuật Sư mới điều khiển được bóng ma.');
    p.shadows = p.shadows || { roster: [], active: [], enabled: false, nextId: 1 };
    if (!p.shadows.enabled) {
      if (!p.shadows.active.length) p.shadows.active = p.shadows.roster.slice(0, G.SHADOW_PARTY).map(x => x.uid);
      const team = G.shadowTeam(p);
      if (!team.length) fail('Chưa có bóng ma trong đội hình.');
      const cost = spendShadowMp(p, team);
      for (const soul of team) G.shadowRevive(soul);
      p.shadows.enabled = true;
      ev.push({ t: 'msg', text: `Đã gọi ${team.length} bóng ma (−${cost} MP).`, color: '#c6a7ff' });
    } else {
      G.shadowDismiss(p);
      ev.push({ t: 'msg', text: 'Đã giải trừ bóng ma. Bộ sưu tập vẫn được lưu.', color: '#c6a7ff' });
    }
  },

  // Gọi lại các bóng đã gục: trả giá gọi cho từng bóng, đủ MP tới đâu gọi tới đó
  shadow_recall(p, a, ev) {
    if (p.school !== 'tu_linh_thuat_su') fail('Chỉ Tử Linh Thuật Sư mới điều khiển được bóng ma.');
    if (!p.shadows?.enabled) fail('Đội hình đang giải trừ.');
    const down = G.shadowTeam(p).filter(s => s.dead);
    if (!down.length) fail('Không có bóng nào cần gọi lại.');
    const costMul = G.calcStats(p, { form: !!p.formActive }).costMul || 1;
    let spent = 0, n = 0;
    for (const soul of down) {
      const cost = G.shadowSummonCost(soul, costMul);
      if ((p.mp || 0) < cost) continue;
      p.mp -= cost; spent += cost; n++;
      G.shadowRevive(soul);
    }
    if (!n) fail(`Không đủ MP để gọi lại (cần ít nhất ${Math.min(...down.map(s => G.shadowSummonCost(s, costMul)))} MP).`);
    ev.push({ t: 'msg', text: `Đã gọi lại ${n}/${down.length} bóng ma (−${spent} MP).`, color: '#c6a7ff' });
  },

  shadow_party(p, a, ev) {
    if (p.school !== 'tu_linh_thuat_su') fail('Chỉ Tử Linh Thuật Sư mới quản lý được bóng ma.');
    const uid = Number(a.uid);
    const soul = p.shadows?.roster?.find(x => x.uid === uid);
    if (!soul) fail('Không tìm thấy bóng ma này.');
    const i = p.shadows.active.indexOf(uid);
    let cost = 0;
    if (i >= 0) p.shadows.active.splice(i, 1);
    else {
      if (p.shadows.active.length >= G.SHADOW_PARTY) fail(`Đội đã đủ ${G.SHADOW_PARTY} bóng. Hãy bỏ chọn một bóng trước.`);
      if (p.shadows.enabled) cost = spendShadowMp(p, [soul]);   // đang gọi đội hình: thêm bóng là gọi nó ra ngay
      p.shadows.active.push(uid);
    }
    G.shadowRevive(soul);
    ev.push({ t: 'msg', text: i >= 0 ? 'Đã đưa bóng ma về bộ sưu tập.' : `Đã thêm bóng ma vào đội hình${cost ? ` (−${cost} MP)` : ''}.`, color: '#c6a7ff' });
  },

  shadow_release(p, a, ev) {
    if (p.school !== 'tu_linh_thuat_su') fail('Chỉ Tử Linh Thuật Sư mới giải phóng được bóng ma.');
    const uid = Number(a.uid);
    const i = p.shadows?.roster?.findIndex(x => x.uid === uid) ?? -1;
    if (i < 0) fail('Không tìm thấy bóng ma này.');
    p.shadows.roster.splice(i, 1);
    p.shadows.active = p.shadows.active.filter(x => x !== uid);
    p.shadows.fullNotice = false;
    ev.push({ t: 'msg', text: 'Đã giải phóng bóng ma. Có thể thu phục bóng mới.', color: '#c6a7ff' });
  },

  // Đánh giá hạng thợ săn ở Hội trưởng Khải: đủ cấp thì lên đúng MỘT hạng (người chơi tự chọn lúc nào đi đánh giá)
  rank_eval(p, a, ev) {
    if (!onCurrentMapNpc(p, 'lao_su')) fail('Hãy đến gặp Hội trưởng Khải ở Hiệp Hội để được đánh giá.');
    const next = G.nextRank(p);
    if (!next) fail('Bạn đã đạt hạng cao nhất.');
    if (p.level < next.level) fail(`Cần đạt cấp ${next.level} mới được đánh giá hạng ${next.rank}.`);
    const from = G.playerRank(p);
    p.rank = next.rank;
    ev.push({ t: 'rank', rank: next.rank });
    ev.push({ t: 'msg', text: `[Hiệp Hội] Đánh giá hoàn tất: thợ săn hạng ${from} → hạng ${next.rank}.`, color: '#ffd54f' });
  },

  // Thức tỉnh (biến hình) bậc kế tiếp: ấn 1 ở Hội trưởng Khải (cấp 25), ấn 2 ở Lữ khách (cấp 45)
  awaken_next(p, a, ev) {
    fail('Hoàn thành nhiệm vụ NPC ẩn và sử dụng Sách Biến Hình tương ứng.');
  },

  // Nhập mật mã ở Lữ khách bí ẩn. Mã nằm trong PostgreSQL: mỗi tài khoản một lần,
  // và mã có thể bị giới hạn tổng số lượt hoặc có hạn dùng.
  async redeem(p, a, ev, userId) {
    if (!onCurrentMapNpc(p, 'lu_khach')) fail('Hãy đến gặp Lữ khách bí ẩn.');
    const now = Date.now();
    const tr = redeemTries.get(userId) || { start: now, n: 0 };
    if (now - tr.start > 10 * 60 * 1000) { tr.start = now; tr.n = 0; }
    if (tr.n >= 8) fail('Sai quá nhiều lần, thử lại sau 10 phút.');
    const key = codes.normalize(a.code);
    if (p.redeemed.includes(key)) fail('Bạn đã dùng mật mã này rồi.');
    const claim = await codes.redeem(userId, key);
    if (!claim.ok) {
      if (claim.error === 'not_found') { tr.n++; redeemTries.set(userId, tr); }
      fail(claim.message);
    }
    try {
      const plan = rewards.checkRewards(p, claim.rewards || {});   // túi đầy / thú đã có → ném lỗi, trả lại lượt cho mã
      p.redeemed.push(key);
      ev.push({ t: 'msg', text: '[Hệ thống] Mật mã hợp lệ.', color: '#ffd54f' });
      rewards.applyRewards(p, plan, ev, 'code:' + key);
    } catch (e) {
      // Không phát được quà (ví dụ túi đầy) thì trả lại lượt cho mã
      await codes.release(userId, key);
      throw e;
    }
  },
};

module.exports = actions;
