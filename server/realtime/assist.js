'use strict';
/*
 * THÚ ĐỒNG HÀNH, LINH THÚ, BÓNG MA — chạy trên SERVER.
 *
 * Trước đây client mô phỏng chúng (đi theo, chọn đòn, tính sát thương) rồi gửi gói sát thương gộp lên server.
 * Nay server quyết định: khi nào đánh, đòn nào, sát thương bao nhiêu, hao MP / thể lực của thú, thú gục / hồi sinh.
 * Client chỉ VẼ: nhận `aact` (một thực thể vừa đánh → phát hoạt ảnh) và `ast` (trạng thái máu / MP / thể lực của thú để hiện thanh).
 *
 * Vị trí của thú / bóng không có trên server (chúng bám theo chủ ở client). Server coi chúng LUÔN trong tầm đánh của mục tiêu
 * khi mục tiêu nằm trong 700 x 360 quanh chủ, cộng độ trễ chạy tới ASSIST_TRAVEL_MS mỗi lần đổi mục tiêu.
 *
 * Mục tiêu (giống focusMob của client cũ): quái chủ chỉ định tay (gói `pos` mang `tg`) hoặc quái chủ vừa đánh trong 3 giây.
 * Đòn của thú / bóng không có chí mạng và không hưởng buff tấn công của chủ, trừ buff "chỉ huy" (rage / frenzy).
 */
const G = require('../../shared');
const cache = require('../storage/cache');
const cstate = require('./cstate');
const pcombat = require('./pcombat');

const ASSIST_TRAVEL_MS = 500;
const FOCUS_MS = 3000;
const AST_GAP_MS = 500;           // gói `ast` tối đa 2 lần / giây khi có đổi

let X = null;
function bind(ctx) { X = ctx; }
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

function rt(cs) { return cs.as || (cs.as = { pets: {}, summon: {}, shadows: {}, upkeepAt: 0, strikeAt: 0, sumStrikeAt: 0, petStrikeAt: 0, focusUid: -1, sentAt: 0, sig: '', lastCombat: 0, awayUntil: 0 }); }

function focusOf(conn, cs, world, now) {
  let mob = null;
  const pick = (uid) => {
    const m = uid >= 0 ? world.byUid.get(uid) : null;
    if (m && m.alive && !m.def.passive && Math.abs(m.x - conn.x) < 700 && Math.abs(m.y - conn.y) < 360) return m;
    return null;
  };
  if (cs.manualTarget >= 0 && now - cs.manualAt < 8000) mob = pick(cs.manualTarget);
  if (!mob && now - cs.lastHitAt < FOCUS_MS) mob = pick(cs.lastHitUid);
  return mob;
}

function hitMob(conn, world, mob, dmgRaw, src, now, extra) {
  const dmg = Math.max(1, Math.round(dmgRaw * (1 - G.defReduce(mob.def.def, mob.def.level))));
  world.applyHit(mob, conn.id, { dmg, crit: false, src, dir: conn.x < mob.x ? 1 : -1, slow: extra && extra.slow || 0, freeze: 0, stun: 0, knock: 0 }, now);
}

