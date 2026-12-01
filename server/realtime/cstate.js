'use strict';
/*
 * TRẠNG THÁI CHIẾN ĐẤU CỦA NGƯỜI CHƠI — do SERVER giữ (nguồn sự thật duy nhất).
 *
 * Trước đây máu / năng lượng / thể lực / buff / hồi chiêu nằm ở client, server chỉ duyệt đòn bằng trần sát thương.
 * Nay mọi thứ nằm ở đây, theo userId (reconnect không reset được). Client chỉ gửi ý định (cast / swing / hit) và nhận
 * kết quả: `ps` (máu, năng lượng, thể lực), `pb` (buff), `php` (bị đánh), `pdie`...
 *
 *  - Cầu nối với p (nhân vật trong cache): mọi hành động HTTP / xplayer.mutate đi qua cache.begin / cache.commit,
 *    nên bridge.pull ghi cs → p.hp / p.mp TRƯỚC hành động và bridge.push đọc thay đổi (delta) SAU hành động.
 *    Nhờ vậy thuốc, chết, đổi bản đồ, dung hợp... vẫn viết như cũ (p.hp += ...) mà không cần biết tới cs.
 *  - Hồi phục (máu / năng lượng / thể lực), hết hạn buff, hao biến hình chạy ở tick() mỗi 100 ms.
 *  - Quy tắc đánh / bị đánh nằm ở pcombat.js; thú / linh thú / bóng ma ở assist.js; đòn trùm ở bossatk.js.
 */
const G = require('../../shared');
const cache = require('../storage/cache');

const S = G.STAMINA;
const R = G.REGEN;
const GUARD_TTL_MS = 10 * 60 * 1000;
const PS_GAP_MS = 250;           // gói `ps` (máu / năng lượng / thể lực) tối đa 4 lần / giây khi có đổi
const FLUSH_MS = 5000;           // ghi máu / MP vào nhân vật trong cache định kỳ

const byUser = new Map();        // userId → cs
let ctx = null;                  // { send(conn,obj), connOf(userId), endForm(userId) } do index.js gắn

function bind(c) { ctx = c; }

function make(userId) {
  return {
    userId, at: Date.now(),
    hp: 1, mp: 0, sta: 0, maxHp: 1, maxMp: 1, maxSta: 100,
    pulledHp: 0, pulledMp: 0,
    st: null, fx: {}, pass: new Set(), level: 1, school: null, form: false, formChoice: null,
    buffs: {},                   // id kỹ năng → { name, until, dur, skill, atk, crit, speed, reduce, reflect, absorb, regen, exec }
    buffSig: '',
    invulnUntil: 0, dashUntil: 0, lastStandUntil: 0, lastStandCd: 0, phaseCd: 0, stoneCd: 0,
    lastHurt: 0, staUsedAt: 0, staLocked: false, mpLockUntil: 0, skillLockUntil: 0,
    shadowMaster: false, shadowFocusUid: 0, shadowFocusUntil: 0,
    freeCastUsed: false, shadowCrit: false, shadowPowerUntil: 0, slowUntil: 0,
    swingAt: 0, swingReadyAt: 0, swingHits: 0, healTick: 0,
    dead: false, deadAt: 0,
    manaBurst: null,             // { spend, until }
    shred: new Map(), nth: new Map(),
    lastHitUid: -1, lastHitAt: 0, manualTarget: -1, manualAt: 0,   // uid quái bắt đầu từ 0 nên -1 = không có
    tickAt: 0, secAt: 0, psAt: 0, psSig: '', flushAt: 0, formAcc: 0,
  };
}

function get(userId) { return byUser.get(userId) || null; }
// Không có trạng thái (chưa kết nối WebSocket) thì không chặn: hành động `die` cũ vẫn chạy được
function isDead(userId) { const cs = byUser.get(userId); return !cs || cs.dead; }

