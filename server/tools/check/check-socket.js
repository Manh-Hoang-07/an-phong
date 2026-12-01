'use strict';
/* Kiểm tra khảm kỹ năng vào trang bị (Thợ rèn): điều kiện, phí, tháo, món độc nhất, ô V.
 *   node server/tools/check/check-socket.js */
const G = require('../../../shared');
const game = require('../../game');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name, extra === undefined ? '' : '→ ' + extra); } };
const act = async (p, a) => { try { await game.handle(1, p, a); return { ok: true }; } catch (e) { return { ok: false, msg: e.message }; } };

function mk() {
  const p = G.newPlayer('khảm');
  p.school = 'phap_su'; p.level = 80; p.map = 'lang'; p.gold = 1e8;
  p.quest.step = G.QUESTS.length;
  p.bag = []; p.skills = {}; p.nextUid = p.nextUid || 1;
  return p;
}
const addStack = (p, id, n) => { const e = p.bag.find(x => x.id === id); if (e) e.qty += n; else p.bag.push({ uid: p.nextUid++, id, qty: n, plus: 0 }); };
const addGear = (p, id, q) => { const inst = G.makeInst(id, { q }); inst.uid = p.nextUid++; p.bag.push(inst); return inst; };
const stones = (p) => G.stoneTotal(p);

