'use strict';
/*
 * LUẬT CHIẾN ĐẤU CỦA NGƯỜI CHƠI (server): dùng chiêu, vung vũ khí, tính sát thương gây ra và nhận vào.
 *
 * Client chỉ gửi Ý ĐỊNH:
 *   cast  {id}            "tôi dùng kỹ năng id"           → server trừ MP / thể lực, giữ hồi chiêu, bật buff / khiên / hồi máu
 *   swing {}              "tôi vung vũ khí"               → server trừ thể lực, giữ nhịp đánh
 *   hit   {u, id?, w?}    "đòn này trúng quái u"          → server TỰ TÍNH sát thương (không còn nhận con số từ client)
 * Client không gửi sát thương, máu, MP, thể lực, buff. Hình học (đòn trúng quái nào) vẫn do client báo, server kiểm
 * tầm xa, nhịp đánh và số đòn mỗi giây.
 *
 * Công thức bê nguyên từ client cũ (public/js/scene/combat.js calcDamage / hurtPlayer, skills.js useSkill) để không đổi cân bằng.
 */
const G = require('../../shared');
const combatGuard = require('../game/core/combat-guard');
const durability = require('../game/core/durability');
const cache = require('../storage/cache');
const cstate = require('./cstate');

const S = G.STAMINA;
const CAST_RATE = {
  skill:    { max: 4, windowMs: 1000 },
  ult:      { max: 1, windowMs: 2000 },
  superUlt: { max: 2, windowMs: 60000 },
};
const CAST_HIT_WINDOW_MS = 2000;   // một đòn kỹ năng phải có lần dùng hợp lệ trong 2 giây qua
const CAST_DENY_MS = 1000;
const SWING_SLACK_MS = 140;        // chừa dư cho lag mạng khi kiểm nhịp đánh thường
const SWING_HIT_WINDOW_MS = 1800;  // đạn / sóng của vũ khí tầm xa còn bay sau khi vung
const SWING_MAX_HITS = 14;         // một lần vung trúng tối đa ngần này quái (đánh lan)
const MAX_HITS_PER_SEC = 16;
const MAX_SKILL_HITS_PER_SEC = 20;
const SUPERULT_USES_MAX = 2;
const SUPERULT_WINDOW_MS = 60000;
const NO_COST = new Set(['execute', 'fusion', 'manaburst']);   // có đường riêng (onExec, onFusion, đốt MP trong cast)

let X = null;   // { send(conn,obj), worldOf(conn), assist }
function bind(ctx) { X = ctx; }

const rnd = (a, b) => a + Math.random() * (b - a);
const send = (conn, o) => { if (X && conn) X.send(conn, o); };

// ---------------------------------------------------------------- Thể lực
function spendSta(cs, cost, now) {
  if (cs.staLocked || cs.sta < cost) { cs.staLocked = true; return false; }
  cs.sta = Math.max(0, cs.sta - cost);
  cs.staUsedAt = now;
  return true;
}

function heal(conn, cs, hpAmount, mpAmount) {
  if (hpAmount) cs.hp = Math.min(cs.maxHp, cs.hp + hpAmount);
  if (mpAmount) cs.mp = Math.min(cs.maxMp, cs.mp + mpAmount);
  send(conn, { t: 'pheal', hp: Math.round(hpAmount || 0), mp: Math.round(mpAmount || 0) });
}
// Hồi máu từ kỹ năng: % máu tối đa; nội tại "Sinh Lực" của Trị Liệu Sư +20%
function skillHeal(conn, cs, ratio) {
  const boost = cs.pass.has('tri_lieu_su') ? 1.2 : 1;
  heal(conn, cs, Math.round(cs.maxHp * ratio * boost), 0);
}

// ---------------------------------------------------------------- Dùng chiêu
function deny(conn, id, why) { send(conn, { t: 'cast_no', id, why }); return false; }

