'use strict';
/*
 * Kiểm tra chiến đấu DO SERVER TÍNH (server/realtime/cstate.js, pcombat.js, assist.js, bossatk.js).
 *   node server/tools/check/check-combat-server.js
 *
 * Chạy không cần database / WebSocket: dựng nhân vật, kết nối giả và một thế giới quái thật (mobs.js), rồi mô phỏng
 * từng tình huống: vung vũ khí, dùng kỹ năng, buff, bị quái đánh, chết / hồi sinh, hồi phục, thú / bóng ma, đòn trùm.
 * Điểm cốt lõi cần chứng minh: server KHÔNG nhận sát thương từ client, tự trừ MP / thể lực, tự giữ hồi chiêu và máu.
 */
const G = require('../../../shared');
const cache = require('../../storage/cache');
const cstate = require('../../realtime/cstate');
const pcombat = require('../../realtime/pcombat');
const assist = require('../../realtime/assist');
const bossatk = require('../../realtime/bossatk');
const combatGuard = require('../../game/core/combat-guard');
const { World } = require('../../realtime/mobs');

let fails = 0, checks = 0;
function ok(cond, label, extra) {
  checks++;
  if (cond) { console.log(`  ✓ ${label}`); return true; }
  fails++; console.log(`  ✗ ${label}${extra !== undefined ? ' — ' + extra : ''}`); return false;
}

// ---- Dựng nhân vật
function makePlayer(school, lv) {
  const p = G.newPlayer('T'); p.level = lv; p.school = school;
  p.points = { str: 30, vit: 30, agi: 10, spi: 10 };
  const wt = G.classWeapon(school);
  for (const slot of G.SLOTS) {
    let best = null;
    for (const [id, d] of Object.entries(G.ITEMS)) {
      if (d.slot !== slot || d.desc || d.fx || (d.level || 1) > lv) continue;
      if (slot === 'weapon' && d.wtype !== wt) continue;
      if (!best || d.level > best.level) best = { id, level: d.level };
    }
    p.equip[slot] = best ? { id: best.id, q: 3, plus: 4, roll: 1, aff: [] } : null;
  }
  p.skills = {}; p.skillSlots = [];
  for (const id of G.availableSkills(p)) { if (G.SKILLS[id].level <= lv && !G.SKILLS[id].ult && !G.SKILLS[id].superUlt) p.skills[id] = 5; }
  p.skillSlots = Object.keys(p.skills).slice(0, 4);
  p.hp = null; p.mp = null;
  return p;
}

const sent = [];
const rooms = new Map();
cstate.bind({ send: (c, o) => sent.push(o), connOf: () => null, endForm: () => {} });
pcombat.bind({ send: (c, o) => sent.push(o), worldOf: () => null, assist });
assist.bind({ send: (c, o) => sent.push(o) });
bossatk.bind({ roomConns: () => [...rooms.values()], send: (c, o) => sent.push(o), broadcast: (w, o) => sent.push(o) });
const last = (t) => { for (let i = sent.length - 1; i >= 0; i--) if (sent[i].t === t) return sent[i]; return null; };
const count = (t) => sent.filter((o) => o.t === t).length;

function mkConn(p, userId) {
  const conn = { userId, id: userId, x: 0, y: 0, ws: { readyState: 1 }, room: 'rung#1', dead: false, skillLevels: {}, skillEquipped: [], gearSkillId: null };
  for (const id of Object.keys(p.skills)) conn.skillLevels[id] = p.skills[id];
  conn.skillEquipped = p.skillSlots.slice();
  return conn;
}

// ---- Thế giới quái thật
const events = [];
const world = new World('rung', { emit: (o) => events.push(o), kill: () => [], mobStrike: null, bossAct: null }, null);
world.key = 'rung#1';
const live = world.mobs.filter((m) => m.alive && !m.def.passive);
const mob = live.find((m) => !m.def.boss && !m.def.leader);
if (!mob) { console.log('Không tìm thấy quái trong bản đồ rung'); process.exit(1); }