// ---------------------------------------------------------------- Chỉ số / hiệu ứng từ nhân vật
// Gọi khi vào game, sau mỗi hành động (đổi trang bị, lên cấp...) và mỗi LOOK_REFRESH_MS.
function refresh(cs, p) {
  const form = !!p.formActive;
  const st = G.calcStats(p, { form });
  cs.st = st;
  cs.form = form;
  cs.formChoice = p.formChoice || 'awaken1';
  cs.fx = G.specialFx(p);
  cs.pass = new Set(G.passivesOf(p));
  cs.level = p.level || 1;
  cs.school = p.school || null;
  cs.maxHp = Math.max(1, st.maxHp); cs.maxMp = Math.max(0, st.maxMp); cs.maxSta = Math.max(1, st.maxSta);
  cs.hp = Math.min(cs.hp, cs.maxHp); cs.mp = Math.min(cs.mp, cs.maxMp); cs.sta = Math.min(cs.sta, cs.maxSta);
  cs.mpLockUntil = Math.max(cs.mpLockUntil, p.mpLock || 0);
  cs.skillLockUntil = Math.max(cs.skillLockUntil, p.skillLock || 0);
  return st;
}

// Tạo (hoặc lấy) trạng thái cho một người chơi đang vào game
function ensure(userId, p) {
  let cs = byUser.get(userId);
  const st0 = G.calcStats(p, { form: !!p.formActive });
  if (!cs) {
    cs = make(userId);
    cs.maxHp = Math.max(1, st0.maxHp); cs.maxMp = Math.max(0, st0.maxMp); cs.maxSta = Math.max(1, st0.maxSta);
    cs.hp = Number.isFinite(p.hp) ? Math.max(1, Math.min(cs.maxHp, p.hp)) : cs.maxHp;
    cs.mp = Number.isFinite(p.mp) ? Math.max(0, Math.min(cs.maxMp, p.mp)) : cs.maxMp;
    cs.sta = cs.maxSta;
    byUser.set(userId, cs);
  }
  cs.at = Date.now();
  refresh(cs, p);
  cs.pulledHp = Math.round(cs.hp); cs.pulledMp = Math.round(cs.mp);
  return cs;
}

// ---------------------------------------------------------------- Cầu nối với cache (xem đầu file)
const bridge = {
  pull(userId, p) {
    const cs = byUser.get(userId);
    if (!cs) return;
    p.hp = Math.max(cs.dead ? 0 : 1, Math.round(cs.hp));
    p.mp = Math.max(0, Math.round(cs.mp));
    cs.pulledHp = p.hp; cs.pulledMp = p.mp;
  },
  push(userId, p) {
    const cs = byUser.get(userId);
    if (!cs) return;
    // Hành động đổi p.hp / p.mp (thuốc, chết, dung hợp, hồi sinh...): áp phần chênh vào trạng thái thật,
    // để máu bị trừ giữa chừng (quái đánh trong lúc hành động chạy) không bị ghi đè.
    const dh = (p.hp | 0) - cs.pulledHp, dm = (p.mp | 0) - cs.pulledMp;
    const hpBefore = cs.hp, mpBefore = cs.mp;
    refresh(cs, p);
    // Cộng phần chênh vào giá trị TRƯỚC khi refresh kẹp theo trần mới. Nếu cộng vào giá trị đã bị kẹp thì khi trần máu
    // giảm (hết biến hình, đổi Ấn) phần máu bị cắt sẽ bị trừ hai lần: hành động đã quy máu theo tỉ lệ rồi (p.hp mới),
    // nên chênh lệch dh đã bao gồm cả phần giảm do trần.
    if (dh) cs.hp = Math.max(0, Math.min(cs.maxHp, hpBefore + dh));
    if (dm) cs.mp = Math.max(0, Math.min(cs.maxMp, mpBefore + dm));
    if (cs.dead && cs.hp > 0 && dh > 0) revive(cs);   // hành động `die` đã đưa nhân vật về trạng thái sống
    p.hp = Math.max(cs.dead ? 0 : 1, Math.round(cs.hp)); p.mp = Math.round(cs.mp);
    cs.pulledHp = p.hp; cs.pulledMp = p.mp;
    if (Math.round(hpBefore) !== Math.round(cs.hp) || dm) cs.psSig = '';   // buộc gửi `ps` ở nhịp kế
  },
};

