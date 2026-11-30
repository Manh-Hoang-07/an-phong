'use strict';
/*
 * Kiểm tra TOÀN TRÌNH chiến đấu do server tính qua WebSocket thật (không cần PostgreSQL).
 *   node server/tools/check/check-combat-e2e.js
 *
 * Dựng máy chủ HTTP + realtime thật (server/realtime/index.js), thay phần đăng nhập / nhân vật bằng bản giả trong bộ nhớ,
 * rồi một client WebSocket làm đúng việc của web / app: vào phòng, vung vũ khí, dùng kỹ năng, đánh quái, bị quái đánh, chết.
 */
const http = require('http');
const { WebSocket } = require('ws');
const G = require('../../../shared');
const auth = require('../../accounts/auth');
const cache = require('../../storage/cache');

let fails = 0, checks = 0;
function ok(cond, label, extra) {
  checks++;
  if (cond) { console.log(`  ✓ ${label}`); return true; }
  fails++; console.log(`  ✗ ${label}${extra !== undefined ? ' — ' + extra : ''}`); return false;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- Nhân vật giả
const p = G.newPlayer('E2E');
p.level = 30; p.school = 'kiem_si'; p.map = 'rung';
p.points = { str: 30, vit: 30, agi: 10, spi: 10 };
for (const slot of G.SLOTS) {
  let best = null;
  for (const [id, d] of Object.entries(G.ITEMS)) {
    if (d.slot !== slot || d.desc || d.fx || (d.level || 1) > 30) continue;
    if (slot === 'weapon' && d.wtype !== 'kiem') continue;
    if (!best || d.level > best.level) best = { id, level: d.level };
  }
  p.equip[slot] = best ? { id: best.id, q: 3, plus: 4, roll: 1, aff: [] } : null;
}
p.skills = {}; p.skillSlots = [];
for (const id of G.availableSkills(p)) if (G.SKILLS[id].level <= 30 && !G.SKILLS[id].ult && !G.SKILLS[id].superUlt) p.skills[id] = 5;
p.skillSlots = Object.keys(p.skills).slice(0, 4);
p.hp = null; p.mp = null;

// Thay đăng nhập / cache bằng bản giả
auth.getSession = async (tok) => (tok === 'tok' ? { userId: 1 } : null);
let bridge = null;
cache.getPlayer = async () => p;
cache.peekPlayer = () => p;
cache.markDirty = () => {};
const realSetBridge = cache.setBridge;
cache.setBridge = (b) => { bridge = b; realSetBridge(b); };
cache.begin = () => { if (bridge) bridge.pull(1, p); return {}; };
cache.commit = () => { if (bridge) bridge.push(1, p); return { patch: null, base: 0, rev: 0, strings: {} }; };
cache.end = () => {};
cache.isBusy = () => false;
cache.saveNow = async () => {};

const realtime = require('../../realtime/index');
const cstate = require('../../realtime/cstate');

async function main() {
  const server = http.createServer((q, r) => { r.end('ok'); });
  realtime.attach(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?token=tok`);
  const inbox = [];
  const handle = (m) => { inbox.push(m); if (m.t === 'batch') for (const x of m.l) inbox.push(x); };
  ws.on('message', (d) => handle(JSON.parse(String(d))));
  await new Promise((r) => ws.on('open', r));
  const send = (o) => ws.send(JSON.stringify(o));
  const last = (t) => { for (let i = inbox.length - 1; i >= 0; i--) if (inbox[i].t === t) return inbox[i]; return null; };
  const all = (t) => inbox.filter((m) => m.t === t);
  const waitFor = async (pred, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (pred()) return true; await sleep(20); } return false; };

  console.log('1. Kết nối, chào, vào phòng');
  ok(await waitFor(() => last('hello')), 'nhận hello');
  ok(last('hello').combat === 2, 'server báo combat: 2 (chiến đấu do server tính)');
  send({ t: 'pos', map: 'rung', x: 100, y: 100, f: 1, a: 'idle', r: 1 });
  ok(await waitFor(() => last('mobs')), 'nhận danh sách quái của phòng');
  const mobs = last('mobs').list.filter((m) => !m.def && m.al !== 0);
  const target = last('mobs').list.find((m) => m.hp > 0 && m.id && !G.MONSTERS[m.id].passive && !G.MONSTERS[m.id].boss && !G.MONSTERS[m.id].leader);
  ok(!!target, 'có quái thường để đánh', mobs.length);
  ok(await waitFor(() => last('ps')), 'nhận ps (máu / MP / thể lực thật)');
  const ps0 = last('ps');
  ok(ps0.hp > 0 && ps0.mh === ps0.hp, `máu ban đầu đầy (${ps0.hp}/${ps0.mh})`);

  // Đặt người chơi cạnh quái
  send({ t: 'pos', map: 'rung', x: target.x - 40, y: target.y - 30, f: 1, a: 'idle' });
  await sleep(150);

  console.log('\n2. Đánh thường: swing → hit, sát thương do server tính');
  send({ t: 'hit', u: target.u, d: 999999999 });   // không có swing: bị bỏ qua
  await sleep(100);
  ok(all('mhit').length === 0, 'hit không có swing bị bỏ qua, dù client khai sát thương khổng lồ');
  send({ t: 'swing' });
  await sleep(30);
  send({ t: 'hit', u: target.u, d: 999999999 });
  ok(await waitFor(() => last('mhit')), 'sau swing, hit được nhận và phát mhit');
  const mh = last('mhit');
  ok(mh.d > 0 && mh.d < 100000, `sát thương server tính (${mh.d}), không phải 999999999`);
  ok(mh.hp < target.hp, 'máu quái giảm', `${target.hp} → ${mh.hp}`);
  await sleep(300);
  const ps1 = last('ps');
  ok(ps1.sta < ps0.ms, 'thể lực thật bị trừ do swing', ps1.sta + '/' + ps0.ms);

  console.log('\n3. Dùng kỹ năng: cast → MP / thể lực / hồi chiêu do server giữ');
  const sid = p.skillSlots.find((x) => { const k = G.skillAt(x, 5); return k && k.power && k.type !== 'buff'; });
  const before = last('ps');
  send({ t: 'cast', id: sid });
  ok(await waitFor(() => last('cast_ok')), `cast ${sid} được nhận (cast_ok)`);
  await sleep(300);
  const after = last('ps');
  ok(after.mp < before.mp, 'MP thật bị trừ', `${before.mp} → ${after.mp}`);
  send({ t: 'cast', id: sid });
  ok(await waitFor(() => last('cast_no')), 'cast lại khi chưa hồi chiêu bị từ chối (cast_no)');

  console.log('\n4. Bị quái đánh: server phát hiện va chạm, trừ máu, gửi php');
  // Quái ở gần: chờ quái lao tới (AI do server chạy)
  send({ t: 'pos', map: 'rung', x: target.x + 10, y: target.y - 30, f: -1, a: 'idle' });
  const gotHit = await waitFor(() => last('php'), 12000);
  ok(gotHit, 'quái lao trúng người → server gửi php');
  if (gotHit) {
    const ph = last('php');
    ok(ph.d > 0 && ph.hp < ps0.hp, `sát thương nhận ${ph.d}, máu thật còn ${ph.hp}`);
  }

  console.log('\n5. Chết và hồi sinh');
  const cs = cstate.get(1);
  cs.invulnUntil = 0; cs.hp = 1; cs.lastStandUntil = 0;
  const hpNow = cs.hp;
  void hpNow;
  const ok2 = await waitFor(() => last('pdie'), 12000);
  ok(ok2, 'máu về 0 do quái đánh → server gửi pdie');
  ok(cs.dead === true, 'trạng thái server: đã gục');
  // Hành động `die` chỉ được phép khi đã gục
  const worldActions = require('../../game/actions/world');
  let refused = false;
  const p2 = G.newPlayer('x');
  cs.dead = false;
  try { worldActions.die(p2, {}, [], 1); } catch (e) { refused = /chưa gục/.test(e.message); }
  ok(refused, 'action die bị từ chối khi chưa gục (không còn dịch chuyển miễn phí)');

  ws.close();
  await sleep(100);
  server.close();
  realtime.close();
  console.log(`\n${fails ? '✗' : '✓'} ${checks - fails}/${checks} kiểm tra đạt.`);
  process.exit(fails ? 1 : 0);
}
main().catch((e) => { console.error('Lỗi:', e); process.exit(1); });
