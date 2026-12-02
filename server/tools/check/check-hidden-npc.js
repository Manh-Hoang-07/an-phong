'use strict';
/* Kiểm tra Người Gác Màn: chuỗi chăm chỉ liên tiếp, điều kiện được giới thiệu, mở khóa, người chơi cũ.
 *   node server/tools/check/check-hidden-npc.js */
const G = require('../../../shared');
const game = require('../../game');
const sections = require('../../storage/sections');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name, extra === undefined ? '' : '→ ' + extra); } };
let lastEv = [];
const act = async (p, a) => { try { lastEv = await game.handle(1, p, a); return { ok: true }; } catch (e) { return { ok: false, msg: e.message }; } };
const said = (re) => lastEv.some(e => e.t === 'msg' && re.test(e.text));
const qStep = (id) => G.QUESTS.findIndex(q => q.id === id);
const DAY = 86400000;
const at = (iso) => Date.parse(iso + 'T05:00:00Z');   // 12 giờ trưa giờ Việt Nam

function mk() {
  const p = G.newPlayer('kiem-tra');
  p.school = 'phap_su'; p.level = 20; p.rank = 'A'; p.map = 'lang'; p.bag = [];
  p.quest.step = qStep('c2q12') + 1;
  p.side.done = [];
  p.diligence = { day: { last: null, streak: 30, done: true }, week: { last: null, streak: 4, done: true } };
  return p;
}
// Làm đủ 3 nhiệm vụ ngày của bảng làng hiện tại
function finishBoard(p) { const b = p.dailyByMap[p.map]; for (const d of b.list) d.claimed = true; b.bonus = false; }