const p = makePlayer('kiem_si', 30);
cache.peekPlayer = () => p;
cache.markDirty = () => {};
const conn = mkConn(p, 1);
const cs = cstate.ensure(1, p);
mob.maxHp = mob.hp = 1e7;
conn.x = mob.x - 50; conn.y = mob.y - 30;
world.byUid = world.byUid || new Map();
const t0 = 1_000_000;
const st = cs.st;
console.log(`Nhân vật: Kiếm Sĩ cấp 30 (máu ${cs.maxHp}, MP ${cs.maxMp}, ATK ${st.atk}); quái ${mob.def.name} cấp ${mob.def.level} (máu ${mob.hp})`);

console.log('\n1. Đánh thường: server tự tính, không nhận sát thương từ client');
{
  cs.hp = cs.maxHp; cs.sta = cs.maxSta;
  const hp0 = mob.hp;
  ok(!pcombat.hit(conn, cs, { u: mob.uid, d: 999999999 }, t0, world), 'đòn không có swing hợp lệ bị bỏ qua');
  ok(pcombat.swing(conn, cs, t0), 'swing hợp lệ được nhận');
  ok(cs.sta < cs.maxSta, 'server trừ thể lực của lần vung', cs.sta.toFixed(1) + '/' + cs.maxSta);
  ok(!pcombat.swing(conn, cs, t0 + 50), 'vung lại ngay (trước nhịp đánh) bị từ chối');
  ok(pcombat.hit(conn, cs, { u: mob.uid, d: 999999999 }, t0 + 30, world), 'đòn trúng được nhận (con số sát thương của client bị bỏ qua)');
  const wt = G.WEAPON_TYPES[st.wtype];
  const base = st.atk * wt.mult * (1 - G.defReduce(mob.def.def, mob.def.level));
  const dealt = hp0 - mob.hp;
  const max = base * 1.1 * (1.6 + (st.critDmg || 0) / 100) * 1.05 + 1;
  ok(dealt >= 1 && dealt <= max, `sát thương ${dealt} nằm trong khoảng server tính (0,9–${Math.round(max)}) thay vì 999999999`, dealt);
  const ev = events.filter((e) => e.t === 'mhit').pop();
  ok(ev && ev.d === dealt && ev.by === conn.id, 'gói mhit phát đúng sát thương server tính');
}

console.log('\n2. Dùng kỹ năng: server trừ MP / thể lực, giữ hồi chiêu');
{
  const id = p.skillSlots.find((x) => { const k = G.skillAt(x, 5); return k && k.power && k.type !== 'buff'; });
  const k = G.skillAt(id, 5);
  cs.mp = cs.maxMp; cs.sta = cs.maxSta;
  const mp0 = cs.mp, sta0 = cs.sta;
  sent.length = 0;
  ok(pcombat.cast(conn, cs, { id }, t0 + 5000), `cast ${id} (${k.type}) hợp lệ`);
  ok(Math.abs(mp0 - cs.mp - Math.round(k.mp * (st.costMul || 1))) < 1, 'MP bị trừ đúng giá kỹ năng', (mp0 - cs.mp) + ' vs ' + Math.round(k.mp * (st.costMul || 1)));
  ok(sta0 - cs.sta >= G.STAMINA.skill - 0.1, 'thể lực bị trừ', (sta0 - cs.sta).toFixed(1));
  ok(!!last('cast_ok'), 'client nhận cast_ok');
  const hp0 = mob.hp;
  ok(pcombat.hit(conn, cs, { u: mob.uid, id, w: 'p' }, t0 + 5050, world), 'đòn của kỹ năng sau cast được nhận');
  ok(hp0 - mob.hp > 0, 'quái mất máu do server tính', hp0 - mob.hp);
  ok(!pcombat.hit(conn, cs, { u: mob.uid, id: p.skillSlots.find((x) => x !== id) }, t0 + 5060, world), 'đòn của kỹ năng CHƯA cast bị bỏ qua');
  ok(!pcombat.cast(conn, cs, { id }, t0 + 5100), 'dùng lại khi còn hồi chiêu bị từ chối');
  ok(last('cast_no') && last('cast_no').why === 'cd', 'lý do từ chối = cd');
  cs.mp = 0;
  const other = p.skillSlots.find((x) => x !== id && G.skillAt(x, 5).mp > 0);
  ok(!pcombat.cast(conn, cs, { id: other }, t0 + 9000), 'không đủ MP thì không dùng được');
  ok(last('cast_no') && last('cast_no').why === 'mp', 'lý do từ chối = mp');
}

