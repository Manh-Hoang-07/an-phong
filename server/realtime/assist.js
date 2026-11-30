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
const SHARE = 0.18;               // thú đồng hành gánh 18% sát thương chủ nhận vào

let X = null;
function bind(ctx) { X = ctx; }
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

function rt(cs) { return cs.as || (cs.as = { pets: {}, summon: {}, shadows: {}, focusUid: -1, sentAt: 0, sig: '', lastCombat: 0, awayUntil: 0 }); }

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

// Thú / linh thú tự hồi khi 3 giây không giao chiến
function regen(state, max, lastCombat, now, dt) {
  if (now - lastCombat >= 3000) {
    state.hp = Math.min(max.maxHp, num(state.hp) + max.maxHp * 0.018 * dt);
    state.mp = Math.min(max.maxMp, num(state.mp) + 5 * dt);
    state.sta = Math.min(max.maxSta, num(state.sta) + 14 * dt);
  }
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
  if (focus && a.focusUid !== focus.uid) { a.focusUid = focus.uid; a.awayUntil = now + ASSIST_TRAVEL_MS; }
  if (!focus) a.focusUid = -1;
  let dirty = false;

  // --- Thú đồng hành (mount): kỹ năng đã chọn, mỗi lần đánh tốn MP / thể lực của thú
  const summoned = (p.mounts && Array.isArray(p.mounts.summoned)) ? p.mounts.summoned : [];
  for (const id of summoned) {
    const def = G.MOUNTS[id];
    if (!def) continue;
    if (!p.pets) p.pets = {};
    const state = p.pets[id] || (p.pets[id] = {});
    const ps = G.companionStats(p, id);
    const c = a.pets[id] || (a.pets[id] = { nextAttack: 0, last: 0, deadAt: 0 });
    if (num(state.hp, ps.maxHp) <= 0) {
      if (!c.deadAt) { c.deadAt = now; X.send(conn, { t: 'sys', text: `${def.name} đã gục, sẽ hồi sinh sau 15 giây.` }); }
      if (now - c.deadAt >= 15000) { c.deadAt = 0; state.hp = Math.max(1, Math.round(ps.maxHp * 0.5)); state.mp = ps.maxMp; state.sta = ps.maxSta; dirty = true; } else continue;
    }
    if (state.hp == null) { state.hp = ps.maxHp; state.mp = ps.maxMp; state.sta = ps.maxSta; }
    regen(state, ps, c.last, now, dt);
    if (!focus || now < a.awayUntil || now < c.nextAttack) continue;
    const skId = (p.mounts.skills && p.mounts.skills[id]) || p.mounts.skill || 'bite';
    const skill = G.PET_SKILLS[skId] || G.PET_SKILLS.bite;
    const speed = 1 + num(cmd && cmd.speed);
    const classMul = cs.pass.has('trieu_hoi_su') ? 1.1 : 1;
    const atkMul = def.atk * classMul * (1 + num(cmd && cmd.atk));
    if (state.mp >= skill.mp && state.sta >= skill.sta) {
      state.mp -= skill.mp; state.sta -= skill.sta; c.nextAttack = now + skill.cooldown / speed;
      hitMob(conn, world, focus, ps.atk * skill.mult * atkMul, 'pet', now);
      X.send(conn, { t: 'aact', k: 'pet', id, u: focus.uid, sk: skill.name });
    } else if (state.sta >= 4) {
      state.sta -= 4; c.nextAttack = now + 1150 / speed;
      hitMob(conn, world, focus, ps.atk * 0.82 * atkMul, 'pet', now);
      X.send(conn, { t: 'aact', k: 'pet', id, u: focus.uid });
    } else continue;
    c.last = now; dirty = true;
  }

  // --- Linh thú của Triệu Hồi Sư (mỗi lần một con)
  if (p.summons && p.summons.enabled && G.summonCount(p)) {
    const id = G.summonChoice(p);
    const def = G.SUMMONS[id];
    if (def) {
      p.summons.states = p.summons.states || {};
      const state = p.summons.states[id] || (p.summons.states[id] = {});
      const ss = G.summonUnitStats(p, id);
      const c = a.summon[id] || (a.summon[id] = { nextAttack: 0, last: 0, deadAt: 0, cd: {} });
      if (state.hp == null) { state.hp = ss.maxHp; state.mp = ss.maxMp; state.sta = ss.maxSta; }
      if (state.hp <= 0) {
        if (!c.deadAt) { c.deadAt = now; X.send(conn, { t: 'sys', text: `${def.name} đã gục, sẽ hồi sinh sau 15 giây.` }); }
        if (now - c.deadAt >= 15000) { c.deadAt = 0; state.hp = Math.max(1, Math.round(ss.maxHp * 0.5)); state.mp = ss.maxMp; state.sta = ss.maxSta; dirty = true; }
      } else {
        regen(state, ss, c.last, now, dt);
        if (focus && now >= a.awayUntil && now >= c.nextAttack) {
          const speed = (def.aspd || 1) * (1 + num(cmd && cmd.speed));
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
            const mult = cast.mult * def.atk * classMul * (1 + num(cmd && cmd.atk));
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
            hitMob(conn, world, focus, ss.atk * 0.82 * def.atk * classMul * (1 + num(cmd && cmd.atk)), 'pet', now);
            X.send(conn, { t: 'aact', k: 'summon', id, u: focus.uid });
            c.last = now; dirty = true;
          }
        }
      }
    }
  }

  // --- Bóng ma của Tử Linh Thuật Sư (tối đa SHADOW_PARTY, mỗi bóng 1,25 giây một đòn)
  const sh = p.shadows;
  if (sh && sh.enabled && Array.isArray(sh.active) && sh.active.length && focus && now >= a.awayUntil) {
    const boost = frenzy || cmd;
    const ultBoost = now < cs.shadowPowerUntil ? 0.5 : 0;
    const act = sh.active.slice(0, G.SHADOW_PARTY);
    for (const uid of act) {
      const c = a.shadows[uid] || (a.shadows[uid] = { nextAttack: 0 });
      if (now < c.nextAttack) continue;
      const soul = (sh.roster || []).find((x) => x.uid === uid);
      const sst = soul && G.shadowStats(soul, p);
      if (!sst) continue;
      c.nextAttack = now + 1250 / (1 + num(boost && boost.speed));
      hitMob(conn, world, focus, sst.atk * 0.82 * (1 + num(boost && boost.atk) + ultBoost), 'shadow', now);
      X.send(conn, { t: 'aact', k: 'shadow', id: uid, u: focus.uid });
    }
  }
  if (dirty) cache.markDirty(conn.userId);
  sendState(conn, cs, p, now, false);
}

