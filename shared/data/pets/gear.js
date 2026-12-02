/*
 * Chỉ số thú đồng hành (cố định) và cộng thêm từ trang bị thú.
 *
 * Thú đồng hành (mã quà tặng) lớn theo cấp CHỦ như linh thú (đường cong PET_CURVE × hệ số loài), thêm trang bị thú.
 * Trang bị thú cộng số cố định: tính theo đường cong thú (PET_CURVE) tại cấp refLv của món đó.
 */
(function (G) {
  'use strict';

  // Chỉ số cộng thêm của một món trang bị thú
  function petGearBonusOf(def) {
    if (!def || def.kind !== 'pet_gear') return {};
    const hp = G.interp(G.PET_CURVE.hp, def.refLv), atk = G.interp(G.PET_CURVE.atk, def.refLv), df = G.interp(G.PET_CURVE.def, def.refLv);
    switch (def.petSlot) {
      case 'yen': return { maxHp: hp * 0.25 };
      case 'cuong': return { atk: atk * 0.2 };
      case 'giap': return { def: df * 0.25 };
      default: return { maxHp: hp * 0.08, atk: atk * 0.06, def: df * 0.08 };   // vòng cổ
    }
  }
  // Trang bị đang mặc của một con thú: { yen: 'thu_yen_nho' | null, ... }
  function petGearOf(player, petId) {
    const g = (player.petGear && player.petGear[petId]) || {};
    return Object.fromEntries(Object.keys(G.PET_GEAR_SLOTS).map(k => [k, g[k] && G.ITEMS[g[k]] ? g[k] : null]));
  }
  // Cộng trang bị vào bảng chỉ số { maxHp, maxMp, maxSta, atk, def }
  function applyPetGear(stats, player, petId) {
    for (const id of Object.values(petGearOf(player, petId))) {
      if (!id) continue;
      const b = petGearBonusOf(G.ITEMS[id]);
      if (b.maxHp) stats.maxHp = Math.round(stats.maxHp + b.maxHp);
      if (b.atk) stats.atk += b.atk;
      if (b.def) stats.def = Math.round(stats.def + b.def);
    }
    return stats;
  }
  // Chỉ số của một thú đồng hành: đường cong thú (PET_CURVE) tại CẤP CHỦ × COMPANION_FRAC × hệ số loài + trang bị.
  // Hệ số loài = chỉ số khai báo của loài (MOUNTS[id].stats) chia trung bình các loài, nên loài nào khỏe hơn vẫn khỏe hơn.
  let speciesAvg = null;
  function companionStats(player, petId) {
    const m = G.MOUNTS[petId], s = (m && m.stats) || { hp: 1000, mp: 60, sta: 100, atk: 100, def: 100 };
    if (!speciesAvg) {
      const all = Object.values(G.MOUNTS).map(x => x.stats);
      speciesAvg = {};
      for (const k of ['hp', 'atk', 'def']) speciesAvg[k] = all.reduce((a, x) => a + x[k], 0) / all.length;
    }
    const lv = Math.max(1, (player && player.level) || 1), F = G.COMPANION_FRAC;
    const f = (k) => (s[k] / speciesAvg[k]) * F;
    return applyPetGear({
      maxHp: Math.round(G.interp(G.PET_CURVE.hp, lv) * f('hp')), maxMp: s.mp, maxSta: s.sta,
      atk: G.interp(G.PET_CURVE.atk, lv) * f('atk'), def: Math.round(G.interp(G.PET_CURVE.def, lv) * f('def')),
    }, player, petId);
  }
  // Ô trang bị thú: cấp của thú để so với cấp yêu cầu (linh thú: cấp riêng, thú đồng hành: cấp chủ)
  function petLevelFor(player, petId) {
    return G.SUMMONS[petId] ? G.summonUnitLv(player, petId) : Math.max(1, player.level || 1);
  }

  // Thú đồng hành đã gục (nằm đó tới khi chủ trả MP gọi lại)
  function mountDown(player, id) {
    const st = player.pets && player.pets[id];
    return !!st && (!!st.dead || (Number.isFinite(st.hp) && st.hp <= 0));
  }
  function mountRecallCost(player, costMul) {
    const lv = Math.max(1, player.level || 1);
    return Math.round(Math.max(G.SUMMON_RECALL.min, G.ref('mp', lv) * G.SUMMON_RECALL.mp * (costMul || 1)) * G.PET_RECALL);
  }
  // Thú đang theo (mỗi lần 1 con) và nội tại của nó; thú gục thì không có nội tại
  function activeMount(player) {
    const id = player.mounts && Array.isArray(player.mounts.summoned) && player.mounts.summoned[0];
    return id && G.MOUNTS[id] ? id : null;
  }
  function mountPassive(player) {
    const id = activeMount(player);
    return id && !mountDown(player, id) ? G.MOUNTS[id].passive || {} : {};
  }

  Object.assign(G, { mountDown, mountRecallCost, activeMount, mountPassive, petGearBonusOf, petGearOf, applyPetGear, companionStats, petLevelFor });
})(typeof module === 'object' && module.exports ? require('../../core') : self.GameData);