// ---------------------------------------------------------------- Tick mỗi 100ms cho một người chơi
function tick(conn, cs, now, world) {
  if (!world || cs.dead) return;
  const p = cache.peekPlayer(conn.userId);
  if (!p) return;
  const a = rt(cs);
  const dt = 0.1;
  const cmd = cstate.buffOn(cs, 'rage', now);          // chỉ huy: tăng công / tốc đánh cho thú và linh thú
  const frenzy = cstate.buffOn(cs, 'frenzy', now);
  const focus = focusOf(conn, cs, world, now);
  if (focus && a.focusUid !== focus.uid) { a.focusUid = focus.uid; a.awayUntil = now + ASSIST_TRAVEL_MS; a.strikeAt = a.awayUntil + G.SHADOW_HIT.every; a.sumStrikeAt = a.petStrikeAt = a.awayUntil + G.SUMMON_HIT.every; }
  if (!focus) a.focusUid = -1;
  let dirty = false;

  // --- Thú đồng hành (mỗi lần một con). Gục thì nằm đó tới khi chủ trả MP gọi lại.
  const petId = G.activeMount(p);
  if (petId) {
    const id = petId, def = G.MOUNTS[id];
    if (!p.pets) p.pets = {};
    const state = p.pets[id] || (p.pets[id] = {});
    const ps = G.companionStats(p, id);
    const c = a.pets[id] || (a.pets[id] = { nextAttack: 0, last: 0, hurtAt: 0, skillAt: 0 });
    if (state.hp == null) { state.hp = ps.maxHp; state.mp = ps.maxMp; state.sta = ps.maxSta; }
    if (state.hp <= 0 && !state.dead) { downPet(conn, cs, p, state, def); dirty = true; }
    if (!state.dead) {
      regenPet(state, ps, Math.max(c.last, c.hurtAt || 0), now, dt, G.PET_COMBAT_REGEN);
      if (focus && now >= a.awayUntil && now >= c.nextAttack) {
        const skId = (p.mounts.skills && p.mounts.skills[id]) || p.mounts.skill || 'bite';
        const skill = G.PET_SKILLS[skId] || G.PET_SKILLS.bite;
        const speed = 1 + num(cmd && cmd.speed);
        const classMul = cs.pass.has('trieu_hoi_su') ? 1.1 : 1;
        const base = ps.atk * def.atk * classMul * (1 + num(cmd && cmd.atk));
        // Kỹ năng đã chọn khi hồi xong và đủ MP / thể lực, xen giữa là đòn thường
        if (now >= c.skillAt && state.mp >= skill.mp && state.sta >= skill.sta) {
          state.mp -= skill.mp; state.sta -= skill.sta;
          c.skillAt = now + skill.cooldown / speed; c.nextAttack = now + 700 / speed;
          hitMob(conn, world, focus, base * skill.mult, 'pet', now, { slow: skill.slow });
          if (skill.radius) {
            for (const m of world.mobs) {
              if (m === focus || !m.alive || m.def.passive) continue;
              if (Math.hypot(m.x - focus.x, m.y - focus.y) <= skill.radius) hitMob(conn, world, m, base * skill.mult * 0.8, 'pet', now);
            }
          }
          X.send(conn, { t: 'aact', k: 'pet', id, u: focus.uid, sk: skill.name });
          c.last = now; dirty = true;
        } else if (state.sta >= 4) {
          state.sta -= 4; c.nextAttack = now + 1150 / speed;
          hitMob(conn, world, focus, base * 0.82, 'pet', now);
          X.send(conn, { t: 'aact', k: 'pet', id, u: focus.uid });
          c.last = now; dirty = true;
        }
      }
      if (focus && focus.alive && now >= a.awayUntil && now >= a.petStrikeAt && !((focus.freezeUntil || 0) > now || (focus.stunUntil || 0) > now)) {
        a.petStrikeAt = now + G.SUMMON_HIT.every;
        hurtPet(conn, cs, p, state, def, c, Math.max(1, Math.round(focus.def.atk * G.SUMMON_HIT.mul * (1 - G.defReduce(ps.def, focus.def.level)))), now);
        dirty = true;
      }
    }
  }

  // --- Linh thú của Triệu Hồi Sư (mỗi lần một con). Gục thì nằm đó tới khi chủ trả MP gọi lại.
  if (p.summons && p.summons.enabled && G.summonCount(p)) {
    const id = G.summonChoice(p);
    const def = G.SUMMONS[id];
    if (def) {
      p.summons.states = p.summons.states || {};
      const state = p.summons.states[id] || (p.summons.states[id] = {});
      const ss = G.summonUnitStats(p, id);
      const c = a.summon[id] || (a.summon[id] = { nextAttack: 0, last: 0, hurtAt: 0, cd: {} });
      if (state.hp == null) { state.hp = ss.maxHp; state.mp = ss.maxMp; state.sta = ss.maxSta; }
      if (state.hp <= 0 && !state.dead) { downPet(conn, cs, p, state, def); dirty = true; }
      if (!state.dead) {
        regenPet(state, ss, Math.max(c.last, c.hurtAt || 0), now, dt, G.SUMMON_COMBAT_REGEN);
        if (focus && now >= a.awayUntil && now >= c.nextAttack) {
          const res = cstate.buffOn(cs, 'resonance', now);   // Cộng Hưởng Linh Thú: cộng thêm cùng Hiệu Lệnh
          const atkUp = 1 + num(cmd && cmd.atk) + num(res && res.atk);
          const speed = (def.aspd || 1) * (1 + num(cmd && cmd.speed) + num(res && res.speed));
          const classMul = cs.pass.has('trieu_hoi_su') ? 1.1 : 1;
          const unlocked = G.summonSkillsUnlocked(p, id);
          let cast = null;
          for (let i = unlocked.length - 1; i >= 0 && !cast; i--) {
            const sk = unlocked[i];
            if ((c.cd[sk.id] || 0) <= now && state.mp >= sk.mp && state.sta >= sk.sta) cast = sk;
          }
          if (cast) {
            state.mp -= cast.mp; state.sta -= cast.sta;
            c.cd[cast.id] = now + cast.cooldown / speed; c.nextAttack = now + 700 / speed;
            const mult = cast.mult * def.atk * classMul * atkUp;
            hitMob(conn, world, focus, ss.atk * mult, 'pet', now, { slow: cast.slow });
            if (cast.radius) {
              for (const m of world.mobs) {
                if (m === focus || !m.alive || m.def.passive) continue;
                if (Math.hypot(m.x - focus.x, m.y - focus.y) <= cast.radius) hitMob(conn, world, m, ss.atk * mult * 0.8, 'pet', now, { slow: cast.slow });
              }
            }
            if (cast.heal) pcombat.skillHeal(conn, cs, cast.heal);
            X.send(conn, { t: 'aact', k: 'summon', id, u: focus.uid, sk: cast.name });
            c.last = now; dirty = true;
          } else if (state.sta >= 4) {
            state.sta -= 4; c.nextAttack = now + 1150 / speed;
            hitMob(conn, world, focus, ss.atk * 0.82 * def.atk * classMul * atkUp, 'pet', now);
            X.send(conn, { t: 'aact', k: 'summon', id, u: focus.uid });
            c.last = now; dirty = true;
          }
        }
        // Quái đang bị linh thú đánh phản đòn (đang bị đóng băng / choáng thì không đánh được)
        if (focus && focus.alive && now >= a.awayUntil && now >= a.sumStrikeAt && !((focus.freezeUntil || 0) > now || (focus.stunUntil || 0) > now)) {
          a.sumStrikeAt = now + G.SUMMON_HIT.every;
          hurtPet(conn, cs, p, state, def, c, Math.max(1, Math.round(focus.def.atk * G.SUMMON_HIT.mul * (1 - G.defReduce(ss.def, focus.def.level)))), now);
          dirty = true;
        }
      }
    }
  }

  // --- Bóng ma của Tử Linh Thuật Sư
  if (shadowTick(conn, cs, p, a, focus, frenzy || cmd, now, world)) dirty = true;
  if (dirty) cache.markDirty(conn.userId);
  sendState(conn, cs, p, now, false);
}

