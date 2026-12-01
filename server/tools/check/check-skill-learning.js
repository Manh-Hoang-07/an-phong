'use strict';
/* Kiểm tra luật học kỹ năng: giới hạn số kỹ năng, sách mở rộng ô, quà chọn class, nhiệm vụ học kỹ năng ở Sư phụ,
 * sách không còn bán ở tiệm.
 *   node server/tools/check/check-skill-learning.js */
const G = require('../../../shared');
const game = require('../../game');
const { setSchool } = require('../../game/core/progress');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name, extra === undefined ? '' : '→ ' + extra); } };
const act = async (p, a) => { try { await game.handle(1, p, a); return { ok: true }; } catch (e) { return { ok: false, msg: e.message }; } };
const qStep = (id) => G.QUESTS.findIndex(q => q.id === id);

function mk(school, level) {
  const p = G.newPlayer('kiem-tra');
  p.school = school; p.level = level; p.gold = 5e7; p.map = 'lang';
  p.quest.step = qStep('q7');       // đã qua q6 (chọn class), đang ở Tân Đô I
  p.bag = []; p.skills = {}; p.skillSlots = p.skillSlots || [];
  p.skillExpand = { normal: 0, ult: 0 };
  return p;
}
const addBook = (p, id, n = 1) => p.bag.push({ uid: p.nextUid++, id, qty: n, plus: 0 });
const normals = (school) => Object.keys(G.SKILLS).filter(id => { const s = G.SKILLS[id]; return !s.ult && !s.superUlt && (s.evolutionKey ? s.evolutionKey === school : s.school === school); })
  .sort((a, b) => G.SKILLS[a].level - G.SKILLS[b].level);