(async () => {
  const hat = Object.keys(G.ITEMS).find(id => { const d = G.ITEMS[id]; return d.slot === 'mu' && !d.desc && !d.grantsSkill && !d.special; });
  const ao = Object.keys(G.ITEMS).find(id => { const d = G.ITEMS[id]; return d.slot === 'ao' && !d.desc && !d.grantsSkill && !d.special; });

  console.log('1. Món độc nhất mang sẵn kỹ năng');
  for (const id of Object.keys(G.ITEMS).filter(i => G.ITEMS[i].grantsSkill)) {
    const inst = G.makeInst(id, { q: 4 });
    ok(inst.socketSkill === G.ITEMS[id].grantsSkill, id + ' tạo mới đã có socketSkill', inst.socketSkill);
    ok(!!G.unsocketBlock(inst), id + ' không tháo được');
  }
  const old = { id: 'thuong_bang_suong', q: 4, roll: 1, aff: [], plus: 0 };
  G.normalizeInst(old); ok(old.socketSkill === 'tn3', 'đồ cũ chưa có socketSkill được bù khi chuẩn hóa');
  ok(G.gearSkill({ equip: { weapon: { id: 'thuong_bang_suong', q: 4 } }, level: 40 }).id === 'tn3', 'gearSkill vẫn đọc grantsSkill khi chưa chuẩn hóa');

  console.log('\n2. Khảm kỹ năng khác class');
  const p = mk();
  const piece = addGear(p, hat, 3);
  addStack(p, 'da_cuong_hoa', 50);
  addStack(p, 'sach_kn_hl1', 2);          // Tiễn Xuyên Phá: kỹ năng của Cung Thủ, người chơi là Pháp Sư
  const goldBefore = p.gold, stonesBefore = stones(p);
  const cost = G.socketCost(piece);
  let r = await act(p, { type: 'socket', uid: piece.uid, skill: 'hl1' });
  ok(r.ok, 'khảm skill khác class (không cần đã học)', r.msg);
  ok(piece.socketSkill === 'hl1', 'socketSkill được ghi trên món');
  ok(p.gold === goldBefore - cost.gold && stones(p) === stonesBefore - cost.stones, 'trừ đúng xu và đá', `${goldBefore - p.gold}/${stonesBefore - stones(p)} vs ${cost.gold}/${cost.stones}`);
  ok((p.bag.find(e => e.id === 'sach_kn_hl1') || {}).qty === 1, 'tiêu đúng 1 sách');
  ok(!G.skillLevel(p, 'hl1'), 'không tính là đã học (không chiếm ô học)');
  p.equip.mu = p.bag.splice(p.bag.indexOf(piece), 1)[0];
  const gs = G.gearSkill(p);
  ok(gs && gs.id === 'hl1' && gs.level === G.gearSkillLevel(p), 'mặc vào: ô V có kỹ năng, cấp theo cấp nhân vật', JSON.stringify(gs));
  ok(G.skillLevelOf(p, 'hl1') === gs.level, 'skillLevelOf trả cấp mượn');

  console.log('\n3. Từ chối đúng');
  const p2 = mk(); addStack(p2, 'da_cuong_hoa', 50); addStack(p2, 'sach_kn_hl1', 1);
  const common = addGear(p2, ao, 1);
  r = await act(p2, { type: 'socket', uid: common.uid, skill: 'hl1' }); ok(!r.ok && /Tốt/.test(r.msg), 'đồ Thường bị từ chối', r.msg);
  const good = addGear(p2, ao, 2);
  r = await act(p2, { type: 'socket', uid: good.uid, skill: 'hl8' }); ok(!r.ok && /Cần 1/.test(r.msg), 'thiếu sách bị từ chối', r.msg);
  const ult = Object.keys(G.SKILLS).find(id => G.SKILLS[id].ult && !G.SKILLS[id].superUlt);
  addStack(p2, G.ultBookId(ult), 1);
  r = await act(p2, { type: 'socket', uid: good.uid, skill: ult }); ok(!r.ok && /thường/.test(r.msg), 'tuyệt kỹ bị từ chối', r.msg);
  r = await act(p2, { type: 'socket', uid: good.uid, skill: 'khong_co' }); ok(!r.ok, 'kỹ năng không tồn tại bị từ chối', r.msg);
  p2.gold = 0;
  r = await act(p2, { type: 'socket', uid: good.uid, skill: 'hl1' }); ok(!r.ok && /xu/.test(r.msg), 'thiếu xu bị từ chối', r.msg);
  ok(!good.socketSkill && (p2.bag.find(e => e.id === 'sach_kn_hl1') || {}).qty === 1, 'bị từ chối thì không mất sách, không khảm');
  p2.gold = 1e8; p2.bag = p2.bag.filter(e => e.id !== 'da_cuong_hoa');
  r = await act(p2, { type: 'socket', uid: good.uid, skill: 'hl1' }); ok(!r.ok && /Đá/.test(r.msg), 'thiếu đá bị từ chối', r.msg);
  addStack(p2, 'da_cuong_hoa', 50);
  p2.map = 'chan_nui';
  r = await act(p2, { type: 'socket', uid: good.uid, skill: 'hl1' }); ok(!r.ok && /Thợ rèn/.test(r.msg), 'xa Thợ rèn bị từ chối', r.msg);
  p2.map = 'lang';
  r = await act(p2, { type: 'socket', uid: good.uid, skill: 'hl1' }); ok(r.ok, 'đủ điều kiện thì khảm được', r.msg);
  addStack(p2, 'sach_kn_hl1', 1);
  r = await act(p2, { type: 'socket', uid: good.uid, skill: 'hl1' }); ok(!r.ok && /tháo/.test(r.msg), 'đã khảm thì phải tháo trước', r.msg);

  console.log('\n4. Tháo');
  const unCost = G.unsocketCost(good);
  const g0 = p2.gold, s0 = stones(p2), b0 = (p2.bag.find(e => e.id === 'sach_kn_hl1') || {}).qty;
  r = await act(p2, { type: 'unsocket', uid: good.uid });
  ok(r.ok && !good.socketSkill, 'tháo được', r.msg);
  ok(p2.gold === g0 - unCost.gold && stones(p2) === s0 - unCost.stones, 'trừ đúng phí tháo');
  ok((p2.bag.find(e => e.id === 'sach_kn_hl1') || {}).qty === b0, 'không hoàn sách');
  r = await act(p2, { type: 'unsocket', uid: good.uid }); ok(!r.ok, 'tháo món chưa khảm bị từ chối', r.msg);
  const uniq = addGear(p2, 'thuong_bang_suong', 4);
  r = await act(p2, { type: 'unsocket', uid: uniq.uid }); ok(!r.ok && /gắn liền/.test(r.msg), 'món độc nhất không tháo được', r.msg);

  console.log('\n5. Ô V');
  const p3 = mk();
  const a1 = G.makeInst(ao, { q: 3 }); a1.socketSkill = 'hl1';
  const h1 = G.makeInst(hat, { q: 3 }); h1.socketSkill = 'st1';
  p3.equip.ao = a1; p3.equip.mu = h1;
  const order = G.SLOTS.indexOf('mu') < G.SLOTS.indexOf('ao') ? 'st1' : 'hl1';
  ok(G.gearSkill(p3).id === order, 'nhiều món khảm: chỉ món đầu theo thứ tự ô có tác dụng', G.gearSkill(p3).id);
  const first = order === 'st1' ? h1 : a1;
  first.dur = 0;
  ok(!G.isBroken(first) || G.gearSkill(p3).id !== order, 'món hỏng không cho kỹ năng (nếu đã hỏng)');
  p3.equip.mu = null; p3.equip.ao = null;
  ok(G.gearSkill(p3) === null, 'tháo đồ ra thì mất ô V');

  console.log(`\n${fail ? '✗ CÓ LỖI' : '✓ Tất cả đạt'}: ${pass} đạt, ${fail} hỏng`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
