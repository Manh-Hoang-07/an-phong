'use strict';
/*
 * ĐÒN ĐẶC BIỆT CỦA TRÙM — SERVER quyết định trúng hay không.
 *
 * mobs.js phát `mact` (slam / special) lúc trùm bắt đầu đòn; module này dựng PHẦN TÍNH SÁT THƯƠNG của đòn đó:
 *   - vùng nổ / quét sàn: chờ đúng thời gian gồng (850–950 ms) rồi kiểm người chơi nào đang đứng trong vùng
 *   - đạn bay: server mô phỏng quỹ đạo và va chạm, gửi `bsh` (xuất hiện) / `bsx` (biến mất) để client vẽ
 *   - sóng đá giai đoạn 2: chạy dọc mặt đất, trúng thì mất máu
 * Số liệu (tầm, thời gian, hệ số sát thương) bê nguyên từ client cũ (public/js/scene/boss.js).
 * Client chỉ vẽ cảnh báo và hiệu ứng; không còn tự tính trúng mình.
 *
 * Vị trí người chơi lấy từ gói `pos` (client báo, server giới hạn tốc độ ở onPos). Chân người chơi = y + 30.
 */
const G = require('../../shared');
const cstate = require('./cstate');
const pcombat = require('./pcombat');

const STEP_S = 0.05;   // chu kỳ tick (khớp STEP_MS của mobs.js)
let X = null;          // { roomConns(world) → [conn], send(conn,obj), broadcast(world,obj) }
function bind(ctx) { X = ctx; }

const feetOf = (c) => c.y + 30;
const sgn = (v) => (v < 0 ? -1 : 1);

function state(world) { return world.bfx || (world.bfx = { timers: [], shots: [], waves: [], nextId: 1 }); }
function later(world, at, fn) { state(world).timers.push({ at, fn }); }

function liveConns(world) {
  const out = [];
  for (const c of X.roomConns(world)) { const cs = cstate.get(c.userId); if (cs && !cs.dead) out.push([c, cs]); }
  return out;
}
function targetOf(world, m) {
  const list = liveConns(world);
  if (!list.length) return null;
  let best = null;
  for (const e of list) {
    if (m.target != null && e[0].id === m.target) return e;
    const d = Math.abs(e[0].x - m.x);
    if (!best || d < best[2]) best = [e[0], e[1], d];
  }
  return best;
}

function strike(world, m, atkMul, conn, cs, now, opts) {
  pcombat.hurt(conn, cs, m, Math.round(m.def.atk * atkMul), { dir: sgn(conn.x - m.x), ...opts }, now, world);
}

// Một loạt đạn từ trùm tới người chơi mục tiêu
function volley(world, m, now, tg, o) {
  if (!tg) return;
  const st = state(world);
  const n = o.count || 3, spread = o.spread || 0.18;
  const cx = m.x, cy = m.y - (m.def.boss ? 40 : 25);
  const base = Math.atan2(tg[0].y - cy, tg[0].x - cx);
  const list = [];
  for (let i = 0; i < n; i++) {
    const ang = base + (i - (n - 1) / 2) * spread;
    const shot = { id: st.nextId++, x: cx, y: cy, vx: Math.cos(ang) * o.speed, vy: Math.sin(ang) * o.speed, life: o.life || 3, dmg: Math.round(m.def.atk * o.dmgMul), owner: m };
    st.shots.push(shot);
    list.push({ id: shot.id, x: Math.round(cx), y: Math.round(cy), vx: Math.round(shot.vx), vy: Math.round(shot.vy), life: shot.life, k: o.key || 'proj_orb', tint: o.tint || 0xff7043 });
  }
  X.broadcast(world, { t: 'bsh', u: m.uid, l: list });
}

