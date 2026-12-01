'use strict';
/* Luật chơi phía server · Hành động: mua bán, mặc / tháo trang bị, dùng thuốc, nhặt đồ, kho. */
const G = require('../../../shared');
const { fail, fmt } = require('../core/util');
const { bagFree, slotsNeeded, addItem, addInst, instName, bagEntry, qualityColor, pruneLoot, countItem, removeItem } = require('../core/inventory');
const { clampHpMp, storageFor, setSchool, learnNewSkill } = require('../core/progress');
const { onCurrentMapNpc, roleHere } = require('../core/quests');

const lastPotion = new Map();

const actions = {
  buy(p, a, ev) {
    const npc = G.NPCS[a.npc];
    if (!npc || !npc.shop || !onCurrentMapNpc(p, a.npc)) fail('Cửa hàng không ở đây.');
    if (!G.shopItems(p, a.npc).includes(a.item)) fail('Cửa hàng không bán món này.');
    const def = G.ITEMS[a.item];
    const qty = Math.max(1, Math.min(99, Math.floor(Number(a.qty) || 1)));
    if (!def.stack && qty > 1) fail('Món này chỉ mua từng cái.');
    const cost = G.shopPrice(p, def, qty);
    if (p.gold < cost) fail('Không đủ xu.');
    if (bagFree(p) < slotsNeeded(p, a.item, qty)) fail('Túi đã đầy.');
    p.gold -= cost;
    addItem(p, a.item, qty, { shop: true });
    ev.push({ t: 'msg', text: `Đã mua ${def.name}${qty > 1 ? ' ×' + qty : ''} (-${fmt(cost)} xu).`, color: '#e0e0e0' });
  },

  // Lầu Trân Bảo: mua bằng Linh Ngọc. Kiểm túi TRƯỚC khi trừ ngọc.
  buy_ngoc(p, a, ev) {
    const npc = G.NPCS[a.npc];
    if (!npc || !npc.ngocShop || !onCurrentMapNpc(p, a.npc)) fail('Lầu Trân Bảo không ở đây.');
    if (!G.ngocShopItems(p, a.npc).includes(a.item)) fail('Lầu Trân Bảo không bán món này.');
    const def = G.ITEMS[a.item];
    const qty = Math.max(1, Math.min(99, Math.floor(Number(a.qty) || 1)));
    if (!def.stack && qty > 1) fail('Món này chỉ mua từng cái.');
    const cost = G.ngocPrice(def, qty);
    if ((p.linhNgoc || 0) < cost) fail('Không đủ Linh Ngọc.');
    // Kỳ Nguyên: mua là sở hữu + tự bật, KHÔNG vào túi (không chiếm ô, không cần chỗ trống).
    // Cần đủ cấp ngay khi mua; đã sở hữu thì không mua lại.
    if (def.kyNguyen) {
      p.kyNguyen = p.kyNguyen || { owned: [], active: [] };
      if (!Array.isArray(p.kyNguyen.owned)) p.kyNguyen.owned = [];
      if (!Array.isArray(p.kyNguyen.active)) p.kyNguyen.active = [];
      if (p.kyNguyen.owned.includes(a.item)) fail(`Bạn đã có ${def.name} rồi.`);
      if ((def.level || 1) > p.level) fail(`Cần đạt cấp ${def.level} để mở ${def.name}.`);
      p.linhNgoc -= cost;
      p.kyNguyen.owned.push(a.item);
      p.kyNguyen.active.push(a.item);   // mua xong bật luôn; tắt được ở bảng Nhân vật
      ev.push({ t: 'ky_nguyen', id: a.item, on: true });
      ev.push({ t: 'msg', text: `[Kỳ Nguyên] Đã mở ${def.name} (-${fmt(cost)} Linh Ngọc). Đang bật — tắt/mở lại ở bảng Nhân vật.`, color: '#b388ff' });
      return;
    }
    if (bagFree(p) < slotsNeeded(p, a.item, qty)) fail('Túi đã đầy.');
    p.linhNgoc -= cost;
    addItem(p, a.item, qty, { shop: true });
    ev.push({ t: 'msg', text: `Đã mua ${def.name}${qty > 1 ? ' ×' + qty : ''} (-${fmt(cost)} Linh Ngọc).`, color: '#b388ff' });
  },

  // Bật / tháo một Kỳ Nguyên. Tháo = tắt tác dụng, KHÔNG mất quyền sở hữu, mở lại được bất cứ lúc nào.
  // Chỉ nhận id đã mua. Không giới hạn số cái bật cùng lúc.
  toggle_ky_nguyen(p, a, ev) {
    const id = String(a.id || '');
    const def = G.ITEMS[id];
    if (!def || !def.kyNguyen) fail('Không phải Kỳ Nguyên.');
    p.kyNguyen = p.kyNguyen || { owned: [], active: [] };
    if (!Array.isArray(p.kyNguyen.owned)) p.kyNguyen.owned = [];
    if (!Array.isArray(p.kyNguyen.active)) p.kyNguyen.active = [];
    if (!p.kyNguyen.owned.includes(id)) fail(`Bạn chưa mở ${def.name}.`);
    const i = p.kyNguyen.active.indexOf(id);
    const on = i < 0;
    if (on) p.kyNguyen.active.push(id);
    else p.kyNguyen.active.splice(i, 1);
    clampHpMp(p);
    ev.push({ t: 'ky_nguyen', id, on });
    ev.push({ t: 'msg', text: `[Kỳ Nguyên] ${on ? 'Bật' : 'Tháo'} ${def.name}.`, color: on ? '#69f0ae' : '#b0bec5' });
  },

  sell(p, a, ev) {
    const e = bagEntry(p, a.uid);
    const def = G.ITEMS[e.id];
    if (def.kind === 'quest' || !def.price) fail('Không bán được vật phẩm này.');
    const shopHere = Object.values(G.MAPS[p.map].npcs).some(n => G.NPCS[n].shop);
    if (!shopHere) fail('Phải ở gần cửa hàng mới bán được.');
    const qty = Math.max(1, Math.min(e.qty, Math.floor(Number(a.qty) || e.qty)));
    const gain = G.sellPrice(e) * qty;
    e.qty -= qty;
    if (e.qty <= 0) p.bag.splice(p.bag.indexOf(e), 1);
    p.gold += gain;
    ev.push({ t: 'msg', text: `Đã bán ${def.name}${qty > 1 ? ' ×' + qty : ''} (+${fmt(gain)} xu).`, color: '#e0e0e0' });
  },

  // Bỏ vật phẩm khỏi túi (ở đâu cũng được, mất luôn, không được xu). Vật phẩm nhiệm vụ không bỏ được để khỏi kẹt nhiệm vụ.
  drop(p, a, ev) {
    const e = bagEntry(p, a.uid);
    const def = G.ITEMS[e.id];
    if (def.kind === 'quest') fail('Không bỏ được vật phẩm nhiệm vụ.');
    const qty = Math.max(1, Math.min(e.qty, Math.floor(Number(a.qty) || e.qty)));
    e.qty -= qty;
    if (e.qty <= 0) p.bag.splice(p.bag.indexOf(e), 1);
    ev.push({ t: 'msg', text: `Đã bỏ ${def.name}${e.plus ? ' +' + e.plus : ''}${qty > 1 ? ' ×' + qty : ''}.`, color: '#e0e0e0' });
  },

  equip(p, a, ev) {
    const e = bagEntry(p, a.uid);
    const def = G.ITEMS[e.id];
    if (!def.slot) fail('Không trang bị được.');
    if ((def.level || 1) > p.level) fail(`Cần đạt cấp ${def.level}.`);
    if (G.isBroken(e)) fail(`${def.name} đã hỏng. Hãy đến Thợ rèn sửa trước khi mặc.`);
    if (!G.canUseItem(p, def)) {
      if (def.slot === 'weapon' && !p.school) fail('Chưa chọn class: chỉ dùng được vũ khí luyện tập.');
      if (def.slot === 'weapon') fail(`${G.WEAPON_TYPES[def.wtype]?.name || 'Vũ khí này'} chỉ dành cho ${G.weaponOwners(def.wtype).map(s => G.SCHOOLS[s].name).join(', ') || 'class khác'}. Class ${G.SCHOOLS[p.school].name} dùng ${G.WEAPON_TYPES[G.classWeapon(p.school)].name}.`);
      fail('Không trang bị được.');
    }
    const old = p.equip[def.slot];
    p.bag.splice(p.bag.indexOf(e), 1);
    p.equip[def.slot] = { ...e, qty: 1 };
    if (old) p.bag.push({ ...old, qty: 1 });
    clampHpMp(p);
    ev.push({ t: 'msg', text: `Đã trang bị ${def.name}${e.plus ? ' +' + e.plus : ''}.`, color: '#e0e0e0' });
  },

  unequip(p, a, ev) {
    const it = p.equip[a.slot];
    if (!it) fail('Ô này đang trống.');
    if (bagFree(p) < 1) fail('Túi đã đầy.');
    p.equip[a.slot] = null;
    p.bag.push({ ...it, qty: 1 });
    clampHpMp(p);
  },

  use(p, a, ev, userId) {
    const e = p.bag.find(x => x.id === a.item);
    if (!e) fail('Hết ' + (G.ITEMS[a.item]?.name || 'vật phẩm') + '.');
    const def = G.ITEMS[e.id];
    if (def.kind === 'transform_book') {
      const id = def.transform;
      const awT = G.awakenTierOf(id);   // sách Biến Hình I–V → ấn 1–5
      if (awT) {
        // Mở lần lượt: đã có ấn này rồi, thiếu ấn trước, chưa đủ cấp hay chưa làm nhiệm vụ NPC ẩn thì chưa đọc được
        if ((p.awakenTier || 0) >= awT || (p.awakenTier || 0) < awT - 1 || p.level < G.AWAKENS[awT - 1].level || !p.advancement.done[id]) fail('Sách này chưa thể sử dụng.');
      }
      if (id === 'evolution') {
        // Đọc sách này là ĐỔI HẲN sang chức nghiệp 2: p.school thành id nhánh, không có đường quay lại.
        const evo = G.evolutionOf(p.school);
        if (!evo) fail('Class hiện tại không có chức nghiệp 2.');
        if (G.isEvolved(p.school)) fail('Bạn đã ở chức nghiệp 2 rồi.');
        if (p.level < 25 || !p.advancement.done.evolution) fail('Sách này chưa thể sử dụng với class/cấp hiện tại.');
        e.qty--;
        if (e.qty <= 0) p.bag.splice(p.bag.indexOf(e), 1);
        p.advancement.unlocked[evo] = true;   // dữ liệu cũ vẫn đọc được
        setSchool(p, evo, ev);   // setSchool tự báo "Tiến hóa thành ..."
        return;
      }
      p.awakenTier = awT;
      e.qty--;
      if (e.qty <= 0) p.bag.splice(p.bag.indexOf(e), 1);
      p.formChoice = id;
      const label = 'Biến Hình ' + ['I', 'II', 'III', 'IV', 'V'][awT - 1];
      ev.push({ t: 'msg', text: `[Hệ thống] Đã mở khóa ${label}. Bật/tắt bằng nút biến hình (⚡).`, color: '#ffd54f' });
      return;
    }
    if (def.kind === 'ult_book') {
      if (!p.school) fail('Hãy thức tỉnh class trước khi đọc Sách Tuyệt Kỹ.');
      // Sách riêng (def.skill) dạy đúng tuyệt kỹ ghi trên sách; sách chức nghiệp dạy tuyệt kỹ đặc trưng của class
      const id = def.skill || G.signatureUlt(p);
      const sk = id && G.SKILLS[id];
      if (!sk || !sk.ult) fail('Class hiện tại không có tuyệt kỹ tương ứng.');
      if (!G.ultFits(p, sk)) fail('Tuyệt kỹ này không phù hợp với class của bạn.');
      if (G.skillLevel(p, id)) fail('Bạn đã học tuyệt kỹ này rồi.');
      if (sk.level > p.level) fail(`Cần đạt cấp ${sk.level} để học ${sk.name}.`);
      // Tuyệt Phẩm là trụ riêng: mở ở p.superUlts, không tốn ô học tuyệt kỹ, không có cấp.
      if (sk.superUlt) {
        if (!G.ultFits(p, sk)) fail('Tuyệt Phẩm này không phù hợp với class của bạn.');
        if (G.ownsSuperUlt(p, id)) fail('Bạn đã sở hữu Tuyệt Phẩm này rồi.');
        e.qty--;
        if (e.qty <= 0) p.bag.splice(p.bag.indexOf(e), 1);
        G.learnSuperUlt(p, id);
        ev.push({ t: 'msg', text: `[Hệ thống] Đọc Sách Tuyệt Phẩm: đã sở hữu ${sk.name} (dùng được ngay, chỉ số cố định).`, color: '#d66cff' });
        return;
      }
      if (G.usedSkillSlots(p, true) >= G.skillCap(p, true)) fail('Đã hết ô học tuyệt kỹ. Dùng Sách Mở Rộng Ô Tuyệt Kỹ hoặc Sách Tẩy Kỹ Năng.');
      e.qty--;
      if (e.qty <= 0) p.bag.splice(p.bag.indexOf(e), 1);
      learnNewSkill(p, id);
      ev.push({ t: 'msg', text: `[Hệ thống] Đọc Sách Tuyệt Kỹ: đã học ${sk.name}.`, color: '#ffd54f' });
      return;
    }
    if (def.kind === 'skill_book') {
      if (!p.school) fail('Hãy thức tỉnh class trước khi đọc Sách Kỹ Năng.');
      const id = def.skill, sk = G.SKILLS[id];
      if (!sk || sk.ult) fail('Sách này không hợp lệ.');
      if (!G.availableSkills(p).includes(id)) fail(`Kỹ năng này thuộc class khác (${G.SCHOOLS[G.baseSchool(sk.evolutionKey || sk.school)]?.name || 'không rõ'}). Đổi sang class đó mới đọc được.`);
      if (G.skillLevel(p, id)) fail('Bạn đã học kỹ năng này rồi.');
      if (sk.level > p.level) fail(`Cần đạt cấp ${sk.level} để học ${sk.name}.`);
      if (G.usedSkillSlots(p, false) >= G.skillCap(p, false)) fail('Đã hết ô học kỹ năng thường. Dùng Sách Mở Rộng Ô Kỹ Năng hoặc Sách Tẩy Kỹ Năng.');
      e.qty--;
      if (e.qty <= 0) p.bag.splice(p.bag.indexOf(e), 1);
      learnNewSkill(p, id);
      ev.push({ t: 'msg', text: `[Hệ thống] Đọc Sách Kỹ Năng: đã học ${sk.name}.`, color: '#4fc3f7' });
      return;
    }
    if (def.kind === 'slot_book') {
      const key = def.ult ? 'ult' : 'normal';
      p.skillExpand = p.skillExpand || { normal: 0, ult: 0 };
      if ((p.skillExpand[key] || 0) >= G.skillExpandMax(!!def.ult)) fail(`Đã mở rộng tối đa ${G.skillExpandMax(!!def.ult)} ô học ${def.ult ? 'tuyệt kỹ' : 'kỹ năng thường'}.`);
      e.qty--;
      if (e.qty <= 0) p.bag.splice(p.bag.indexOf(e), 1);
      p.skillExpand[key] = (p.skillExpand[key] || 0) + 1;
      ev.push({ t: 'msg', text: `[Hệ thống] Đã mở thêm 1 ô học ${def.ult ? 'tuyệt kỹ' : 'kỹ năng thường'} (${G.skillCap(p, !!def.ult)} ô).`, color: '#ffd54f' });
      return;
    }
    if (def.kind === 'erase_book') fail('Sách Tẩy Kỹ Năng không đọc được. Mang đến Hội trưởng Khải để tẩy điểm kỹ năng.');
    if (def.kind === 'book') {
      // Mỗi nhân vật đọc tối đa SKILL_BOOK_MAX cuốn = +7 điểm kỹ năng từ sách
      const used = p.skillBooks || 0;
      if (used >= G.SKILL_BOOK_MAX) fail(`Đã đọc đủ ${G.SKILL_BOOK_MAX} cuốn sách kỹ năng (tối đa +${G.SKILL_BOOK_MAX} điểm từ sách). Điểm còn lại kiếm bằng cách thăng cấp.`);
      e.qty--;
      if (e.qty <= 0) p.bag.splice(p.bag.indexOf(e), 1);
      p.skillPoints += 1;
      p.skillBooks = used + 1;
      ev.push({ t: 'msg', text: `[Hệ thống] Đọc Sách kỹ năng: +1 điểm kỹ năng (${p.skillBooks}/${G.SKILL_BOOK_MAX} cuốn).`, color: '#4fc3f7' });
      return;
    }
    if (def.kind === 'potential_book') {
      // Sách tiềm năng: +N điểm tiềm năng ngay (không giới hạn số cuốn; số lượng do phần thưởng nhiệm vụ quyết định)
      e.qty--;
      if (e.qty <= 0) p.bag.splice(p.bag.indexOf(e), 1);
      const n = def.potential || G.STAT_POINTS_PER_LEVEL;
      p.freePoints += n;
      ev.push({ t: 'msg', text: `[Hệ thống] Đọc Sách tiềm năng: +${n} điểm tiềm năng.`, color: '#69f0ae' });
      return;
    }
    if (def.kind === 'boost') {
      const now = Date.now();
      p.boosts = p.boosts || {};
      const left = G.boostLeft(p, def.boost, now);
      if (left + def.minutes * 60000 > G.BOOST_MAX_MS) fail('Đã cộng dồn tối đa 24 giờ, dùng tiếp khi bớt thời gian.');
      p.boosts[def.boost] = now + left + def.minutes * 60000;
      e.qty--;
      if (e.qty <= 0) p.bag.splice(p.bag.indexOf(e), 1);
      const total = Math.round((left + def.minutes * 60000) / 60000);
      ev.push({ t: 'msg', text: `[Hệ thống] Bùa x${def.mul}: ${total} phút.`, color: '#ffd54f' });
      return;
    }
    if (def.kind !== 'potion') fail('Không dùng được.');
    if ((def.level || 1) > p.level) fail(`Cần đạt cấp ${def.level}.`);
    const now = Date.now();
    if (now - (lastPotion.get(userId) || 0) < 400) fail('Từ từ thôi!');
    lastPotion.set(userId, now);
    const st = G.calcStats(p, { form: !!p.formActive });
    // Máu / MP THẬT do server giữ (cầu nối cache ghi vào p trước hành động); không tin số client gửi
    const hp = p.hp ?? st.maxHp;
    const mp = p.mp ?? st.maxMp;
    const healHp = (def.hp || 0) + (def.hpPct ? Math.round(st.maxHp * def.hpPct) : 0);
    p.hp = Math.min(st.maxHp, Math.round(hp + healHp));
    p.mp = Math.min(st.maxMp, Math.round(mp + (def.mp || 0)));
    if (def.cleanse) ev.push({ t: 'cleanse' });
    e.qty--;
    if (e.qty <= 0) p.bag.splice(p.bag.indexOf(e), 1);
    ev.push({ t: 'heal', hp: healHp, mp: def.mp || 0 });
  },

  // Nhặt đồ trên đất
  pickup(p, a, ev) {
    pruneLoot(p);
    const l = p.loot.find(x => x.lid === Number(a.lid));
    if (!l || l.map !== p.map) fail('Món đồ đã biến mất.');
    if (!addInst(p, l.inst)) { ev.push({ t: 'bagfull' }); fail('Túi đã đầy! Về làng bán bớt hoặc gửi kho.'); }
    p.loot.splice(p.loot.indexOf(l), 1);
    const def = G.ITEMS[l.inst.id];
    ev.push({ t: 'picked', lid: l.lid });
    ev.push({ t: 'msg', text: `Nhặt được ${instName(l.inst)}${def.slot ? ` [${G.QUALITY_NAMES[l.inst.q]}]` : ''}.`, color: qualityColor(def.slot ? l.inst.q : 1) });
  },

  // Kho riêng từng làng: chỉ gửi / lấy được ở kho của làng đang đứng
  store(p, a) {
    if (!roleHere(p, 'storage')) fail('Hãy đến gặp Quản kho của làng.');
    const kho = storageFor(p, p.map);
    const e = bagEntry(p, a.uid);
    const def = G.ITEMS[e.id];
    if (def.stack) {
      const s = kho.find(x => x.id === e.id);
      if (s) s.qty += e.qty;
      else { if (kho.length >= G.STORAGE_SIZE) fail('Kho của làng này đã đầy.'); kho.push({ ...e }); }
    } else {
      if (kho.length >= G.STORAGE_SIZE) fail('Kho của làng này đã đầy.');
      kho.push({ ...e });
    }
    p.bag.splice(p.bag.indexOf(e), 1);
  },

  retrieve(p, a) {
    if (!roleHere(p, 'storage')) fail('Hãy đến gặp Quản kho của làng.');
    const kho = storageFor(p, p.map);
    const e = kho.find(x => x.uid === Number(a.uid));
    if (!e) fail('Không có trong kho của làng này.');
    if (bagFree(p) < slotsNeeded(p, e.id, e.qty)) fail('Túi đã đầy.');
    kho.splice(kho.indexOf(e), 1);
    if (G.ITEMS[e.id].stack) addItem(p, e.id, e.qty);
    else p.bag.push(e);
  },

  // Gột Vết Nhiễm: đứng ở Dược sư, dùng 1 Thuốc chữa nhiễm đỏ để gột sạch vết nhiễm của MỘT món.
  // Gột xong mất phần chỉ số cộng thêm của nhiễm (18%) nhưng lấy lại được máu tối đa và hồi máu.
  // Đây là chỗ thuoc_nhiem_do có tác dụng thật, không chỉ là bình máu 50%.
  cleanse_nhiem(p, a, ev) {
    // Dược sư là NPC role 'shop' có shopKind 'herb' — không phải role riêng
    const npc = G.npcByRole(p, p.map, 'shop');
    if (!npc || G.NPCS[npc].shopKind !== 'herb') fail('Hãy đến gặp Dược sư.');
    if (countItem(p, 'thuoc_nhiem_do') < 1) fail('Cần 1 Thuốc chữa nhiễm đỏ.');
    const target = a.slot ? p.equip[a.slot] : bagEntry(p, a.uid);
    if (!target) fail('Không có trang bị.');
    const def = G.ITEMS[target.id];
    if (!def.slot) fail('Chỉ gột được trang bị.');
    if (!(target.nhiem > 0)) fail('Món này không bị nhiễm đỏ.');
    const tier = target.nhiem;
    removeItem(p, 'thuoc_nhiem_do', 1);
    G.cleanseNhiem(target);
    clampHpMp(p);
    ev.push({ t: 'msg', text: `Gột sạch Vết Nhiễm bậc ${tier} trên ${def.name}. Mất phần chỉ số cộng thêm, lấy lại máu tối đa.`, color: '#a5d6a7' });
  },
};

module.exports = actions;