// Trạng thái của thú / linh thú cho client hiện thanh (máu / MP / thể lực)
function sendState(conn, cs, p, now, force) {
  const a = rt(cs);
  if (!force && now - a.sentAt < AST_GAP_MS) return;
  const o = { t: 'ast', pets: {}, sum: {} };
  let sig = '';
  for (const id of (p.mounts && p.mounts.summoned) || []) {
    const s = p.pets && p.pets[id];
    if (s) { o.pets[id] = { hp: Math.round(num(s.hp)), mp: Math.round(num(s.mp)), sta: Math.round(num(s.sta)) }; sig += id + o.pets[id].hp + '.' + o.pets[id].mp + '.' + o.pets[id].sta + ';'; }
  }
  if (p.summons && p.summons.enabled) {
    const id = G.summonChoice(p), s = p.summons.states && p.summons.states[id];
    if (s) { o.sum[id] = { hp: Math.round(num(s.hp)), mp: Math.round(num(s.mp)), sta: Math.round(num(s.sta)) }; sig += id + o.sum[id].hp + '.' + o.sum[id].mp + '.' + o.sum[id].sta; }
  }
  if (!force && sig === a.sig) return;
  a.sig = sig; a.sentAt = now;
  if (sig) X.send(conn, o);
}

// Thú đồng hành gánh SHARE sát thương chủ nhận vào (chia đều), giảm theo giáp thú
function shareDamage(conn, dmg, now) {
  const p = cache.peekPlayer(conn.userId);
  const cs = cstate.get(conn.userId);
  if (!p || !cs) return;
  const ids = (p.mounts && Array.isArray(p.mounts.summoned)) ? p.mounts.summoned.filter((id) => G.MOUNTS[id]) : [];
  if (!ids.length) return;
  const share = dmg * SHARE / ids.length;
  for (const id of ids) {
    const state = p.pets && p.pets[id];
    if (!state || num(state.hp, 1) <= 0) continue;
    const ps = G.companionStats(p, id);
    const d = Math.max(1, Math.round(share * (1 - G.defReduce(ps.def, p.level))));
    state.hp = Math.max(0, num(state.hp, ps.maxHp) - d);
    rt(cs).pets[id] = rt(cs).pets[id] || { nextAttack: 0, last: 0, deadAt: 0 };
    rt(cs).pets[id].last = now;
  }
  cache.markDirty(conn.userId);
}

module.exports = { bind, tick, shareDamage, sendState };