console.log('\n3. Buff / thủ thế do server giữ và áp vào sát thương');
{
  const guardId = Object.keys(G.SKILLS).find((x) => G.SKILLS[x].type === 'guard' && G.SKILLS[x].school === 'kiem_si' || G.SKILLS[x].type === 'guard' && G.SKILLS[x].evolutionKey);
  const buffId = Object.keys(G.SKILLS).find((x) => G.SKILLS[x].type === 'buff' && G.SKILLS[x].atkBuff && !G.SKILLS[x].ult && !G.SKILLS[x].superUlt);
  ok(!!buffId, 'có kỹ năng buff công để thử', buffId);
  if (buffId) {
    p.skills[buffId] = 5; conn.skillLevels[buffId] = 5; conn.skillEquipped.push(buffId);
    cs.mp = cs.maxMp; cs.sta = cs.maxSta;
    const b0 = cstate.buffTotals(cs, t0 + 20000).atk;
    ok(pcombat.cast(conn, cs, { id: buffId }, t0 + 20000), 'cast buff hợp lệ');
    const b1 = cstate.buffTotals(cs, t0 + 20100).atk;
    ok(b1 > b0, 'tổng buff công tăng', `${b0} → ${b1}`);
    ok(cstate.buffList(cs, t0 + 20100).length > 0 && cstate.buffList(cs, t0 + 200000).length === 0, 'buff hết hạn theo thời gian server');
  }
  void guardId;
}

console.log('\n4. Bị quái đánh: server trừ máu, né / bất tử / giảm sát thương');
{
  cs.hp = cs.maxHp; cs.invulnUntil = 0; cs.buffs = {}; cs.lastStandUntil = 0; cs.fx = {};
  sent.length = 0;
  const tn = t0 + 40000;
  const raw = 500;
  ok(pcombat.hurt(conn, cs, mob, raw, { dir: 1 }, tn, world), 'đòn trúng được nhận');
  const ph = last('php');
  const exp = raw * (1 - G.defReduce(st.def, cs.level));
  ok(ph && ph.d >= exp * 0.89 && ph.d <= exp * 1.11 + 1, `sát thương nhận ${ph && ph.d} khớp công thức giáp (≈${Math.round(exp)})`);
  ok(Math.abs(cs.hp - (cs.maxHp - ph.d)) < 1, 'máu server giảm đúng', cs.hp);
  ok(!pcombat.hurt(conn, cs, mob, raw, { dir: 1 }, tn + 300, world), 'trong 700ms bất tử sau đòn không bị đánh tiếp');
  const hpA = cs.hp;
  ok(pcombat.hurt(conn, cs, mob, raw, { dir: 1 }, tn + 800, world) && cs.hp < hpA, 'hết bất tử thì bị đánh tiếp');
  // Khiên năng lượng hấp thụ vào MP
  cs.buffs.shield = { name: 'manashield', until: tn + 99999, dur: 1, skill: 'x', absorb: 0.5 };
  cs.mp = 1000; cs.invulnUntil = 0;
  const hpB = cs.hp;
  pcombat.hurt(conn, cs, mob, raw, { dir: 1 }, tn + 2000, world);
  ok(cs.mp < 1000 && hpB - cs.hp < exp, 'khiên hút vào MP, máu mất ít hơn', `MP ${cs.mp}`);
  delete cs.buffs.shield;
}