function revive(cs) {
  cs.dead = false; cs.deadAt = 0;
  const c = ctx && ctx.connOf(cs.userId);
  if (c) c.dead = false;
  cs.buffs = {}; cs.invulnUntil = 0; cs.dashUntil = 0; cs.lastStandUntil = 0; cs.slowUntil = 0;
  cs.freeCastUsed = false; cs.shadowCrit = false; cs.manaBurst = null;
  cs.staLocked = false; cs.sta = cs.maxSta;
  cs.psSig = ''; cs.buffSig = '';
}

// ---------------------------------------------------------------- Buff
function buffList(cs, now) {
  const out = [];
  for (const k in cs.buffs) { const b = cs.buffs[k]; if (b && now < b.until) out.push(b); }
  return out;
}
function buffTotals(cs, now) {
  const t = { atk: 0, crit: 0, speed: 0, reduce: 0, reflect: 0, absorb: 0, regen: 0 };
  for (const b of buffList(cs, now)) {
    t.atk += b.atk || 0; t.crit += b.crit || 0; t.speed += b.speed || 0; t.regen += b.regen || 0;
    if (b.name === 'guard') { t.reduce += b.reduce || 0; t.reflect += b.reflect || 0; }
    if (b.name === 'manashield') t.absorb += b.absorb || 0;
  }
  return t;
}
function buffOn(cs, name, now) { for (const b of buffList(cs, now)) if (b.name === name) return b; return null; }

// ---------------------------------------------------------------- Tick
// Hồi thể lực liên tục; mỗi giây: hồi máu / năng lượng, buff hồi máu, hao biến hình.
function tick(cs, now) {
  if (!cs.st) return;
  const dt = cs.tickAt ? Math.min(0.5, (now - cs.tickAt) / 1000) : 0.1;
  cs.tickAt = now;
  for (const k in cs.buffs) if (now >= cs.buffs[k].until) delete cs.buffs[k];
  if (cs.dead) return;
  // Thể lực (khớp staminaTick của client cũ): hồi chậm lại khi vừa dùng; khóa tới khi hồi đủ ngưỡng
  if (cs.sta < cs.maxSta) {
    const rate = now - cs.staUsedAt > S.delay ? 1 : S.activeMul;
    const boost = 1 + (cs.st.staRegen || 0) / 100;
    cs.sta = Math.min(cs.maxSta, cs.sta + S.regen * rate * boost * dt);
  }
  if (cs.staLocked && cs.sta >= cs.maxSta * S.unlock) cs.staLocked = false;
  if (!cs.secAt) cs.secAt = now;
  while (now - cs.secAt >= 1000) { cs.secAt += 1000; perSecond(cs, now); }
}

function perSecond(cs, now) {
  const st = cs.st;
  const bt = buffTotals(cs, now);
  // Buff hồi máu liên tục: `regen` là % máu tối đa mỗi 2 giây, cộng dồn
  if (bt.regen) cs.hp = Math.min(cs.maxHp, cs.hp + cs.maxHp * bt.regen / 2);
  const mpLocked = now < cs.mpLockUntil;
  // Nội tại Dòng Chảy (Pháp Sư): hồi 0,5% MP tối đa mỗi giây kể cả khi đang đánh
  if (cs.pass.has('phap_su') && !mpLocked) cs.mp = Math.min(cs.maxMp, cs.mp + cs.maxMp * 0.005);
  const fighting = now - cs.staUsedAt < R.calmMs || now - cs.lastHurt < R.calmMs;
  if (!fighting) {
    if (!st.nhiem) cs.hp = Math.min(cs.maxHp, cs.hp + Math.max(R.hp, cs.maxHp * 0.005));
    if (!mpLocked) cs.mp = Math.min(cs.maxMp, cs.mp + Math.max(R.mp, cs.maxMp * 0.005));
  }
  // Biến hình: hao theo giây; hồi phục vẫn chạy (thực nhận = hồi − hao), cạn mà hồi không bù nổi thì tự thoát
  if (cs.form) {
    const aw = G.AWAKENS[(G.awakenTierOf(cs.formChoice) || 1) - 1];
    if (aw) {
      const drain = aw.drain || 3;
      const mpDrain = Math.max(drain, Math.round(cs.maxMp * (aw.drainPct || 0) / 100));
      cs.mp = Math.max(0, cs.mp - mpDrain);
      cs.sta = Math.max(0, cs.sta - drain);
      const mpRegen = (cs.pass.has('phap_su') ? cs.maxMp * 0.005 : 0) + (fighting ? 0 : Math.max(R.mp, cs.maxMp * 0.005));
      const staRegen = S.regen * (now - cs.staUsedAt > S.delay ? 1 : S.activeMul) * (1 + (st.staRegen || 0) / 100);
      let why = null;
      if (cs.mp <= 0 && mpRegen < mpDrain) why = 'Hết năng lượng, biến hình kết thúc.';
      else if (cs.sta <= 0 && staRegen < drain) { cs.staLocked = true; why = 'Hết thể lực, biến hình kết thúc.'; }
      if (why && ctx) { cs.form = false; ctx.endForm(cs.userId, why); }
    }
  }
}