// ---------------------------------------------------------------- Linh thú và thú đồng hành
function downPet(conn, cs, p, state, def) {
  state.hp = 0; state.dead = true;
  cstate.refresh(cs, p);   // thú đồng hành gục thì mất nội tại ngay
  X.send(conn, { t: 'sys', text: `${def.name} đã gục. Trả MP để gọi lại.` });
}
function hurtPet(conn, cs, p, state, def, c, dmg, now) {
  state.hp = Math.max(0, num(state.hp) - dmg);
  c.hurtAt = now;
  if (state.hp <= 0) downPet(conn, cs, p, state, def);
}
// Đang giao chiến vẫn hồi MP / thể lực theo tỉ lệ `R`; yên 3 giây thì hồi nhanh (lấy mức cao hơn), kèm máu
function regenPet(state, max, lastCombat, now, dt, R) {
  const calm = now - lastCombat >= 3000;
  if (calm) state.hp = Math.min(max.maxHp, num(state.hp) + max.maxHp * 0.018 * dt);
  state.mp = Math.min(max.maxMp, num(state.mp) + Math.max(max.maxMp * R.mp, calm ? 5 : 0) * dt);
  state.sta = Math.min(max.maxSta, num(state.sta) + Math.max(max.maxSta * R.sta, calm ? 14 : 0) * dt);
}
// Linh thú và thú đồng hành còn sống đỡ thay chủ một phần đòn quái (def.guard).
// Trả về tổng sát thương đã đỡ; chủ luôn còn chịu ít nhất 1.
function guard(conn, dmg, now) {
  const p = cache.peekPlayer(conn.userId);
  const cs = cstate.get(conn.userId);
  if (!p || !cs) return 0;
  const list = [];
  const petId = G.activeMount(p);
  if (petId && !G.mountDown(p, petId)) list.push({ id: petId, def: G.MOUNTS[petId], state: p.pets && p.pets[petId], slot: 'pets', max: () => G.companionStats(p, petId).maxHp });
  if (p.summons && p.summons.enabled && G.summonCount(p)) {
    const id = G.summonChoice(p);
    if (!G.summonDown(p, id)) list.push({ id, def: G.SUMMONS[id], state: p.summons.states && p.summons.states[id], slot: 'summon', max: () => G.summonUnitStats(p, id).maxHp });
  }
  let total = 0;
  for (const x of list) {
    if (!x.def || !x.state) continue;
    if (!Number.isFinite(x.state.hp)) x.state.hp = x.max();
    const take = Math.min(Math.round(dmg * (x.def.guard || 0)), dmg - 1 - total, Math.ceil(x.state.hp));
    if (take <= 0) continue;
    const a = rt(cs);
    hurtPet(conn, cs, p, x.state, x.def, a[x.slot][x.id] || (a[x.slot][x.id] = { nextAttack: 0, last: 0, hurtAt: 0, skillAt: 0, cd: {} }), take, now);
    total += take;
  }
  if (total) cache.markDirty(conn.userId);
  return total;
}