// ---------------------------------------------------------------- Bắt đầu một đòn
function act(world, m, kind, now) {
  if (!m.alive || m.def.passive) return;
  const d = m.def;
  if (kind === 'slam') return slam(world, m, now);
  switch (d.style) {
    case 'blade': return blades(world, m, now, false);
    case 'shadow': return blades(world, m, now, true);
    case 'water': return water(world, m, now);
    case 'ice': return ice(world, m, now);
    case 'copy': return copy(world, m, now);
    case 'moon': return moon(world, m, now);
    case 'void': return voidBeam(world, m, now);
    default: return slam(world, m, now);
  }
}

// Dậm đất: vùng bầu dục bán kính 170 quanh trùm, trúng sau 850 ms nếu người chơi còn đứng dưới đất
function slam(world, m, now) {
  const R = 170;
  later(world, now + 850, (t) => {
    if (!m.alive) return;
    for (const [c, cs] of liveConns(world)) {
      if (Math.abs(c.x - m.x) < R && Math.abs(feetOf(c) - m.y) < 40) strike(world, m, 1.5, c, cs, t, { push: 420, k: 'slam' });
    }
    // Giai đoạn 2: hai sóng đá chạy dọc mặt đất, phải nhảy qua
    if (m.enraged) state(world).waves.push({ owner: m, x: m.x, y: m.y, until: t + 1600, list: [{ dir: -1, x: m.x, hit: new Set() }, { dir: 1, x: m.x, hit: new Set() }] });
  });
}

function blades(world, m, now, stronger) {
  const tg = targetOf(world, m);
  volley(world, m, now, tg, { count: stronger ? 7 : 5, spread: 0.16, key: 'proj_orb', tint: stronger ? 0x9b5cff : 0x8fe0ff, speed: 430, dmgMul: stronger ? 0.75 : 0.6 });
  if (stronger) later(world, now + 260, (t) => { if (m.alive) volley(world, m, t, targetOf(world, m), { count: 5, spread: 0.2, key: 'proj_orb', tint: 0x9b5cff, speed: 360, dmgMul: 0.5 }); });
}

// Thủy Xà Vương: nước dâng quét toàn sàn, phải nhảy lên bục
function water(world, m, now) {
  later(world, now + 950, (t) => {
    if (!m.alive) return;
    for (const [c, cs] of liveConns(world)) if (Math.abs(feetOf(c) - m.y) < 34) strike(world, m, 0.8, c, cs, t, { push: 320, k: 'water', slowMs: 2600 });
  });
}

// Băng Long: ba vùng băng quanh người chơi mục tiêu
function ice(world, m, now) {
  const tg = targetOf(world, m);
  const bx = tg ? tg[0].x : m.x;
  const spots = [bx, bx - 150, bx + 150].map((x) => Math.max(40, Math.round(x)));
  X.broadcast(world, { t: 'bfx', u: m.uid, a: 'ice', sp: spots });
  later(world, now + 850, (t) => {
    if (!m.alive) return;
    for (const [c, cs] of liveConns(world)) {
      if (spots.some((x) => Math.abs(c.x - x) < 95) && Math.abs(feetOf(c) - m.y) < 46) strike(world, m, 0.7, c, cs, t, { push: 200, k: 'ice', slowMs: 3000 });
    }
  });
}

// Người Gác Lưu Trữ: sao chép đòn đánh thường của người chơi mục tiêu
function copy(world, m, now) {
  const tg = targetOf(world, m);
  if (!tg) return;
  const look = (G.WEAPON_TYPES[tg[1].st.wtype] || {}).look;
  const key = look === 'cung' ? 'proj_arrow' : look === 'truong' ? 'proj_orb' : 'proj_fire';
  volley(world, m, now, tg, { count: 3, spread: 0.22, key, tint: 0x9ad7ff, speed: look === 'cung' ? 640 : 460, dmgMul: 0.6 });
}