function cast(conn, cs, m, now) {
  const id = String(m.id || '').slice(0, 40);
  const sk = G.SKILLS[id];
  if (!sk || cs.dead) return false;
  const g = combatGuard.state(conn.userId);
  const lv = (conn.skillLevels || {})[id] || 0;
  if (!lv) return deny(conn, id, 'unknown');
  const isGear = id === conn.gearSkillId;
  if (!isGear && !(conn.skillEquipped || []).includes(id)) return deny(conn, id, 'unequipped');
  if (now < cs.skillLockUntil) return deny(conn, id, 'lock');
  const kind = sk.superUlt ? 'superUlt' : sk.ult ? 'ult' : 'skill';
  const k = G.skillAt(id, lv) || sk;   // dữ liệu THEO CẤP (mp, hồi chiêu, thời lượng...) như client cũ
  const cdMs = (k.cd || 0) * 1000 * (1 - (cs.st.cdr || 0) / 100);
  if (now < (g.skillCds[id] || 0)) { g.castDenyUntil = now + CAST_DENY_MS; return deny(conn, id, 'cd'); }
  const rate = CAST_RATE[kind];
  if (!g.castWinAt[kind]) { g.castN[kind] = 0; g.castWinAt[kind] = now; }
  else {
    const add = ((now - g.castWinAt[kind]) / rate.windowMs) * rate.max;
    g.castN[kind] = Math.max(0, (g.castN[kind] || 0) - add);
    g.castWinAt[kind] = now;
  }
  if (g.castN[kind] >= rate.max) { g.castDenyUntil = now + CAST_DENY_MS; return deny(conn, id, 'rate'); }
  // Chi phí năng lượng / thể lực: do SERVER trừ (client chỉ trừ tạm cho mượt rồi lấy lại số thật ở gói `ps`)
  if (!NO_COST.has(sk.type)) {
    const costMul = cs.st.costMul || 1;
    const free = !!cs.fx.setFreeCast && !cs.freeCastUsed;   // Bộ Lưu Trữ 10 món: kỹ năng đầu tiên mỗi trận miễn phí
    const mpCost = Math.round((k.mp || 0) * costMul);
    const staCost = sk.ult ? S.ult : S.skill;
    if (!free && cs.mp < mpCost) return deny(conn, id, 'mp');
    if (!spendSta(cs, staCost, now)) return deny(conn, id, 'sta');
    if (free) cs.freeCastUsed = true; else cs.mp -= mpCost;
  }
  // Cấm Chú Giải Phóng: đốt TOÀN BỘ năng lượng thành một vụ nổ (sát thương = MP đã đốt × mpPower), phong ấn hồi MP lockSec giây.
  // Làm ĐỒNG BỘ ở đây để các đòn tới ngay sau gói cast này tính được sát thương theo đúng lượng MP server đã đốt.
  if (sk.type === 'manaburst') {
    const p = cache.peekPlayer(conn.userId);
    if (p && !G.ownsSuperUlt(p, 'ulPhapSuper')) return deny(conn, id, 'own');   // phải SỞ HỮU thật (trụ riêng p.superUlts)
    const spend = Math.floor(cs.mp);
    if (now < cs.mpLockUntil) return deny(conn, id, 'mplock');
    if (spend < 50) return deny(conn, id, 'mp');
    if (!spendSta(cs, sk.ult ? S.ult : S.skill, now)) return deny(conn, id, 'sta');
    cs.manaBurst = { spend, until: now + 2500 };
    cs.mp = 0;
    cs.mpLockUntil = now + (k.lockSec || 10) * 1000;
    send(conn, { t: 'sys', text: `📕 Cấm Chú Giải Phóng: năng lượng phong ấn ${k.lockSec || 10} giây.` });
  }
  g.castN[kind] = (g.castN[kind] || 0) + 1;
  g.skillCds[id] = now + cdMs;
  conn.lastCastAt = now; conn.lastCastId = id;
  g.recentCasts.push({ id, at: now });
  if (g.recentCasts.length > 32) g.recentCasts.splice(0, g.recentCasts.length - 32);
  g.castDenyUntil = 0;
  cs.staUsedAt = now;   // dùng chiêu cũng là giao chiến: tạm ngừng hồi máu / năng lượng ngoài chiến
  if (sk.ult && cs.shadowMaster) cs.shadowPowerUntil = now + 8000;

  // Hiệu ứng lên chính mình (khớp useSkill của client cũ)
  const dur = (k.duration || 0) * 1000;
  switch (k.type) {
    case 'dash': cs.invulnUntil = Math.max(cs.invulnUntil, now + 400); cs.shadowCrit = true; break;
    case 'backstep': cs.invulnUntil = Math.max(cs.invulnUntil, now + 450); break;
    case 'guard':
      cs.buffs[id] = { name: 'guard', until: now + dur, dur, skill: id, reduce: k.reduce, reflect: k.reflect || 0,
        atk: k.atkBuff || 0, crit: k.critBuff || 0, speed: k.speedBuff || 0 };
      break;
    case 'manashield': cs.buffs[id] = { name: 'manashield', until: now + dur, dur, skill: id, absorb: k.absorb }; break;
    case 'buff':
      cs.buffs[id] = { name: k.buff || id, until: now + dur, dur, skill: id, atk: k.atkBuff || 0, crit: k.critBuff || 0,
        speed: k.speedBuff || 0, regen: k.regen || 0, exec: k.exec || null };
      break;
    case 'aoe': case 'meteor': if (k.heal) skillHeal(conn, cs, k.heal); break;
    case 'heal':
      skillHeal(conn, cs, k.heal || 0);
      if (k.mpHeal) heal(conn, cs, 0, Math.round(cs.maxMp * k.mpHeal));
      break;
    case 'shadow_command': {
      const w = X.worldOf(conn);
      let best = null;
      if (w) for (const mob of w.mobs) {
        if (!mob.alive || mob.def.passive) continue;
        const dx = Math.abs(mob.x - conn.x);
        if (dx < 500 && Math.abs(mob.y - conn.y) < 200 && (!best || dx < best.dx)) best = { mob, dx };
      }
      if (best) { cs.shadowFocusUid = best.mob.uid; cs.shadowFocusUntil = now + 6000; }
      break;
    }
    case 'allin': {
      // Ý Chí Bất Diệt (tuyệt kỹ chung thứ hai) + phong ấn toàn bộ kỹ năng
      const c2 = G.skillAt('ulChung2', 10);
      if (c2) cs.buffs.ulChung2 = { name: 'awaken', until: now + (c2.duration || 0) * 1000, dur: (c2.duration || 0) * 1000, skill: 'ulChung2',
        atk: c2.atkBuff || 0, crit: c2.critBuff || 0, speed: c2.speedBuff || 0, regen: c2.regen || 0, exec: c2.exec || null };
      cs.skillLockUntil = now + (k.lockSec || 60) * 1000;
      break;
    }
    default: break;
  }
  send(conn, { t: 'cast_ok', id, cd: Math.round(cdMs) });
  cstate.emit(cs, conn, now, true);
  return true;
}