// ---------------------------------------------------------------- Gửi trạng thái cho client
function snapshot(cs) {
  return { t: 'ps', hp: Math.round(cs.hp), mp: Math.round(cs.mp), sta: Math.round(cs.sta), mh: cs.maxHp, mm: cs.maxMp, ms: cs.maxSta,
    lk: cs.staLocked ? 1 : 0, dead: cs.dead ? 1 : 0 };
}
function buffSnapshot(cs, now) {
  const l = buffList(cs, now).map((b) => ({ id: b.skill || b.id, name: b.name, left: Math.max(0, b.until - now), dur: b.dur,
    atk: b.atk || 0, crit: b.crit || 0, speed: b.speed || 0, reduce: b.reduce || 0, reflect: b.reflect || 0, absorb: b.absorb || 0, regen: b.regen || 0, exec: b.exec || null }));
  return { t: 'pb', l };
}
// Gửi `ps` khi có đổi (tối đa mỗi PS_GAP_MS) và `pb` khi danh sách buff đổi
function emit(cs, conn, now, force = false) {
  if (!conn || !ctx) return;
  if (force || now - cs.psAt >= PS_GAP_MS) {
    const o = snapshot(cs);
    const sig = o.hp + '|' + o.mp + '|' + o.sta + '|' + o.mh + '|' + o.mm + '|' + o.ms + '|' + o.lk + '|' + o.dead;
    if (force || sig !== cs.psSig) { cs.psSig = sig; cs.psAt = now; ctx.send(conn, o); }
  }
  const ids = buffList(cs, now).map((b) => (b.skill || b.id) + ':' + Math.round(b.until / 500)).join(',');
  if (force || ids !== cs.buffSig) { cs.buffSig = ids; ctx.send(conn, buffSnapshot(cs, now)); }
}

// Ghi máu / MP vào nhân vật trong cache (để lưu và để lần đăng nhập sau còn nguyên)
function flush(cs, now, force = false) {
  if (!force && now - cs.flushAt < FLUSH_MS) return;
  cs.flushAt = now;
  const p = cache.peekPlayer(cs.userId);
  if (!p) return;
  const hp = Math.max(cs.dead ? 0 : 1, Math.round(cs.hp)), mp = Math.max(0, Math.round(cs.mp));
  if (p.hp !== hp || p.mp !== mp) { p.hp = hp; p.mp = mp; cs.pulledHp = hp; cs.pulledMp = mp; cache.markDirty(cs.userId); }
  // Phong ấn năng lượng (Cấm Chú) sống qua đăng xuất / đổi bản đồ
  if (cs.mpLockUntil > now && p.mpLock !== cs.mpLockUntil) { p.mpLock = cs.mpLockUntil; cache.markDirty(cs.userId); }
}

function prune(now = Date.now()) {
  for (const [id, cs] of byUser) if (now - cs.at > GUARD_TTL_MS && !(ctx && ctx.connOf(id))) byUser.delete(id);
}

module.exports = { bind, get, isDead, ensure, refresh, bridge, revive, buffList, buffTotals, buffOn, tick, emit, snapshot, buffSnapshot, flush, prune, byUser };