// Kẻ Đeo Mặt Nạ Trăng: 3 giai đoạn theo máu (đạn, đạn dày, bùng nổ Lõi Đỏ)
function moon(world, m, now) {
  const ratio = m.hp / m.maxHp;
  const stage = ratio <= 0.33 ? 3 : ratio <= 0.66 ? 2 : 1;
  const tg = targetOf(world, m);
  if (stage === 1) volley(world, m, now, tg, { count: 3, spread: 0.2, key: 'proj_fire', tint: 0xffb36b, speed: 560, dmgMul: 0.55 });
  else if (stage === 2) {
    volley(world, m, now, tg, { count: 5, spread: 0.15, key: 'proj_orb', tint: 0xb388ff, speed: 430, dmgMul: 0.55 });
    later(world, now + 700, (t) => { if (m.alive) volley(world, m, t, targetOf(world, m), { count: 5, spread: 0.15, key: 'proj_orb', tint: 0xb388ff, speed: 430, dmgMul: 0.55 }); });
  } else if (tg) {
    const px = Math.round(tg[0].x), py = Math.round(feetOf(tg[0]));
    X.broadcast(world, { t: 'bfx', u: m.uid, a: 'moon3', px, py });
    later(world, now + 900, (t) => {
      if (!m.alive) return;
      for (const [c, cs] of liveConns(world)) if (Math.abs(c.x - px) < 175 && Math.abs(feetOf(c) - py) < 60) strike(world, m, 1.3, c, cs, t, { push: 380, k: 'moon' });
    });
  }
}

// Thực Thể Bên Kia Cổng: tia hư không quét sàn rồi bắn 4 viên
function voidBeam(world, m, now) {
  later(world, now + 900, (t) => {
    if (!m.alive) return;
    for (const [c, cs] of liveConns(world)) if (Math.abs(feetOf(c) - m.y) < 34) strike(world, m, 1.1, c, cs, t, { push: 320, k: 'void' });
    volley(world, m, t, targetOf(world, m), { count: 4, spread: 0.16, key: 'proj_orb', tint: 0xff4dff, speed: 470, dmgMul: 0.5 });
  });
}

// ---------------------------------------------------------------- Tick: hẹn giờ, đạn, sóng
function tick(world, now) {
  const st = world.bfx;
  if (!st) return;
  if (st.timers.length) {
    const due = st.timers.filter((x) => x.at <= now);
    if (due.length) { st.timers = st.timers.filter((x) => x.at > now); for (const x of due) { try { x.fn(now); } catch (e) { console.error('Đòn trùm lỗi:', e.message); } } }
  }
  if (!st.shots.length && !st.waves.length) return;
  const conns = liveConns(world);
  // Đạn
  if (st.shots.length) {
    const gone = [];
    st.shots = st.shots.filter((s) => {
      s.x += s.vx * STEP_S; s.y += s.vy * STEP_S; s.life -= STEP_S;
      let dead = s.life <= 0 || !s.owner.alive && false;
      if (!dead) {
        for (const [c, cs] of conns) {
          if (Math.abs(s.x - c.x) < 22 && Math.abs(s.y - c.y) < 36) {
            pcombat.hurt(c, cs, null, s.dmg, { dir: sgn(s.vx), push: 180, k: 'proj' }, now, world);
            dead = true; break;
          }
        }
      }
      if (dead) gone.push(s.id);
      return !dead;
    });
    if (gone.length) X.broadcast(world, { t: 'bsx', l: gone });
  }
  // Sóng đá
  if (st.waves.length) {
    st.waves = st.waves.filter((w) => {
      if (now > w.until || !w.owner.alive) return false;
      for (const p of w.list) {
        p.x += p.dir * 330 * STEP_S;
        for (const [c, cs] of conns) {
          if (p.hit.has(c.id)) continue;
          if (Math.abs(c.x - p.x) < 22 && feetOf(c) > w.y - 26) { p.hit.add(c.id); strike(world, w.owner, 0.9, c, cs, now, { dir: p.dir, push: 300, k: 'wave' }); }
        }
      }
      return true;
    });
  }
}

module.exports = { bind, act, tick };