// ---------------------------------------------------------------- Vung vũ khí (đánh thường)
function swing(conn, cs, now) {
  if (cs.dead) return false;
  const wt = G.WEAPON_TYPES[cs.st.wtype] || G.WEAPON_TYPES.tay;
  if (now < cs.swingReadyAt - SWING_SLACK_MS) return deny(conn, '', 'swing');
  const cost = Math.max(1, Math.round(S.attack * wt.cooldown / 400));
  if (!spendSta(cs, cost, now)) return deny(conn, '', 'sta');
  const bt = cstate.buffTotals(cs, now);
  cs.swingAt = now; cs.swingHits = 0;
  cs.swingReadyAt = now + wt.cooldown / (1 + bt.speed);
  return true;
}

// ---------------------------------------------------------------- Đòn trúng quái: SERVER tính sát thương
function hitMult(cs, sk, lv, w) {
  const skillMul = cs.st.skillMul || 1;
  if (!sk) { const wt = G.WEAPON_TYPES[cs.st.wtype] || G.WEAPON_TYPES.tay; return wt.mult; }
  const k = G.skillAt(sk.id || '', lv) || sk;
  if (sk.type === 'allin') {
    if (w === 'c1') { const c = G.skillAt('ulChung1', 10); return c ? (c.power || 0) * skillMul : 0; }
    if (w === 'c3') { const c = G.skillAt('ulChung3', 10); return c ? (c.power || 0) * skillMul : 0; }
    return (k.power || 0) * skillMul;
  }
  if (sk.type === 'manaburst') { const mb = cs.manaBurst; return mb && Date.now() < mb.until ? (mb.spend * (k.mpPower || 5.5)) / Math.max(1, cs.st.atk) : 0; }
  if (w === 'f' && k.finisher) return k.finisher * skillMul;
  if (w === 'a' && k.after) return k.after * skillMul;
  if (w === 'ch' && k.chain) return (k.power || 0) * skillMul * k.chain;
  return (k.power || 0) * skillMul;
}