// ---------------------------------------------------------------- Bóng ma
// Đang gọi: mỗi giây tốn MP duy trì (cạn thì cả đội tan); mỗi bóng 1,25 giây một đòn; quái đang bị bóng đánh sẽ phản đòn,
// bóng cạn máu thì gục tới khi chủ trả MP gọi lại. Trả về true nếu có đổi cần lưu.
function shadowTick(conn, cs, p, a, focus, boost, now, world) {
  const sh = p.shadows;
  if (!sh || !sh.enabled) { a.upkeepAt = 0; return false; }
  const alive = G.shadowTeam(p).filter((s) => !s.dead);
  if (!alive.length) { a.upkeepAt = 0; return false; }

  // Duy trì
  if (!a.upkeepAt) a.upkeepAt = now + 1000;
  else if (now >= a.upkeepAt) {
    a.upkeepAt = Math.max(a.upkeepAt + 1000, now);
    const costMul = (cs.st && cs.st.costMul) || 1;
    const need = alive.reduce((n, s) => n + G.shadowUpkeep(s, costMul), 0);
    if (cs.mp < need) {
      G.shadowDismiss(p);
      cache.markDirty(conn.userId);
      X.send(conn, { t: 'shoff' });
      X.send(conn, { t: 'sys', text: 'Cạn năng lượng, bóng ma tan biến. Cần trả MP để gọi lại.' });
      return false;
    }
    cs.mp -= need;
  }

  const rtOf = (uid) => a.shadows[uid] || (a.shadows[uid] = { nextAttack: 0, hurtAt: 0 });
  let dirty = false;

  // Hồi máu khi không bị đánh
  for (const soul of alive) {
    if (!Number.isFinite(soul.hp) || now - (rtOf(soul.uid).hurtAt || 0) < G.SHADOW_HIT.calm) continue;
    const st = G.shadowStats(soul, p);
    if (!st) continue;
    soul.hp += st.hp * G.SHADOW_HIT.regen * 0.1;
    if (soul.hp >= st.hp) delete soul.hp;
    dirty = true;
  }

  if (!focus || now < a.awayUntil) return dirty;

  const ultBoost = now < cs.shadowPowerUntil ? 0.5 : 0;
  for (const soul of alive) {
    const c = rtOf(soul.uid);
    if (now < c.nextAttack) continue;
    const st = G.shadowStats(soul, p);
    if (!st) continue;
    c.nextAttack = now + 1250 / (1 + num(boost && boost.speed));
    hitMob(conn, world, focus, st.atk * 0.82 * (1 + num(boost && boost.atk) + ultBoost), 'shadow', now);
    X.send(conn, { t: 'aact', k: 'shadow', id: soul.uid, u: focus.uid });
    dirty = true;
  }

  // Quái phản đòn (đang bị đóng băng / choáng thì không đánh được)
  if (now >= a.strikeAt && focus.alive && !((focus.freezeUntil || 0) > now || (focus.stunUntil || 0) > now)) {
    const H = G.SHADOW_HIT;
    a.strikeAt = now + H.every;
    const pool = alive.slice();
    const n = (focus.def.boss || focus.def.leader) ? H.bossTargets : H.targets;
    for (let i = 0; i < n && pool.length; i++) {
      const soul = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      const st = G.shadowStats(soul, p);
      if (!st) continue;
      const dmg = Math.max(1, Math.round(focus.def.atk * H.mul * (1 - G.defReduce(st.def, focus.def.level))));
      const hp = (Number.isFinite(soul.hp) ? Math.min(soul.hp, st.hp) : st.hp) - dmg;
      rtOf(soul.uid).hurtAt = now;
      if (hp <= 0) { soul.hp = 0; soul.dead = true; X.send(conn, { t: 'sys', text: `Bóng ${st.name} đã gục. Trả MP để gọi lại.` }); }
      else soul.hp = hp;
      dirty = true;
    }
  }
  return dirty;
}