console.log('\n5. Chết, Bùa Hộ Mệnh, hồi sinh qua cầu nối cache');
{
  cs.invulnUntil = 0; cs.fx = {}; cs.hp = 10;
  sent.length = 0;
  pcombat.hurt(conn, cs, mob, 99999, { dir: 1 }, t0 + 50000, world);
  ok(cs.dead && conn.dead && !!last('pdie'), 'máu về 0 → server báo pdie và đánh dấu chết');
  ok(!pcombat.swing(conn, cs, t0 + 52000) , 'người đã gục không vung vũ khí được');
  p.hp = null;
  cstate.bridge.pull(1, p);
  ok(p.hp === 0, 'cầu nối ghi máu thật (0) vào p trước hành động', p.hp);
  p.hp = Math.round(cs.maxHp * 0.5);   // hành động `die` đặt máu 50%
  cstate.bridge.push(1, p);
  ok(!cs.dead && cs.hp > 0, 'sau hành động hồi sinh: trạng thái sống lại', cs.hp);
  // Bùa Hộ Mệnh
  cs.fx = { undying: { dur: 5, cd: 60 } }; cs.hp = 5; cs.invulnUntil = 0; cs.lastStandCd = 0;
  pcombat.hurt(conn, cs, mob, 99999, { dir: 1 }, t0 + 60000, world);
  ok(!cs.dead && cs.hp === 1, 'Bùa Hộ Mệnh giữ lại 1 máu');
  cs.invulnUntil = 0;
  ok(pcombat.hurt(conn, cs, mob, 99999, { dir: 1 }, t0 + 62000, world) && !cs.dead, 'trong 5 giây bùa, mọi đòn không trừ máu');
  cs.fx = {}; cs.lastStandUntil = 0; cs.hp = cs.maxHp; cs.invulnUntil = 0;
}

console.log('\n6. Hồi phục và hao tổn do server tính');
{
  cs.hp = cs.maxHp * 0.3; cs.mp = 0; cs.sta = 0; cs.staUsedAt = 0; cs.lastHurt = 0; cs.secAt = 0; cs.tickAt = 0;
  const t1 = t0 + 100000;
  for (let i = 0; i < 100; i++) cstate.tick(cs, t1 + i * 100);   // 10 giây
  ok(cs.sta > 100, 'thể lực hồi theo thời gian', cs.sta.toFixed(0));
  ok(cs.hp > cs.maxHp * 0.3, 'máu hồi ngoài giao chiến', cs.hp.toFixed(0));
  ok(cs.mp > 0, 'MP hồi ngoài giao chiến', cs.mp.toFixed(0));
  const hpBefore = cs.hp; cs.lastHurt = t1 + 10000;
  for (let i = 0; i < 10; i++) cstate.tick(cs, t1 + 10000 + i * 100);
  ok(Math.abs(cs.hp - hpBefore) < 1, 'đang giao chiến (vừa bị đánh) thì không hồi máu');
}