function hit(conn, cs, m, now, world) {
  if (!world || !cs.st) return false;
  if (cs.dead && now - cs.deadAt > 1500) return false;
  const g = combatGuard.state(conn.userId);
  const id = m.id ? String(m.id).slice(0, 40) : '';
  const sk = id ? G.SKILLS[id] : null;
  const lv = id ? ((conn.skillLevels || {})[id] || 0) : 0;
  const isSkill = !!sk;
  if (id && (!sk || !lv)) return false;
  let sKind = 0;
  if (isSkill) {
    // Đòn kỹ năng phải thuộc một lần `cast` hợp lệ trong cửa sổ 2 giây
    if (now < (g.castDenyUntil || 0)) return false;
    const casts = g.recentCasts;
    if (!casts.length || !casts.some((c) => c.id === id && now - c.at <= CAST_HIT_WINDOW_MS)) return false;
    sKind = sk.superUlt ? 3 : sk.ult ? 2 : 1;
  } else {
    // Đánh thường phải có một lần `swing` hợp lệ gần đây, và mỗi lần vung chỉ trúng tối đa SWING_MAX_HITS quái
    if (now - cs.swingAt > SWING_HIT_WINDOW_MS) return false;
    if (++cs.swingHits > SWING_MAX_HITS) return false;
  }
  if (now - g.hitAt >= 1000) { g.hitAt = now; g.hitN = 0; g.skillHitN = 0; g.superHitN = 0; }
  if (isSkill) {
    if (sKind === 3) { g.superHitN = (g.superHitN || 0) + 1; if (g.superHitN > MAX_SKILL_HITS_PER_SEC) return false; }
    else if (++g.skillHitN > MAX_SKILL_HITS_PER_SEC) return false;
  } else if (++g.hitN > MAX_HITS_PER_SEC) return false;
  const mob = world.byUid.get(m.u | 0);
  if (!mob || !mob.alive) return false;
  if (Math.abs(conn.x - mob.x) > 1100 || Math.abs(conn.y - mob.y) > 700) return false;
  // Siêu tuyệt kỹ: tối đa SUPERULT_USES_MAX lần / 60 giây (đếm số lần dùng; các đòn trong cùng một đợt tính một lần)
  if (sKind === 3) {
    const newCast = !g.superCastAt || now - g.superCastAt >= 1500;
    if (newCast) {
      if (!g.superWinAt) { g.superUses = 0; g.superWinAt = now; }
      else { g.superUses = Math.max(0, (g.superUses || 0) - ((now - g.superWinAt) / SUPERULT_WINDOW_MS) * SUPERULT_USES_MAX); g.superWinAt = now; }
      if (g.superUses >= SUPERULT_USES_MAX) return false;
      g.superUses = (g.superUses || 0) + 1;
    }
    g.superCastAt = now;
  }
  const def = mob.def;
  const st = cs.st;
  const bt = cstate.buffTotals(cs, now);
  let mult = hitMult(cs, sk ? { ...sk, id } : null, lv, m.w);
  if (!(mult > 0)) return false;
  const kd = sk ? (G.skillAt(id, lv) || sk) : null;
  // vsSlowed: nhân sức mạnh lên quái đang chậm / đóng băng; exec: lên quái dưới ngưỡng máu
  if (kd && kd.vsSlowed > 1 && (mob.slowUntil > now || mob.freezeUntil > now)) mult *= kd.vsSlowed;
  for (const b of cstate.buffList(cs, now)) if (b.exec && mob.hp <= mob.maxHp * b.exec.below) mult *= b.exec.mult;
  const bossMul = (def.boss || def.leader) ? 1 + (st.boss || 0) / 100 : 1;
  const px = cs.fx.pierce;
  const pierce = !!px && def.level >= (px.minLevel || 1) && def.level <= (px.maxLevel || 999);
  let dmg = st.atk * mult * (1 + bt.atk) * bossMul * (pierce ? 1 : 1 - G.defReduce(def.def, def.level));
  dmg = Math.max(1, dmg) * rnd(0.9, 1.1);
  const crit = Math.random() * 100 < Math.min(90, (st.crit || 0) + bt.crit);
  if (crit) {
    const cd = (st.critDmg || 0) / 100;
    if (cs.shadowCrit && cs.pass.has('sat_thu')) { dmg *= 2.5 + cd; cs.shadowCrit = false; }
    else dmg *= (cs.pass.has('cung_thu') ? 1.8 : 1.6) + cd;
  }
  let out = Math.round(dmg);
  if (!isSkill && def.resist) out = Math.max(1, Math.round(out * (1 - def.resist)));
  // Ấn Sát: cứ n đòn trúng một quái thì đòn thứ n nặng hơn
  const nth = cs.fx.everyNth;
  if (nth) {
    const c = (cs.nth.get(mob.uid) || 0) + 1;
    if (c >= (nth.n || 5)) { cs.nth.set(mob.uid, 0); out = Math.max(1, Math.round(out * (nth.mult || 1))); } else cs.nth.set(mob.uid, c);
    if (cs.nth.size > 64) cs.nth.delete(cs.nth.keys().next().value);
  }
  const sh = cs.shred.get(mob.uid);
  if (sh && sh.until > now) out = Math.max(1, Math.round(out * (1 + sh.val)));
  if (kd && kd.shred > 0) { cs.shred.set(mob.uid, { until: now + 6000, val: kd.shred }); if (cs.shred.size > 64) cs.shred.delete(cs.shred.keys().next().value); }
  // Hiệu ứng khống chế: lấy từ DỮ LIỆU kỹ năng (client không quyết). Hất / choáng dồn vào nhát cuối của chiêu nhiều nhát.
  const multi = kd && kd.type === 'melee' && (kd.hits || 1) > 1;
  const last = !multi || m.w === 'f' || (!kd.finisher && m.w === 'l');
  let slow = kd ? (kd.slow || 0) : 0, freeze = kd ? (kd.freeze || 0) : 0, stun = kd && last ? (kd.stun || 0) : 0;
  let knock = !kd ? 90 : multi && !last ? 0 : (kd.knock || (kd.type === 'projectile' || kd.type === 'spread' ? (kd.school === 'phap_su' ? 140 : 60) : 90));
  const frz = cs.fx.setFreeze;
  if (frz && !freeze && !def.passive && Math.random() < (frz.chance || 0)) freeze = frz.dur || 2;
  // Hút máu và nội tại Kiếm Tâm
  if (st.lifesteal) cs.hp = Math.min(cs.maxHp, cs.hp + out * st.lifesteal / 100);
  if (!isSkill && cs.pass.has('kiem_si') && now > cs.healTick) { cs.healTick = now + 120; cs.hp = Math.min(cs.maxHp, cs.hp + cs.maxHp * 0.005); }
  cs.lastHitUid = mob.uid; cs.lastHitAt = now; cs.staUsedAt = now;
  durability.addWeaponWear(conn, sKind, def, now);
  world.applyHit(mob, conn.id, { dmg: out, crit, src: 'player', dir: m.dir === -1 ? -1 : 1, slow, freeze, stun, knock }, now);
  return true;
}

