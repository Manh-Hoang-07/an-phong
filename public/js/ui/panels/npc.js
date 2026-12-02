'use strict';
/* UI · Hội thoại NPC và lời thoại cốt truyện. */
(() => {
  const { G, $, esc, fmt, NPC_ICONS, keyText, questReady, openPanel } = UI._;

  // ---------- NPC
  function openNpc(id) { openPanel('npc', { id, force: true }); }

  function panelNpc({ id, say }) {
    const n = G.NPCS[id], p = App.player;
    UI._.S.npcId = id;
    const q = G.QUESTS[p.quest.step];
    const opts = [];
    // Đang đi gặp theo lời giới thiệu thì chưa mở: chỉ trò chuyện như NPC thường
    if (id === 'npc_an' && G.hiddenNpcUnlocked(p)) {
      // Chỉ hiện ấn kế tiếp (ấn mở lần lượt) cùng Tiến Hóa Chức Nghiệp; xếp theo cấp yêu cầu
      const nextAw = G.AWAKENS[p.awakenTier || 0];
      const milestones = [['evolution',25,'Sách Tiến Hóa Chức Nghiệp']];
      if (nextAw) milestones.push(['awaken' + nextAw.tier, nextAw.level, 'Sách Biến Hình ' + ['I','II','III','IV','V'][nextAw.tier - 1]]);
      milestones.sort((a, b) => a[1] - b[1]);
      const qx = p.advancement?.quest;
      if (qx) opts.push(`<button class="btn ${qx.progress>=qx.need?'primary':''}" data-act="advancement_complete" ${qx.progress>=qx.need?'':'disabled'}>✔ Trả thử thách ${qx.progress}/${qx.need}</button>`);
      else for (const [mid,lv,label] of milestones) if (!p.advancement?.done?.[mid] && !(mid === 'evolution' && !G.EVOLUTIONS[p.school])) opts.push(`<button class="btn ${p.level>=lv?'primary':''}" data-act="advancement_accept" data-milestone="${mid}" ${p.level>=lv?'':'disabled'}>📜 ${label}${p.level>=lv?'':` (cần cấp ${lv})`}</button>`);
      // Class đặc biệt mở bằng mật mã (Toàn Năng): thức tỉnh ở đây, chỉ khi đã mở khóa
      for (const [sid, sc] of Object.entries(G.SCHOOLS)) {
        if (!sc.special || sc.evolved || !p.unlocks[sid] || p.school === sid) continue;
        opts.push(`<button class="btn ${p.level >= 5 ? 'primary' : ''}" data-act="awaken_pick" data-school="${sid}" ${p.level >= 5 ? '' : 'disabled'}>${sc.icon} Thức tỉnh ${esc(sc.name)}${p.level >= 5 ? '' : ' (cần cấp 5)'}</button>`);
      }
      opts.push('<button class="btn" data-act="close">Tạm biệt</button>');
      return [n.name, `<div class="dialog"><div class="face">☠</div><div class="text" style="flex:1"><p>Ba con đường. Ba cuốn sách. Chứng minh sức mạnh bằng cách hạ quái rồi trở về đây.</p><div class="opts">${opts.join('')}</div></div></div>`];
    }
    if (q && q.npc === id) {
      if (p.quest.state === 'none') {
        const need = G.questMinLevel(q);
        if (p.level < need) opts.push(`<button class="btn" disabled>🔒 Nhiệm vụ: ${esc(q.name)} (cần cấp ${need})</button>`);
        else opts.push(`<button class="btn" data-act="quest_view">❗ Nhiệm vụ: ${esc(q.name)}</button>`);
      }
      // Nhận ở đâu trả ở đó: nhiệm vụ nhận ở bản đồ khác thì phải quay về đó mới trả được
      else if (questReady() && p.quest.map && p.quest.map !== p.map && G.MAPS[p.quest.map]) opts.push(`<button class="btn" disabled>🏁 Hãy quay về ${esc(G.MAPS[p.quest.map].name)} để trả nhiệm vụ</button>`);
      else if (questReady() && q.choices) for (const c of q.choices) opts.push(`<button class="btn primary" data-act="quest_complete" data-choice="${esc(c.id)}">💬 ${esc(c.label)}</button>`);
      else if (questReady()) opts.push(`<button class="btn primary" data-act="quest_complete">✔ Trả nhiệm vụ: ${esc(q.name)}</button>`);
      else opts.push(`<button class="btn" data-act="open" data-panel="quest">… Đang làm: ${esc(q.name)}</button>`);
    }
    if (id === 'lao_su' && !p.school && q && q.id === 'q6' && p.quest.state === 'active') {
      opts.push(`<button class="btn ${p.level >= 5 ? 'primary' : ''}" data-act="open" data-panel="school" ${p.level >= 5 ? '' : 'disabled'}>✨ Thức tỉnh class${p.level >= 5 ? '' : ' (cần cấp 5)'}</button>`);
    }
    // Thức tỉnh biến hình: ấn 1 tại Hội trưởng Khải (cấp 25), ấn 2 tại Lữ khách (cấp 45)
    // Đánh giá hạng thợ săn (không tự lên theo cấp)
    const nr = G.nextRank(p);
    if (id === 'lao_su' && nr) {
      const can = p.level >= nr.level;
      opts.push(`<button class="btn ${can ? 'primary' : ''}" data-act="rank_eval" ${can ? '' : 'disabled'}>📋 Đánh giá hạng: ${G.playerRank(p)} → ${nr.rank}${can ? '' : ` (cần cấp ${nr.level})`}</button>`);
    }
    if (id === 'lao_su' && p.school && Object.keys(p.skills || {}).length) {
      const books = p.bag.filter(e => e.id === 'sach_tay_ky_nang').reduce((x, e) => x + e.qty, 0);
      const label = books
        ? `♻️ Tẩy điểm kỹ năng (1 Sách Tẩy + ${fmt(G.resetPointsCost(p.level))} xu)`
        : `♻️ Tẩy điểm kỹ năng — cần 1 Sách Tẩy Kỹ Năng (đang có 0). Mua ở Lầu Trân Bảo bằng Linh Ngọc.`;
      opts.push(`<button class="btn${books ? '' : ' danger'}" data-act="reset_skills" ${books ? '' : 'disabled'}>${label}</button>`);
    }
    // Phụ tuyến do NPC này giao
    for (const sq of G.SIDE_QUESTS.filter(x => x.npc === id)) {
      if (G.sideDone(p, sq.id)) continue;
      if (G.sideActive(p, sq.id)) {
        if (G.sideReady(p, sq.id)) opts.push(`<button class="btn primary" data-act="side_complete" data-id="${sq.id}">✔ Trả phụ tuyến: ${esc(sq.name)}</button>`);
        else opts.push(`<button class="btn" data-act="open" data-panel="quest">… Phụ tuyến: ${esc(sq.name)}</button>`);
      } else if (G.sideAvailable(p, sq.id)) {
        opts.push(sq.skill
          ? `<button class="btn" data-act="side_view" data-id="${sq.id}">📘 ${esc(sq.name)} (cấp ${G.SKILLS[sq.skill].level}) · ${fmt(sq.fee || 0)} xu</button>`
          : `<button class="btn" data-act="side_view" data-id="${sq.id}">❗ Phụ tuyến: ${esc(sq.name)}</button>`);
      }
    }
    if (id === 'su_pho') {
      const usedN = G.usedSkillSlots(p, false), capN = G.skillCap(p, false);
      if (!p.school) opts.unshift('<button class="btn" disabled>Hãy thức tỉnh class trước khi học kỹ năng.</button>');
      else if (!opts.some(o => o.includes('📘') || o.includes('❗'))) opts.unshift('<button class="btn" disabled>Chưa có chiêu nào hợp class và cấp của cậu để học.</button>');
      opts.push(`<div class="muted" style="font-size:12px;margin-top:4px">Đã học ${usedN}/${capN} kỹ năng thường. Làm nhiệm vụ nhận sách rồi đọc trong Túi đồ; đầy ô thì dùng Sách Mở Rộng Ô Kỹ Năng hoặc giữ sách để đổi.</div>`);
    }
    if (n.role === 'daily') opts.push('<button class="btn primary" data-act="open" data-panel="daily">📋 Xem nhiệm vụ hằng ngày</button>');
    if (n.role === 'mystic') {
      // Lữ khách chỉ nhận mật mã. Mọi việc chuyển chức (class đặc biệt, chức nghiệp 2) chỉ có ở NPC ẩn.
      opts.push('<button class="btn" data-act="open" data-panel="code">🔑 Nói mật mã</button>');
    }
    if (n.shop) opts.push(`<button class="btn" data-act="open" data-panel="shop" data-npc="${id}">🛒 Mua bán</button>`);
    if (n.role === 'market') opts.push(`<button class="btn primary" data-act="open_market">🛒 Mở chợ người chơi</button>`);
    if (n.role === 'smith') opts.push('<button class="btn" data-act="open" data-panel="smith">⚒️ Nâng cấp trang bị</button>');
    if (n.role === 'teleport') {
      opts.push('<button class="btn primary" data-act="open" data-panel="teleport">🌀 Dịch chuyển giữa các Tân Đô</button>');
      // Điểm hồi sinh: chỉ đặt được ở Tân Đô (npc trạm cũng có ở một số map không phải làng, nhưng luật chặn ở server).
      if (G.villageOf(p.map) === p.map) {
        const saved = G.respawnPointOf(p, p.map);
        opts.push(`<button class="btn" data-act="set_respawn">⚑ ${saved ? 'Cập nhật điểm hồi sinh' : 'Đặt điểm hồi sinh'}${saved ? ' (đã lưu ở làng này)' : ''}</button>`);
      }
    }
    if (n.role === 'storage') opts.push('<button class="btn" data-act="open" data-panel="storage">📦 Gửi / lấy đồ</button>');
    opts.push('<button class="btn" data-act="close">Tạm biệt</button>');
    const text = (say || [n.greet]).map(l => `<p>${esc(l)}</p>`).join('');
    return [n.name, `<div class="dialog"><div class="face">${NPC_ICONS[id] || '🙂'}</div><div class="text" style="flex:1">${text}<div class="opts">${opts.join('')}</div></div></div>`];
  }

  function panelStory({ id, lines, button }) {
    const n = G.NPCS[id];
    return [n.name, `<div class="dialog"><div class="face">${NPC_ICONS[id] || '🙂'}</div><div class="text" style="flex:1">` +
      lines.map(l => `<p class="${l.startsWith('[Hệ thống]') ? 'sysline' : ''}">${esc(keyText(l))}</p>`).join('') + `<div class="opts">${button}</div></div></div>`];
  }

  Object.assign(UI._, { openNpc, panelNpc, panelStory });
  Object.assign(UI._.PANELS, { npc: panelNpc, story: panelStory });
  Object.assign(UI, { openNpc });
})();
