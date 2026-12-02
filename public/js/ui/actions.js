'use strict';
/* UI · Xử lý bấm nút trong các bảng (data-act). */
(() => {
  const { G, $, openPanel, closePanel, renderPanel, act, hideTip, openNpc, S } = UI._;

  // ------------------------------------------------------------ Bấm nút
  async function onClick(e) {
    const selEl = e.target.closest('[data-sel]');
    const el = e.target.closest('[data-act]');
    if (selEl && !el) {
      const [where, key] = selEl.dataset.sel.split(':');
      S.selected = { where, key };
      S.confirmDrop = null;
      S.detailOpen = null;
      renderPanel();
      return;
    }
    if (!el || el.disabled) return;
    // Bấm ra ngoài khung chi tiết thì đóng; bấm trong khung thì không.
    // Nút Đóng nằm TRONG khung nên phải chừa nó ra, nếu không thì bấm mãi không đóng được.
    if (el.dataset.act === 'close_detail' && e.target.closest('[data-stop]') && !el.dataset.close) return;
    const a = el.dataset.act, ds = el.dataset;
    Sound.play('click');
    // Nút mờ đi trong lúc chờ server, không bấm lặp được
    el.classList.add('busy');
    try {
    switch (a) {
      case 'close': closePanel(); break;
      case 'advancement_accept': { const r=await act('advancement_accept',{milestone:ds.milestone}); if(r.ok) openNpc('npc_an'); break; }
      case 'advancement_complete': { const r=await act('advancement_complete'); if(r.ok) openNpc('npc_an'); break; }
      case 'form_select': { const r=await act('form_select',{choice:ds.choice}); if(r.ok) { if(App.scene?.refreshPlayerLook) App.scene.refreshPlayerLook(); renderPanel(); } break; }
      case 'open':
        if (ds.panel === 'npc_lu') { openNpc('lu_khach'); break; }
        if (ds.panel === 'npc_an') { openNpc('npc_an'); break; }
        openPanel(ds.panel, { npc: ds.npc, force: true });
        if (ds.panel === 'code') S.codeMsg = '';
        if (ds.panel === 'code') setTimeout(() => { const i = $('code-input'); if (i) i.focus(); }, 50);
        break;
      case 'open_market': closePanel(); Social.openMarket(); break;
      case 'p_invite': Social.invite(ds.pinv); break;
      case 't_invite': Social.tradeInvite(ds.tinv); break;
      case 'p_leave': Social.leave(); break;
      case 'p_lead': Social.lead(ds.lead); break;
      case 'p_kick': Social.kick(ds.kick); break;
      case 'tab': openPanel(ds.tab, { force: true }); break;
      case 'daily_claim': await act('daily_claim', { i: Number(ds.i) }); break;
      case 'daily_bonus': await act('daily_bonus'); break;
      case 'weekly_claim': await act('weekly_claim', { kind: ds.kind }); renderPanel(); break;
      case 'toggle_sfx': Sound.setSfx(!Sound.settings.sfx); renderPanel(); break;
      case 'toggle_music': Sound.setMusic(!Sound.settings.music); renderPanel(); break;
      case 'toggle_quality': {
        const next = { auto: 'high', high: 'low', low: 'auto' }[Quality.mode];
        Quality.set(next);
        if (Quality.low && App.scene) App.scene.applyLowQuality();
        else if (next === 'high') { if (App.scene && App.scene.ensureMidLayer) App.scene.ensureMidLayer(); UI.log('Đã bật đồ họa chất lượng cao.', '#d7bd8a'); }
        if (App.refit) App.refit();   // đổi độ nét khung hình (Thấp: tối đa 1.5×)
        renderPanel();
        break;
      }
      case 'set_quality': {
        Quality.set(ds.mode);
        if (Quality.low && App.scene) App.scene.applyLowQuality();
        else if (ds.mode === 'high') { if (App.scene && App.scene.ensureMidLayer) App.scene.ensureMidLayer(); UI.log('Đã bật đồ họa chất lượng cao.', '#d7bd8a'); }
        if (App.refit) App.refit();
        renderPanel();
        break;
      }
      case 'open_detail': S.detailOpen = `${S.selected.where}:${S.selected.key}`; renderPanel(); break;
      case 'close_detail': S.detailOpen = null; renderPanel(); break;
      case 'learn_skill': await act('learn_skill', { skill: ds.skill }); break;
      case 'erase_skill':
        // Sách Tẩy Kỹ Năng giờ chỉ dùng ở Hội trưởng Khải, không xóa kỹ năng trực tiếp.
        break;
      case 'clear_slot': await act('set_skill', { slot: Number(ds.slot), skill: null }); break;
      case 'reset_skills': await act('reset_skills'); renderPanel(); break;
      case 'redeem': {
        const inp = $('code-input');
        const code = inp ? inp.value.trim() : '';
        if (!code) break;
        S.codeDraft = code; S.codeMsg = '';
        const r = await act('redeem', { code });
        if (r.ok) { S.codeDraft = ''; openNpc('lu_khach'); }
        else { S.codeMsg = r.error || 'Mật mã không đúng.'; renderPanel(); }
        break;
      }
      case 'awaken_pick': openPanel('code', { confirm: ds.school, force: true }); break;
      case 'awaken_special': {
        const r = await act('awaken_special', { school: ds.school });
        if (r.ok) { App.hp = App.player.hp; App.mp = App.player.mp; openPanel('skills', { force: true }); UI.banner('THỨC TỈNH · ' + G.SCHOOLS[ds.school].name, 2200); }
        break;
      }
      // Xác nhận thức tỉnh biến hình (ấn 1/2)
      case 'awaken_confirm': {
        const aw = G.nextAwaken(App.player);
        if (!aw) break;
        openPanel('story', { id: aw.npc, lines: aw.start,
          button: `<button class="btn primary" data-act="awaken_next" data-tier="${aw.tier}">⚡ Xác nhận thức tỉnh</button><button class="btn" data-act="close">Để sau</button>`,
          force: true });
        break;
      }
      case 'awaken_next': {
        const r = await act('awaken_next', {});
        if (r.ok) {
          const aw = GameData.awakenOf(App.player);
          if (aw) openPanel('story', { id: aw.npc, lines: aw.end, button: '<button class="btn primary" data-act="close">Tiếp tục</button>', force: true });
        }
        break;
      }
      case 'logout': if (App.logout) App.logout(); break;
      case 'fullscreen': if (App.fullscreen) App.fullscreen(); break;
      case 'equip': await act('equip', { uid: Number(ds.uid) }); S.selected = null; renderPanel(); break;
      case 'unequip': await act('unequip', { slot: ds.slot }); S.selected = null; renderPanel(); break;
      case 'use':
        if (['transform_book', 'book', 'ult_book', 'skill_book', 'slot_book'].includes(G.ITEMS[ds.item]?.kind)) { await act('use', { item: ds.item }); renderPanel(); }
        else App.scene.usePotion(ds.item === 'thuoc_nhiem_do' || ds.item.startsWith('binh_mau') ? 'hp' : 'mp', ds.item);
        break;
      case 'sell': await act('sell', { uid: Number(ds.uid), qty: Number(ds.qty) }); break;
      case 'drop': {
        const k = `${ds.uid}:${ds.qty}`;
        if (S.confirmDrop !== k) { S.confirmDrop = k; renderPanel(); break; }
        S.confirmDrop = null;
        const r = await act('drop', { uid: Number(ds.uid), qty: Number(ds.qty) });
        if (r.ok && !App.player.bag.some(e => e.uid === Number(ds.uid))) S.selected = null;
        renderPanel();
        break;
      }
      // Mua bằng xu. Sách của class khác: bấm lần đầu để hỏi xác nhận, lần hai mới mua.
      case 'buy': case 'buy_many': {
        const d = G.ITEMS[ds.item], pl = App.player;
        const unfit = d && pl.school && (
          (d.kind === 'ult_book' && d.skill && G.SKILLS[d.skill] && !G.ultFits(pl, G.SKILLS[d.skill])) ||
          (d.kind === 'skill_book' && !G.bookFits(pl, ds.item)));
        if (unfit && S.confirmBuy !== ds.item) { S.confirmBuy = ds.item; renderPanel(); break; }
        S.confirmBuy = null;
        const inp = el.closest('.shop-qty')?.querySelector('input');
        const qty = a === 'buy_many' ? Math.max(1, Math.min(Number(inp?.max) || 99, Math.floor(Number(inp?.value) || 1))) : Number(ds.qty) || 1;
        await act('buy', { npc: ds.npc, item: ds.item, qty });
        break;
      }
      // Lầu Trân Bảo (Linh Ngọc). Sách tuyệt kỹ không hợp class: bấm lần đầu để hỏi xác nhận, lần hai mới mua.
      case 'buy_ngoc': case 'buy_ngoc_many': {
        const d = G.ITEMS[ds.item], pl = App.player;
        const unfit = d && d.kind === 'ult_book' && d.skill && pl.school && G.SKILLS[d.skill] && !G.ultFits(pl, G.SKILLS[d.skill]);
        if (unfit && S.confirmNgoc !== ds.item) { S.confirmNgoc = ds.item; renderPanel(); break; }
        S.confirmNgoc = null;
        const inp = el.closest('.shop-qty')?.querySelector('input');
        const qty = a === 'buy_ngoc_many' ? Math.max(1, Math.min(Number(inp?.max) || 99, Math.floor(Number(inp?.value) || 1))) : Number(ds.qty) || 1;
        await act('buy_ngoc', { npc: ds.npc, item: ds.item, qty });
        break;
      }
      // Cửa hàng dạng ô: đổi tab Mua/Bán, đổi nhóm hàng, mua/bán theo số lượng nhập
      case 'shop_tab': S.shopTab = ds.tab; S.selected = null; S.detailOpen = null; renderPanel(); break;
      case 'shop_group': S.shopGroup = ds.key; S.selected = null; renderPanel(); break;
      case 'shop_step': {
        const inp = el.closest('.shop-qty')?.querySelector('input');
        if (inp) inp.value = Math.max(1, Math.min(Number(inp.max) || 99, (Number(inp.value) || 1) + Number(ds.d)));
        inp?.dispatchEvent(new Event('input', { bubbles: true }));
        break;
      }
      case 'sell_many': {
        const inp = el.closest('.shop-qty')?.querySelector('input');
        const qty = Math.max(1, Math.min(Number(inp?.max) || 99, Math.floor(Number(inp?.value) || 1)));
        await act('sell', { uid: Number(ds.uid), qty });
        break;
      }
      case 'add_stat': await act('add_stat', { stat: ds.stat, n: Number(ds.n) }); break;
      case 'set_skill': await act('set_skill', { slot: Number(ds.slot), skill: ds.skill }); break;
      case 'store': await act('store', { uid: Number(ds.uid) }); hideTip(); break;
      case 'cleanse_nhiem': {
        // Gột vết nhiễm: món đang mặc thì gửi theo ô, món trong túi thì gửi theo uid
        const payload = ds.where === 'equip' ? { slot: ds.slot } : { uid: Number(ds.uid) };
        await act('cleanse_nhiem', payload);
        renderPanel();
        break;
      }
      case 'retrieve': await act('retrieve', { uid: Number(ds.uid) }); hideTip(); break;
      case 'upgrade': {
        const s = S.selected;
        await act('upgrade', s.where === 'equip' ? { slot: s.key } : { uid: Number(s.key) });
        renderPanel();
        break;
      }
      case 'toggle_ky_nguyen': {
        // Bật / tháo Kỳ Nguyên. Không mất quyền, bật lại được.
        await act('toggle_ky_nguyen', { id: ds.id });
        renderPanel();
        break;
      }
      case 'smith_tab': S.smithTab = ds.tab; S.confirmSalvage = null; S.selected = null; renderPanel(); break;
      case 'reforge': {
        const s = S.selected;
        await act('reforge', s.where === 'equip' ? { slot: s.key } : { uid: Number(s.key) });
        renderPanel();
        break;
      }
      case 'repair': {
        const s = S.selected;
        await act('repair', s.where === 'equip' ? { slot: s.key } : { uid: Number(s.key) });
        renderPanel();
        break;
      }
      case 'repair_all': await act('repair_all', {}); renderPanel(); break;
      case 'socket': case 'unsocket': {
        const s = S.selected;
        if (!s) break;
        await act(ds.act, Object.assign(s.where === 'equip' ? { slot: s.key } : { uid: Number(s.key) }, ds.skill ? { skill: ds.skill } : {}));
        renderPanel();
        break;
      }
      case 'seal': {
        const s = S.selected;
        await act('seal', s.where === 'equip' ? { slot: s.key } : { uid: Number(s.key) });
        renderPanel();
        break;
      }
      case 'salvage': {
        const uid = Number(ds.uid);
        if (S.confirmSalvage !== uid) { S.confirmSalvage = uid; renderPanel(); break; }
        S.confirmSalvage = null;
        const r = await act('salvage', { uid });
        if (r.ok) S.selected = null;
        renderPanel();
        break;
      }
      case 'quest_view': {
        const q = G.QUESTS[App.player.quest.step];
        const need = G.questMinLevel(q);
        if (App.player.level < need) { UI.log(`Cần đạt cấp ${need} để nhận nhiệm vụ này.`, '#ffca28'); break; }
        openPanel('story', { id: q.npc, lines: q.start, button: '<button class="btn primary" data-act="quest_accept">Nhận nhiệm vụ</button>', force: true });
        break;
      }
      case 'quest_accept': {
        const q = G.QUESTS[App.player.quest.step];
        const r = await act('quest_accept');
        if (!r.ok) break;
        if (!Object.keys(q.obj).length) { await completeQuest(q); break; }
        closePanel();
        break;
      }
      case 'quest_complete': await completeQuest(G.QUESTS[App.player.quest.step], ds.choice); break;
      case 'side_view': {
        const sq = G.sideById(ds.id);
        if (!sq) break;
        const fee = sq.fee > 0 ? sq.fee.toLocaleString('vi-VN') : '';
        openPanel('story', { id: sq.npc, lines: fee ? sq.start.concat('[Hệ thống] Học phí: ' + fee + ' xu, trừ khi nhận.') : sq.start, button: `<button class="btn primary" data-act="side_accept" data-id="${sq.id}">${fee ? 'Trả ' + fee + ' xu và nhận' : 'Nhận phụ tuyến'}</button>`, force: true });
        break;
      }
      case 'side_accept': {
        const sq = G.sideById(ds.id);
        const r = await act('side_accept', { id: ds.id });
        if (r.ok && sq) closePanel();
        break;
      }
      case 'side_complete': {
        const sq = G.sideById(ds.id);
        const r = await act('side_complete', { id: ds.id });
        if (r.ok && sq) {
          Sound.play('quest');
          openPanel('story', { id: sq.npc, lines: sq.end, button: '<button class="btn primary" data-act="close">Đã hiểu</button>', force: true });
        }
        break;
      }
      case 'rank_eval': await act('rank_eval'); break;
      case 'mount_set': await act('mount_set', { id: ds.id }); renderPanel(); break;
      case 'mount_recall': await act('mount_recall'); renderPanel(); break;
      case 'pet_equip': await act('pet_equip', { pet: ds.pet, item: ds.item }); renderPanel(); break;
      case 'pet_unequip': await act('pet_unequip', { pet: ds.pet, slot: ds.slot }); renderPanel(); break;
      case 'summon_pick': await act('summon_pick', { id: ds.id }); renderPanel(); break;
      case 'summon_recall': await act('summon_recall'); renderPanel(); break;
      case 'shadow_toggle': await act('shadow_toggle'); renderPanel(); break;
      case 'shadow_recall': await act('shadow_recall'); renderPanel(); break;
      case 'shadow_party': await act('shadow_party', { uid: Number(ds.uid) }); renderPanel(); break;
      case 'shadow_release':
        if (S.confirmShadowRelease !== Number(ds.uid)) { S.confirmShadowRelease = Number(ds.uid); renderPanel(); break; }
        await act('shadow_release', { uid: Number(ds.uid) }); S.confirmShadowRelease = null; renderPanel(); break;
      case 'pet_skill': await act('pet_skill_set', { id: ds.id, skill: ds.skill }); renderPanel(); break;
      case 'use_boost': await act('use', { item: ds.item }); renderPanel(); break;
      case 'teleport_go': closePanel(); if (App.scene) App.scene.useTeleport(ds.to); break;
      case 'set_respawn': {
        const pl = App.scene && App.scene.player;
        const r = await act('set_respawn', pl ? { x: Math.round(pl.x), y: Math.round(pl.y) } : {});
        if (r.ok && S.npcId) openNpc(S.npcId);
        break;
      }
      case 'gate_go': closePanel(); if (App.scene) App.scene.usePortal(ds.ch); break;
      case 'school_pick': openPanel('school', { confirm: ds.school, force: true }); break;
      case 'choose_school': {
        const r = await act('choose_school', { school: ds.school });
        if (r.ok) { App.hp = App.player.hp; App.mp = App.player.mp; openNpc('lao_su'); UI.banner('THỨC TỈNH · ' + G.SCHOOLS[ds.school].name, 2200); }
        break;
      }
    }
    } finally { el.classList.remove('busy'); }
  }

  async function completeQuest(q, choice) {
    const r = await act('quest_complete', { choice });
    if (r.ok) Sound.play('quest');
    const picked = q.choices && q.choices.find(c => c.id === choice);
    if (r.ok) openPanel('story', { id: q.npc, lines: picked ? q.end.concat(picked.text) : q.end, button: '<button class="btn primary" data-act="close">Đã hiểu</button>', force: true });
  }

  Object.assign(UI._, { onClick, completeQuest });
})();