console.log('\n7. Quái lao trúng người: server phát hiện va chạm và tính sát thương');
{
  cs.hp = cs.maxHp; cs.invulnUntil = 0; cs.dead = false;
  const strikes = [];
  world.hooks.mobStrike = (m, connId, now) => { strikes.push(connId); pcombat.hurt(conn, cs, m, Math.round(m.def.atk), { dir: 1, k: 'lunge' }, now, world); };
  mob.alive = true; mob.hp = mob.maxHp;
  conn.x = mob.x + 20; conn.y = mob.y - 30;
  mob.state = 'windup'; mob.stateUntil = 0; mob.lungeDir = 1; mob.nextAttack = 0;
  const players = [{ id: conn.id, x: conn.x, y: conn.y, dead: false }];
  let hurtMsgs = 0;
  sent.length = 0;
  let now = t0 + 200000;
  for (let i = 0; i < 20; i++) { now += 50; world.step(now, players); }
  hurtMsgs = count('php');
  ok(strikes.length >= 1 && hurtMsgs >= 1, 'quái lao tới → server gọi mobStrike và gửi php', `strikes=${strikes.length} php=${hurtMsgs}`);
  ok(strikes.length <= 2, 'mỗi lần lao chỉ trúng một lần', strikes.length);

  // Một đòn lao từ đầu: trả về [ms từ lúc bắt đầu lao tới lúc trừ máu] (rỗng = không trúng)
  const lungeOnce = (dy) => {
    const got = [];
    let t = (now += 5000), from = 0;
    world.hooks.mobStrike = (m, id, at) => got.push(at - from);
    Object.assign(mob, { state: 'windup', stateUntil: 0, lungeDir: 1, nextAttack: 1e15, strike: null, y: mob.homeY, vy: 0 });
    const p = [{ id: conn.id, x: mob.x + 30, y: mob.y - 30 + dy, dead: false }];
    for (let i = 0; i < 12; i++) { t += 50; world.step(t, p); if (!from && mob.state === 'lunge') from = t; }
    return got;
  };
  if (!mob.def.fly && !mob.def.jumper) {
    const same = lungeOnce(0);
    ok(same.length === 1 && same[0] >= 100, 'chạm rồi mới trừ máu sau độ trễ 100 ms', JSON.stringify(same));
    ok(lungeOnce(-32).length === 0, 'đứng trên bục cao hơn một ô thì không bị đòn lao trúng');
  }
}

console.log('\n8. Đòn đặc biệt của trùm do server tính');
{
  let boss = null;
  for (const mid of Object.keys(G.MAPS)) {
    if (!Object.values(G.MAPS[mid].spawns || {}).some((id) => G.MONSTERS[id] && G.MONSTERS[id].boss)) continue;
    try { const w2 = new World(mid, { emit: () => {}, kill: () => [] }, null); boss = w2.mobs.find((m) => m.def.boss); } catch { boss = null; }
    if (boss) break;
  }
  if (!boss) { console.log('  (bản đồ thử không có trùm — bỏ qua phần trùm)'); }
  else {
    boss.alive = true; boss.hp = boss.maxHp; boss.x = 800; boss.y = 400; boss.target = conn.id;
    boss.def = { ...boss.def, style: undefined };
    cs.hp = cs.maxHp; cs.invulnUntil = 0; cs.dead = false;
    conn.x = 820; conn.y = 370;
    rooms.set(conn.id, conn);
    sent.length = 0;
    const w = { key: 'x', mobs: [boss] };
    let now = t0 + 300000;
    bossatk.act(w, boss, 'slam', now);
    bossatk.tick(w, now + 300);
    ok(count('php') === 0, 'dậm đất chưa trúng khi chưa hết thời gian gồng');
    bossatk.tick(w, now + 900);
    ok(count('php') === 1, 'đứng trong vùng dậm đất lúc nổ → bị trúng', count('php'));
    // Đứng xa thì không trúng
    cs.invulnUntil = 0; conn.x = 2000; sent.length = 0;
    bossatk.act(w, boss, 'slam', now + 5000);
    bossatk.tick(w, now + 6000);
    ok(count('php') === 0, 'đứng ngoài vùng thì không bị trúng');
    // Đạn
    boss.def = { ...boss.def, style: 'blade' };
    conn.x = 820; conn.y = 370; cs.invulnUntil = 0; cs.hp = cs.maxHp; sent.length = 0;
    bossatk.act(w, boss, 'special', now + 10000);
    ok(count('bsh') === 1, 'trùm bắn đạn → client nhận bsh để vẽ');
    let hit = false;
    for (let i = 0; i < 80 && !hit; i++) { bossatk.tick(w, now + 10000 + i * 50); hit = count('php') > 0; }
    ok(hit && count('bsx') >= 1, 'đạn bay tới người chơi → server tính trúng và báo bsx');
    rooms.delete(conn.id);
  }
}

