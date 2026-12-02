'use strict';
/* WorldScene · Chiến đấu do SERVER tính (xem server/realtime/cstate.js, pcombat.js, assist.js, bossatk.js).
 *
 * Client chỉ gửi ý định (cast / swing / hit) và VẼ kết quả server gửi về:
 *   ps    máu / năng lượng / thể lực thật          pb    danh sách buff đang bật
 *   php   mình bị đánh (sát thương, né, khiên...)  pdie  mình đã gục
 *   pheal hồi máu / năng lượng                     cast_no  server từ chối lần dùng chiêu
 *   ast   trạng thái thú / linh thú                aact  một thú / bóng vừa đánh (chỉ để vẽ)
 *   shoff cạn MP, bóng ma tan
 *   pslow bị làm chậm                              bsh / bsx  đạn của trùm xuất hiện / biến mất
 *   form_end  biến hình tự kết thúc
 * Khi không nối được máy chủ (chế độ chơi riêng lẻ) mọi luật cũ ở combat.js / player.js vẫn chạy như trước.
 */
const SV_MSGS = new Set(['ps', 'pb', 'php', 'pdie', 'pheal', 'cast_ok', 'cast_no', 'ast', 'aact', 'pslow', 'bsh', 'bsx', 'bfx', 'form_end', 'shoff']);