(async () => {
  console.log('1. Giới hạn số kỹ năng');
  ok(G.skillCap({ skillExpand: { normal: 0, ult: 0 } }, false) === 5, 'thường gốc = 5');
  ok(G.skillCap({ skillExpand: { normal: 0, ult: 0 } }, true) === 2, 'tuyệt kỹ gốc = 2');
  ok(G.skillCap({ skillExpand: { normal: 9, ult: 9 } }, false) === 7, 'thường mở rộng tối đa = 7');
  ok(G.skillCap({ skillExpand: { normal: 9, ult: 9 } }, true) === 3, 'tuyệt kỹ mở rộng tối đa = 3');

  const p = mk('phap_su', 60);
  const list = normals('phap_su');
  for (let i = 0; i < 5; i++) addBook(p, G.skillBookId(list[i]));
  for (let i = 0; i < 5; i++) { const r = await act(p, { type: 'use', item: G.skillBookId(list[i]) }); ok(r.ok, 'đọc sách thường thứ ' + (i + 1), r.msg); }
  addBook(p, G.skillBookId(list[5]));
  let r = await act(p, { type: 'use', item: G.skillBookId(list[5]) });
  ok(!r.ok && /hết ô/.test(r.msg || ''), 'sách thường thứ 6 bị từ chối khi chưa mở rộng', r.msg);
  ok(p.bag.some(e => e.id === G.skillBookId(list[5])), 'sách bị từ chối vẫn còn trong túi');
  addBook(p, 'sach_mo_rong_thuong', 3);
  r = await act(p, { type: 'use', item: 'sach_mo_rong_thuong' }); ok(r.ok && p.skillExpand.normal === 1, 'sách mở rộng lần 1 chạy', r.msg);
  r = await act(p, { type: 'use', item: G.skillBookId(list[5]) }); ok(r.ok, 'sau mở rộng đọc được sách thứ 6', r.msg);
  r = await act(p, { type: 'use', item: 'sach_mo_rong_thuong' }); ok(r.ok && p.skillExpand.normal === 2, 'sách mở rộng lần 2 chạy', r.msg);
  r = await act(p, { type: 'use', item: 'sach_mo_rong_thuong' });
  ok(!r.ok && p.skillExpand.normal === 2, 'sách mở rộng lần 3 bị chặn', r.msg);
  ok((p.bag.find(e => e.id === 'sach_mo_rong_thuong') || {}).qty === 1, 'sách mở rộng bị chặn không bị tiêu');

  console.log('\n2. Tuyệt kỹ tối đa 3');
  const ults = Object.keys(G.SKILLS).filter(id => { const s = G.SKILLS[id]; return s.ult && !s.superUlt && G.ITEMS[G.ultBookId(id)] && G.ultFits(p, s); });
  ok(ults.length >= 4, 'có đủ tuyệt kỹ hợp class để thử', ults.length);
  p.skills = {}; p.skillExpand = { normal: 0, ult: 0 };
  for (const id of ults.slice(0, 4)) addBook(p, G.ultBookId(id));
  r = await act(p, { type: 'use', item: G.ultBookId(ults[0]) }); ok(r.ok, 'tuyệt kỹ 1', r.msg);
  r = await act(p, { type: 'use', item: G.ultBookId(ults[1]) }); ok(r.ok, 'tuyệt kỹ 2', r.msg);
  r = await act(p, { type: 'use', item: G.ultBookId(ults[2]) }); ok(!r.ok, 'tuyệt kỹ 3 bị từ chối khi chưa mở rộng', r.msg);
  addBook(p, 'sach_mo_rong_tuyet_ky', 2);
  r = await act(p, { type: 'use', item: 'sach_mo_rong_tuyet_ky' }); ok(r.ok && p.skillExpand.ult === 1, 'mở rộng tuyệt kỹ lần 1', r.msg);
  r = await act(p, { type: 'use', item: G.ultBookId(ults[2]) }); ok(r.ok, 'tuyệt kỹ 3 học được sau mở rộng', r.msg);
  r = await act(p, { type: 'use', item: 'sach_mo_rong_tuyet_ky' }); ok(!r.ok && p.skillExpand.ult === 1, 'mở rộng tuyệt kỹ lần 2 bị chặn', r.msg);
  r = await act(p, { type: 'use', item: G.ultBookId(ults[3]) }); ok(!r.ok, 'tuyệt kỹ 4 bị từ chối', r.msg);

  console.log('\n3. Quà chọn class');
  const q = G.newPlayer('qua'); q.level = 5; q.bag = []; q.skills = {};
  const ev = []; setSchool(q, 'kiem_si', ev);
  const given = q.bag.filter(e => G.ITEMS[e.id].kind === 'skill_book');
  ok(given.length === 1, 'tặng đúng 1 sách kỹ năng', given.map(e => e.id).join(','));
  const weakest = normals('kiem_si')[0];
  ok(given[0] && given[0].id === G.skillBookId(weakest), 'là kỹ năng yếu nhất của class', given[0] && given[0].id);
  ok(q.side.done.includes('sk-' + weakest), 'đã đánh dấu nhiệm vụ học kỹ năng đó là xong');

  console.log('\n4. Nhiệm vụ học kỹ năng ở Sư phụ');
  const t = mk('phap_su', 12);
  const avail = G.SIDE_QUESTS.filter(x => x.skill && G.sideAvailable(t, x.id)).map(x => x.skill);
  ok(avail.length > 0 && avail.every(id => G.SKILLS[id].level <= 12), 'chỉ hiện kỹ năng đủ cấp', avail.join(','));
  ok(avail.every(id => G.availableSkills(t).includes(id)), 'chỉ hiện kỹ năng của class mình');
  ok(!avail.includes('hl1') && !avail.includes('pa1'), 'không hiện kỹ năng class khác');
  const sq = G.sideById('sk-tn1');
  ok(!!sq && sq.fee > 0 && sq.npc === 'su_pho', 'nhiệm vụ sk-tn1 có phí và giao bởi su_pho');
  ok(G.npcHere(t, 'lang', 'su_pho'), 'Sư phụ kỹ năng đứng ở Tân Đô I');
  for (const m of Object.keys(G.MAPS)) if (G.MAPS[m].village) ok(G.npcHere(t, m, 'su_pho'), 'Sư phụ có ở ' + m);
  t.gold = 10;
  r = await act(t, { type: 'side_accept', id: 'sk-tn1' }); ok(!r.ok && t.gold === 10 && !t.side.active['sk-tn1'], 'thiếu xu: từ chối, không trừ', r.msg);
  t.gold = sq.fee + 777;
  r = await act(t, { type: 'side_accept', id: 'sk-tn1' }); ok(r.ok && t.gold === 777 && t.side.active['sk-tn1'], 'đủ xu: trừ đúng học phí và nhận', r.msg);
  r = await act(t, { type: 'side_complete', id: 'sk-tn1' }); ok(!r.ok, 'chưa hạ đủ quái thì chưa trả được', r.msg);
  const [mon, need] = Object.entries(sq.obj.kill)[0];
  t.side.active['sk-tn1'].progress = { kill: { [mon]: need } };
  r = await act(t, { type: 'side_complete', id: 'sk-tn1' });
  ok(r.ok && t.bag.some(e => e.id === 'sach_kn_tn1'), 'trả nhiệm vụ nhận được sách', r.msg);
  ok(!G.sideAvailable(t, 'sk-tn1'), 'làm xong rồi không hiện lại (dù chưa đọc sách)');
  ok(!G.skillLevel(t, 'tn1'), 'chưa tự học: phải đọc sách');
  r = await act(t, { type: 'use', item: 'sach_kn_tn1' }); ok(r.ok && G.skillLevel(t, 'tn1') === 1, 'đọc sách thì học được', r.msg);
  const full = mk('phap_su', 30);
  for (const id of normals('phap_su').slice(0, 5)) full.skills[id] = 1;
  ok(G.SIDE_QUESTS.some(x => x.skill && G.sideAvailable(full, x.id)), 'đầy ô học vẫn thấy nhiệm vụ (sách để bán / đổi)');
  const pre = mk('phap_su', 12); pre.quest.step = qStep('q5');
  ok(!G.SIDE_QUESTS.some(x => x.skill && G.sideAvailable(pre, x.id)), 'chưa qua q6 (chưa có class) thì không hiện');

  console.log('\n5. Tiệm không còn bán sách kỹ năng thường');
  for (const id of ['tap_hoa', 'tap_hoa_3', 'tap_hoa_7']) {
    const sp = mk('phap_su', 60);
    const items = G.shopItems(sp, id);
    ok(!items.some(x => G.ITEMS[x].kind === 'skill_book'), id + ' không bán sách kỹ năng thường');
  }
  ok(!!G.ITEMS.sach_kn_tn1 && G.ITEMS.sach_kn_tn1.kind === 'skill_book', 'sách vẫn là vật phẩm bình thường (giao dịch được)');
  ok(G.ITEMS.sach_mo_rong_thuong.priceNgoc > 0, 'sách mở rộng vẫn bán ở Lầu Trân Bảo');

  console.log(`\n${fail ? '✗ CÓ LỖI' : '✓ Tất cả đạt'}: ${pass} đạt, ${fail} hỏng`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