console.log('\n9. Thú / linh thú / bóng ma tự đánh trên server');
{
  const p2 = makePlayer('tu_linh_thuat_su', 40);
  p2.school = 'tu_linh_thuat_su';
  cache.peekPlayer = () => p2;
  const conn2 = mkConn(p2, 2);
  const cs2 = cstate.ensure(2, p2);
  cs2.shadowMaster = true;
  const sm = Object.keys(G.MONSTERS).find((id) => !G.MONSTERS[id].boss && !G.MONSTERS[id].leader && !G.MONSTERS[id].passive && G.MONSTERS[id].level <= 40);
  p2.shadows = { roster: [{ uid: 1, monster: sm, lv: 30, stats: {} }, { uid: 2, monster: sm, lv: 30, stats: {} }], active: [1, 2], enabled: true, nextId: 3 };
  p2.mounts = { owned: ['soi_xam'], summoned: ['soi_xam'], active: 'soi_xam', skill: 'bite', skills: { soi_xam: 'bite' } };
  p2.pets = {};
  mob.alive = true; mob.hp = mob.maxHp;
  conn2.x = mob.x - 40; conn2.y = mob.y - 30;
  cs2.lastHitUid = mob.uid; cs2.lastHitAt = t0 + 400000;
  sent.length = 0;
  const hp0 = mob.hp;
  let now = t0 + 400000;
  for (let i = 0; i < 40; i++) { now += 100; assist.tick(conn2, cs2, now, world); cs2.lastHitAt = now - 500; }
  const aact = sent.filter((o) => o.t === 'aact');
  ok(aact.some((o) => o.k === 'shadow'), 'bóng ma tự đánh (aact shadow)');
  ok(aact.some((o) => o.k === 'pet'), 'thú đồng hành tự đánh (aact pet)');
  ok(hp0 - mob.hp > 0, 'quái mất máu do thú / bóng (server tính)', hp0 - mob.hp);
  const sh = G.shadowStats(p2.shadows.roster[0], p2);
  const perHit = sh.atk * 0.82 * (1 - G.defReduce(mob.def.def, mob.def.level));
  const shadowHits = aact.filter((o) => o.k === 'shadow').length;
  ok(shadowHits >= 2 && shadowHits <= 2 * 4, `bóng đánh đúng nhịp 1,25 giây (${shadowHits} đòn / 4 giây / 2 bóng, ~${Math.round(perHit)} mỗi đòn)`);
  // Thú đồng hành đỡ thay một phần sát thương của chủ
  cache.peekPlayer = () => p2;
  p2.pets.soi_xam = { hp: G.companionStats(p2, 'soi_xam').maxHp, mp: 60, sta: 100 };
  const petHp0 = p2.pets.soi_xam.hp;
  const taken = assist.guard(conn2, 1000, now);
  ok(taken === Math.round(1000 * G.MOUNTS.soi_xam.guard) && p2.pets.soi_xam.hp === petHp0 - taken, 'thú đồng hành đỡ thay một phần sát thương của chủ', `${taken}, ${petHp0} → ${p2.pets.soi_xam.hp}`);
  assist.sendState(conn2, cs2, p2, now, true);
  const st2 = last('ast');
  ok(!!st2 && st2.pets && st2.pets.soi_xam, 'client nhận trạng thái thú (ast) để hiện thanh máu');
}

console.log(`\n${fails ? '✗' : '✓'} ${checks - fails}/${checks} kiểm tra đạt.`);
combatGuard.clear();
process.exit(fails ? 1 : 0);