// Trạng thái của thú / linh thú / bóng ma cho client hiện thanh (máu / MP / thể lực)
function sendState(conn, cs, p, now, force) {
  const a = rt(cs);
  if (!force && now - a.sentAt < AST_GAP_MS) return;
  const o = { t: 'ast', pets: {}, sum: {} };
  let sig = '';
  for (const id of (p.mounts && p.mounts.summoned) || []) {
    const s = p.pets && p.pets[id];
    if (s) { o.pets[id] = { hp: Math.round(num(s.hp)), mp: Math.round(num(s.mp)), sta: Math.round(num(s.sta)), dead: s.dead ? 1 : 0 }; sig += id + o.pets[id].hp + '.' + o.pets[id].mp + '.' + o.pets[id].sta + '.' + o.pets[id].dead + ';'; }
  }
  if (p.summons && p.summons.enabled) {
    const id = G.summonChoice(p), s = p.summons.states && p.summons.states[id];
    if (s) { o.sum[id] = { hp: Math.round(num(s.hp)), mp: Math.round(num(s.mp)), sta: Math.round(num(s.sta)), dead: s.dead ? 1 : 0 }; sig += id + o.sum[id].hp + '.' + o.sum[id].mp + '.' + o.sum[id].sta + '.' + o.sum[id].dead + ';'; }
  }
  if (p.shadows && p.shadows.enabled) {
    o.sh = {};
    for (const soul of G.shadowTeam(p)) {
      const hp = Number.isFinite(soul.hp) ? Math.round(soul.hp) : -1;   // -1 = đầy máu
      o.sh[soul.uid] = [hp, soul.dead ? 1 : 0];
      sig += 's' + soul.uid + ':' + hp + (soul.dead ? 'x' : '') + ';';
    }
  }
  if (!force && sig === a.sig) return;
  a.sig = sig; a.sentAt = now;
  if (sig) X.send(conn, o);
}

module.exports = { bind, tick, guard, sendState };