// ---------------------------------------------------------------- Bị quái đánh
// atk: sát thương gốc của đòn (đã gồm hệ số đòn / nổi giận). mob: quái gây ra (để phản đòn, độ bền, hướng).
// opts: { dir, push, k (nguồn: 'lunge'|'slam'|'proj'|...), slowMs }
function hurt(conn, cs, mob, atk, opts, now, world) {
  if (!cs || cs.dead || !cs.st) return false;
  if (now < cs.invulnUntil) return false;
  const o = opts || {};
  const dir = o.dir === -1 ? -1 : 1, push = o.push || 260;
  const fx = cs.fx, st = cs.st;
  const notify = (k, extra) => send(conn, { t: 'php', k, u: mob ? mob.uid : 0, dir, push, hp: Math.round(cs.hp), ...(extra || {}) });
  // Né hoàn toàn một đòn (Phiêu Diêu); Xuyên Không / Khiên Đá (bộ 10 món) mỗi cd giây
  if (fx.dodge && Math.random() < fx.dodge.chance) { cs.invulnUntil = now + 300; notify('dodge'); return true; }
  if (fx.setPhase && now >= cs.phaseCd) { cs.phaseCd = now + (fx.setPhase.cd || 8) * 1000; cs.invulnUntil = now + 300; notify('phase'); return true; }
  if (fx.setStone && now >= cs.stoneCd) { cs.stoneCd = now + (fx.setStone.cd || 12) * 1000; cs.invulnUntil = now + 400; notify('stone'); return true; }
  let dmg = Math.max(1, Math.round(atk * rnd(0.9, 1.1) * (1 - G.defReduce(st.def, cs.level))));
  if (cs.hp < cs.maxHp * 0.5 && cs.pass.has('tanker')) dmg = Math.max(1, Math.round(dmg * 0.9));
  const bt = cstate.buffTotals(cs, now);
  if (bt.reduce > 0) {
    dmg = Math.max(1, Math.round(dmg * (1 - bt.reduce)));
    if (bt.reflect && mob && mob.alive && world) world.applyHit(mob, conn.id, { dmg: Math.max(1, Math.round(atk * bt.reflect)), crit: false, src: 'player', dir: -dir }, now);
  }
  if (bt.absorb > 0 && cs.mp > 0) {
    const take = Math.min(cs.mp, Math.round(dmg * bt.absorb));
    cs.mp -= take; dmg -= take;
    if (dmg <= 0) { cs.invulnUntil = now + 500; notify('absorb', { ab: take }); return true; }
  }
  // Bùa Hộ Mệnh đang hiệu lực: mọi đòn không trừ máu
  if (now < cs.lastStandUntil) { cs.invulnUntil = now + 400; notify('laststand'); return true; }
  if (X && X.assist) dmg -= X.assist.guard(conn, dmg, now);   // linh thú / thú đồng hành đỡ thay một phần
  cs.hp -= dmg;
  cs.lastHurt = now;
  cs.invulnUntil = now + 700;
  if (mob) durability.addArmorWear(conn, mob.def, now);
  if (o.slowMs) { cs.slowUntil = Math.max(cs.slowUntil, now + o.slowMs); send(conn, { t: 'pslow', ms: o.slowMs }); }
  // Bùa Hộ Mệnh: máu cạn thì giữ 1 máu `dur` giây, hồi sau `cd` giây
  const us = fx.undying;
  let saved = false;
  if (cs.hp <= 0 && us && now >= cs.lastStandCd) {
    cs.lastStandCd = now + (us.cd || 60) * 1000; cs.lastStandUntil = now + (us.dur || 5) * 1000; cs.hp = 1; saved = true;
  }
  notify(saved ? 'laststand_on' : 'hit', { d: dmg });
  if (cs.hp <= 0) die(conn, cs, now);
  else cstate.emit(cs, conn, now, true);
  return true;
}

function die(conn, cs, now) {
  if (cs.dead) return;
  cs.dead = true; cs.deadAt = now; cs.hp = 0;
  cs.buffs = {}; cs.manaBurst = null;
  conn.dead = true; conn.deadAt = now;
  send(conn, { t: 'pdie' });
  cstate.emit(cs, conn, now, true);
}

module.exports = { bind, cast, swing, hit, hurt, die, heal, skillHeal, spendSta };