(async () => {
  console.log('1. Chuỗi ngày liên tiếp');
  const s = G.newPlayer('chuoi');
  const t0 = at('2026-03-01');
  for (let i = 0; i < 29; i++) G.streakRecord(s, 'day', t0 + i * DAY);
  ok(G.streakState(s, 'day', t0 + 28 * DAY).streak === 29 && !s.diligence.day.done, '29 ngày liền: 29, chưa đạt');
  ok(G.streakRecord(s, 'day', t0 + 28 * DAY) === null && s.diligence.day.streak === 29, 'cùng một ngày chỉ tính một lần');
  ok(G.streakState(s, 'day', t0 + 29 * DAY).streak === 29, 'sang ngày mới chưa làm: chuỗi vẫn còn');
  ok(G.streakState(s, 'day', t0 + 30 * DAY).streak === 0, 'bỏ trọn một ngày: chuỗi về 0');
  const broken = JSON.parse(JSON.stringify(s));
  G.streakRecord(broken, 'day', t0 + 30 * DAY);
  ok(broken.diligence.day.streak === 1 && !broken.diligence.day.done, 'đứt rồi làm lại: đếm từ 1');
  const r30 = G.streakRecord(s, 'day', t0 + 29 * DAY);
  ok(r30.justDone && s.diligence.day.done, 'ngày thứ 30 liền: đạt');
  G.streakRecord(s, 'day', t0 + 90 * DAY);
  ok(s.diligence.day.done && s.diligence.day.streak === 1, 'đã đạt thì giữ, kể cả sau khi đứt chuỗi');
  const mid = G.newPlayer('nua-dem');
  G.streakRecord(mid, 'day', Date.parse('2026-03-01T16:59:00Z'));   // 23:59 ngày 1 giờ Việt Nam
  G.streakRecord(mid, 'day', Date.parse('2026-03-01T17:01:00Z'));   // 00:01 ngày 2
  ok(mid.diligence.day.streak === 2, 'ngày đổi lúc 0 giờ Việt Nam');

  console.log('\n2. Chuỗi tuần liên tiếp (qua năm mới)');
  const w = G.newPlayer('tuan');
  const w0 = at('2026-12-16');
  for (let i = 0; i < 4; i++) G.streakRecord(w, 'week', w0 + i * 7 * DAY);
  ok(w.diligence.week.streak === 4 && w.diligence.week.done, '4 tuần liền qua năm mới: đạt', JSON.stringify(w.diligence.week));
  const gap = G.newPlayer('ho');
  G.streakRecord(gap, 'week', w0); G.streakRecord(gap, 'week', w0 + 14 * DAY);
  ok(gap.diligence.week.streak === 1, 'bỏ một tuần: đếm từ 1');

  console.log('\n3. Cộng chuỗi qua hành động thật');
  const a = mk(); a.diligence = {};
  await act(a, { type: 'talk', npc: 'bang_nv' });
  ok(!!a.dailyByMap.lang && a.dailyByMap.lang.list.length === 3, 'có bảng ngày ở Tân Đô I');
  let r = await act(a, { type: 'daily_bonus' });
  ok(!r.ok && !a.diligence.day, 'chưa xong 3 nhiệm vụ thì không tính ngày', r.msg);
  finishBoard(a);
  r = await act(a, { type: 'daily_bonus' });
  ok(r.ok && a.diligence.day.streak === 1 && said(/1\/30 ngày/), 'nhận thưởng thêm: tính 1 ngày', r.msg);
  const wk = a.weeklyByMap.lang; wk.kills = G.WEEKLY_KILLS; wk.bosses = G.WEEKLY_BOSSES;
  r = await act(a, { type: 'weekly_claim', kind: 'kills' });
  ok(r.ok && !a.diligence.week, 'mới nhận một thưởng tuần: chưa tính tuần', r.msg);
  r = await act(a, { type: 'weekly_claim', kind: 'bosses' });
  ok(r.ok && a.diligence.week && a.diligence.week.streak === 1, 'nhận đủ hai thưởng: tính 1 tuần', r.msg);

  console.log('\n4. Điều kiện được giới thiệu');
  ok(G.sideAvailable(mk(), 'bm-1'), 'đủ mọi điều kiện: nhận được bm-1');
  const missing = {
    'cấp 19': (p) => { p.level = 19; },
    'hạng B': (p) => { p.rank = 'B'; },
    'chưa xong chương 2': (p) => { p.quest.step = qStep('c2q12'); },
    'chưa đủ ngày': (p) => { p.diligence.day = { streak: 29, done: false }; },
    'chưa đủ tuần': (p) => { p.diligence.week = { streak: 3, done: false }; },
  };
  for (const [name, mod] of Object.entries(missing)) {
    const p = mk(); mod(p);
    r = await act(p, { type: 'side_accept', id: 'bm-1' });
    ok(!r.ok && !p.side.active['bm-1'], name + ': bị từ chối', r.msg);
    ok(G.sideGateLines(p, G.sideById('bm-1')).filter(l => !l[1]).length === 1, name + ': danh sách chỉ ra đúng một mục thiếu');
  }
  const n = mk(); await act(n, { type: 'talk', npc: 'lao_su' });
  ok(said(/Lữ khách/), 'đủ điều kiện thì được báo');
  await act(n, { type: 'talk', npc: 'lao_su' });
  ok(!said(/Lữ khách/), 'chỉ báo một lần');

  console.log('\n5. Chuỗi giới thiệu tới lúc mở khóa');
  const p = mk();
  ok(!G.npcHere(p, 'lang', 'npc_an'), 'chưa được giới thiệu: không thấy Người Gác Màn');
  ok(!G.mapList(p).find(m => m.id === 'lang').npcs.includes('Người Gác Màn'), 'bảng bản đồ cũng không lộ tên');
  r = await act(p, { type: 'hidden_chat', text: 'npc an' }); ok(!r.ok, 'mật hiệu không còn tác dụng', r.msg);
  r = await act(p, { type: 'advancement_accept', milestone: 'awaken1' }); ok(!r.ok && !p.advancement.quest, 'chưa mở: không nhận được thử thách Ấn', r.msg);
  r = await act(p, { type: 'side_accept', id: 'bm-1' }); ok(r.ok, 'nhận bm-1', r.msg);
  r = await act(p, { type: 'side_complete', id: 'bm-1' }); ok(!r.ok, 'chưa hạ trùm thì chưa trả được', r.msg);
  p.side.active['bm-1'].progress = { kill: { thach_quy: 15, thuy_xa_vuong: 15 } };
  r = await act(p, { type: 'side_complete', id: 'bm-1' }); ok(r.ok, 'trả bm-1', r.msg);
  r = await act(p, { type: 'side_accept', id: 'bm-2' }); ok(r.ok, 'nhận bm-2', r.msg);
  ok(G.npcHere(p, 'lang', 'npc_an'), 'đang đi gặp: Người Gác Màn hiện ra');
  r = await act(p, { type: 'advancement_accept', milestone: 'awaken1' }); ok(!r.ok, 'chưa trả bm-2: vẫn chưa nhận được thử thách', r.msg);
  r = await act(p, { type: 'side_complete', id: 'bm-2' }); ok(!r.ok, 'chưa gặp thì chưa trả được', r.msg);
  r = await act(p, { type: 'talk', npc: 'npc_an' }); ok(r.ok && G.sideReady(p, 'bm-2'), 'nói chuyện với Người Gác Màn', r.msg);
  r = await act(p, { type: 'side_complete', id: 'bm-2' });
  ok(r.ok && G.hiddenNpcUnlocked(p) && p.titles.includes('Người Thấy Sau Màn'), 'trả bm-2: mở vĩnh viễn, có danh hiệu', r.msg);
  ok(G.npcHere(p, 'lang', 'npc_an'), 'sau khi mở vẫn đứng ở Tân Đô I');
  r = await act(p, { type: 'advancement_accept', milestone: 'awaken1' }); ok(r.ok && p.advancement.quest, 'nhận được thử thách Ấn I', r.msg);
  p.map = 'rung';
  r = await act(p, { type: 'advancement_complete' }); ok(!r.ok, 'ngoài Tân Đô I thì không trả được', r.msg);

  console.log('\n6. Người chơi cũ');
  const old = (mod) => { const x = mk(); x.diligence = undefined; mod(x); return game.migrate(JSON.parse(JSON.stringify(x))); };
  ok(!G.hiddenNpcUnlocked(old(() => {})), 'chưa từng dùng NPC ẩn: phải làm chuỗi');
  ok(G.hiddenNpcUnlocked(old((x) => { x.advancement.quest = { id: 'awaken1', progress: 3, need: 20 }; })), 'đang làm thử thách: mở sẵn');
  ok(G.hiddenNpcUnlocked(old((x) => { x.advancement.done = { evolution: true }; })), 'đã xong thử thách: mở sẵn');
  ok(G.hiddenNpcUnlocked(old((x) => { x.awakenTier = 1; })), 'đã có Ấn: mở sẵn');
  ok(G.hiddenNpcUnlocked(old((x) => { x.school = 'dai_phap_su'; })), 'đã chuyển chức: mở sẵn');
  ok(G.hiddenNpcUnlocked(old((x) => { x.school = 'toan_nang'; })), 'đang là Toàn Năng: mở sẵn');
  ok(!G.sideAvailable(old((x) => { x.awakenTier = 1; }), 'bm-1'), 'người đã mở không thấy chuỗi giới thiệu nữa');
  const saved = sections.assemble(sections.split(mk()));
  ok(saved.diligence.day.done && sections.SECTION_KEYS.world.includes('diligence'), 'chuỗi chăm chỉ được lưu cùng nhân vật');
  const end = mk(); end.quest.step = G.QUESTS.length;
  ok(G.npcHere(end, 'lang', 'lu_khach'), 'xong cốt truyện Lữ khách vẫn ở Tân Đô I');

  console.log(`\n${fail ? '✗ CÓ LỖI' : '✓ Tất cả đạt'}: ${pass} đạt, ${fail} hỏng`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
