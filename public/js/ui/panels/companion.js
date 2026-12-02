'use strict';
/* UI · Thú đồng hành: thú hỗ trợ nhận bằng mã quà tặng, mỗi lần gọi 1 con, mỗi loài một nội tại, mặc được trang bị thú. */
(() => {
  const { G, esc } = UI._;

  // Thanh chỉ số nhỏ cho thú
  const bar = (label, cur, max, cls) => {
    const pc = max ? Math.min(100, Math.max(0, cur / max * 100)) : 0;
    return `<div class="pet-bar ${cls}"><span>${label}</span><i style="width:${pc}%"></i><b>${Math.round(cur)}/${Math.round(max)}</b></div>`;
  };

  function panelCompanion() {
    const p = App.player;
    const own = (p.mounts && p.mounts.owned) || [];
    const summoned = p.mounts?.summoned || (p.mounts?.active ? [p.mounts.active] : []);
    const pets = p.pets || {};

    const head = `<div class="pet-head">
      <div class="pet-head-ic">🐕</div>
      <div class="pet-head-txt">
        <b>Thú đồng hành</b>
        <small>Nhận qua mã quà tặng · Chỉ số lớn theo cấp của bạn, thêm trang bị thú · Mỗi loài một nội tại</small>
      </div>
      <div class="pet-head-count"><b>${summoned.length}</b><small>đang theo</small></div>
    </div>
    <p class="muted pet-note">Mỗi lần gọi 1 thú. Thú đi theo, đánh quái bạn đang đánh, bị quái phản đòn và đỡ thay bạn một phần sát thương. Nội tại có tác dụng khi thú còn sống; thú gục thì trả MP để gọi lại.</p>`;

    const cards = Object.entries(G.MOUNTS).map(([id, m]) => {
      const has = own.includes(id), on = summoned.includes(id), pet = pets[id] || {};
      const ps = G.companionStats(p, id);
      const petSkillId = p.mounts?.skills?.[id] || p.mounts?.skill || 'bite';
      const petSkill = G.PET_SKILLS[petSkillId] || G.PET_SKILLS.bite;
      const down = on && G.mountDown(p, id);
      const recallBtn = down ? `<button class="btn small primary" data-act="mount_recall">↻ Gọi lại · ${G.mountRecallCost(p, App.stats?.costMul || 1)} MP</button>` : '';

      const btn = !has ? '<span class="pet-lock">🔒 Nhận qua mã quà tặng</span>'
        : on ? `<button class="btn small" data-act="mount_set" data-id="${id}">Thu hồi</button>`
          : `<button class="btn small primary" data-act="mount_set" data-id="${id}">Triệu hồi · 10 MP</button>`;

      const skillSlot = on ? `<div class="pet-skill-pick">
          <div class="pet-sub">Ô kỹ năng</div>
          <div class="row pet-skills">${Object.entries(G.PET_SKILLS).map(([sid, sk]) =>
            `<button class="btn small${sid === petSkillId ? ' primary' : ''}" data-act="pet_skill" data-id="${id}" data-skill="${sid}" title="${esc(sk.desc)}">
              ${sk.icon} ${esc(sk.name)}<small>${sk.mp} MP · ${sk.sta} thể lực</small></button>`).join('')}</div>
        </div>` : '';

      const live = on ? `<div class="pet-bars">
          ${bar('❤', pet.hp ?? ps.maxHp, ps.maxHp, 'hp')}
          ${bar('💠', pet.mp ?? ps.maxMp, ps.maxMp, 'mp')}
          ${bar('⚡', pet.sta ?? ps.maxSta, ps.maxSta, 'sta')}
        </div>
        ${skillSlot}
        <small class="muted">${down ? 'Thú đang gục: không đánh, không đỡ, mất nội tại.' : `Đang tự dùng ${esc(petSkill.name)}.`}</small>` : '';

      return `<div class="pet-card${has ? '' : ' locked'}${on ? ' on' : ''}">
        <div class="pet-card-top">
          <div class="pet-ava">${m.icon}</div>
          <div class="pet-id">
            <b>${esc(m.name)}${down ? ' <span class="muted">· 💀 đã gục</span>' : on ? ' <span class="okc">· đang theo</span>' : ''}</b>
            <small>${esc(m.desc)}</small>
            <small class="okc">✦ ${esc(m.passiveText)}</small>
            <div class="pet-stats">
              <span>❤ ${Math.round(ps.maxHp)}</span><span>⚔ ${Math.round(ps.atk)}</span>
              <span>🛡 ${Math.round(ps.def)}</span><span>💠 ${Math.round(ps.maxMp)}</span>
            </div>
          </div>
          <div class="pet-card-act">${recallBtn}${btn}</div>
        </div>
        ${live}
        ${has ? UI._.petGearHtml(id) : ''}
      </div>`;
    }).join('');

    return ['Thú đồng hành', `<div class="pet-wrap">${head}<div class="pet-list">${cards}</div></div>`];
  }

  Object.assign(UI._, { panelCompanion });
  Object.assign(UI._.PANELS, { companion: panelCompanion });
})();