WorldScene.mix(class WorldSvCombat {
  // Server là nguồn sự thật của chiến đấu: quái do server quản lý VÀ server báo `combat: 2` khi chào
  serverCombat() { return !!(this.netMobs && Realtime.combat >= 2); }

  onSvCombat(m) {
    const now = this.time.now;
    switch (m.t) {
      case 'ps':
        App.hp = m.hp; App.mp = m.mp; App.sta = m.sta; App.staLocked = !!m.lk;
        if (m.dead && !this.dead) this.die();   // đăng nhập lại khi đang gục: hiện bảng hồi sinh
        break;
      case 'pb': {
        // Danh sách buff thật của server thay bảng buff cục bộ (cùng dạng dữ liệu nên mọi nơi đọc buffs vẫn chạy)
        const fresh = {};
        for (const b of m.l) {
          fresh[b.id] = { name: b.name, until: now + b.left, dur: b.dur, skill: b.id, atk: b.atk, crit: b.crit, speed: b.speed,
            reduce: b.reduce, reflect: b.reflect, absorb: b.absorb, regen: b.regen, exec: b.exec };
        }
        this.buffs = fresh;
        break;
      }
      case 'php': this.onPlayerHit(m); break;
      case 'pdie': if (!this.dead) this.die(); break;
      case 'pheal':
        if (this.player) {
          if (m.hp) this.floatText(this.player.x, this.player.y - 30, '+' + m.hp, '#69f0ae', 16);
          if (m.mp) this.floatText(this.player.x, this.player.y - 46, '+' + m.mp, '#64b5f6', 14);
        }
        break;
      case 'cast_no': {
        // Server từ chối: gỡ hồi chiêu / buff tạm đã đặt ở máy mình; MP / thể lực thật tới theo gói ps
        if (m.id) { this.cooldowns[m.id] = 0; delete this.buffs[m.id]; }
        const why = { mp: 'Không đủ năng lượng!', sta: 'Hết thể lực!', cd: 'Kỹ năng chưa hồi xong.', lock: 'Kỹ năng đang bị phong ấn.', mplock: 'Năng lượng đang bị phong ấn.' }[m.why];
        if (why && m.id) UI.log(why, '#ffb74d');
        break;
      }
      case 'ast': {
        // Máu / MP / thể lực của thú và linh thú do server giữ: ghi đè trạng thái cục bộ để thanh hiện đúng
        const p = App.player;
        if (m.pets) {
          p.pets = p.pets || {};
          let flip = false;   // thú gục / đứng dậy thì nội tại đổi: tính lại chỉ số
          for (const id in m.pets) {
            const was = GameData.mountDown(p, id);
            p.pets[id] = Object.assign(p.pets[id] || {}, m.pets[id]);
            if (was !== GameData.mountDown(p, id)) flip = true;
          }
          if (flip) { App.recalcStats(); UI.refresh(); }
        }
        if (m.sum && p.summons) { p.summons.states = p.summons.states || {}; for (const id in m.sum) p.summons.states[id] = Object.assign(p.summons.states[id] || {}, m.sum[id]); }
        if (m.sh && p.shadows) {
          for (const soul of p.shadows.roster || []) {
            const s = m.sh[soul.uid];
            if (!s) continue;
            if (s[0] < 0) delete soul.hp; else soul.hp = s[0];
            if (s[1]) soul.dead = true; else delete soul.dead;
          }
        }
        break;
      }
      case 'shoff': GameData.shadowDismiss(App.player); break;
      case 'pslow':
        this.playerSlowUntil = Math.max(this.playerSlowUntil || 0, now + (m.ms || 0));
        if (this.player) this.floatText(this.player.x, this.player.y - 40, 'Chậm!', '#8fe0ff', 14);
        break;
      case 'bsh':   // đạn của trùm: server mô phỏng, client chỉ vẽ
        for (const s of m.l) {
          const img = this.add.image(s.x, s.y, s.k || 'proj_orb').setDepth(7).setTint(s.tint || 0xff7043).setBlendMode(Phaser.BlendModes.ADD);
          this.enemyShots.push({ id: s.id, img, vx: s.vx, vy: s.vy, life: s.life || 3, dmg: 0, owner: null, srv: true });
        }
        break;
      case 'bsx':
        for (const id of m.l) {
          const i = this.enemyShots.findIndex((p) => p.srv && p.id === id);
          if (i >= 0) { this.enemyShots[i].img.destroy(); this.enemyShots.splice(i, 1); }
        }
        break;
      case 'form_end':
        // Bản vá nhân vật (formActive = false) thường tới TRƯỚC gói này nên App.form đã tắt; vẫn phải dừng hiệu ứng biến hình
        if (App.form) this.endForm(m.why, true);
        else {
          try { this.formStop(); } catch (e) { /* bỏ qua */ }
          this.formReadyAt = now + 1500;
          if (m.why) UI.log(m.why, '#ffca28');
          UI.refresh();
        }
        break;
      default: break;   // cast_ok, aact, bfx: chưa cần vẽ thêm
    }
  }

  // Mình bị quái đánh trúng (server đã tính sát thương): chỉ dựng hiệu ứng, không tính gì
  onPlayerHit(m) {
    const now = this.time.now, pl = this.player;
    if (!pl) return;
    if (Number.isFinite(m.hp)) App.hp = m.hp;
    const txt = (t, c, y, s) => this.floatText(pl.x, pl.y - y, t, c, s);
    switch (m.k) {
      case 'dodge': txt('Né', '#8ef0ff', 34, 17); Sound.play('dodge'); this.invulnUntil = now + 300; return;
      case 'phase': txt('Xuyên Không', '#b388ff', 34, 16); Sound.play('dodge'); this.ringFx(pl.x, pl.y, 0xb388ff, 1.8); this.invulnUntil = now + 300; return;
      case 'stone': txt('🛡 Khiên Đá', '#a1887f', 46, 15); Sound.play('ward'); this.ringFx(pl.x, pl.y, 0xa1887f, 2.0); this.invulnUntil = now + 400; return;
      case 'absorb': txt('🔷' + (m.ab || 0), '#8fb4ff', 46, 13); this.invulnUntil = now + 500; return;
      case 'laststand': txt('🪬', '#ffe082', 46, 13); this.invulnUntil = now + 400; return;
      default: break;
    }
    this.hitAnimUntil = now + 260;
    Sound.play('hurt');
    this.lastHurt = now;
    this.invulnUntil = now + 700;
    txt('-' + (m.d || 0), '#ff5252', 30, 16);
    pl.setVelocity((m.dir || 1) * (m.push || 260), -220);
    this.knockUntil = now + 220;
    if (m.k === 'laststand_on') {
      Sound.play('ward');
      txt('🪬 Hộ Mệnh', '#ffe082', 52, 16);
      this.ringFx(pl.x, pl.y, 0xffe082, 2.4);
    }
  }
});
window.SV_MSGS = SV_MSGS;
