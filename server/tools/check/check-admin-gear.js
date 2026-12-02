'use strict';
/* Kiểm tra thông số trang bị tùy chỉnh khi admin tặng đồ (server/game/core/gearspec.js + rewards.js). */
const G = require('../../../shared');
const { cleanGearSpec } = require('../../game/core/gearspec');
const rewards = require('../../game/core/rewards');

let pass = 0, failed = 0;
function ok(cond, name, extra) {
  if (cond) pass++; else failed++;
  console.log(`  ${cond ? '✓' : '✗'} ${name}${extra !== undefined ? ' — ' + extra : ''}`);
}
const throws = (fn, name) => { try { fn(); ok(false, name, 'không bị từ chối'); } catch (e) { ok(true, name, e.message); } };

const ID = 'kiem_bang_long', def = G.ITEMS[ID];
const give = (q, plus, raw, n = 1) => {
  const spec = cleanGearSpec(ID, q, raw);
  const p = { bag: [], nextUid: 1, bagExpand: 0 };
  rewards.applyRewards(p, { r: {}, items: [[ID, n, q, plus, spec]], newMounts: [] }, [], 'admin:test');
  return p.bag;
};

console.log('Tặng đồ tùy chỉnh');
const full = { roll: 120, aff: [['atk', 100], ['hp', 100], ['crit', 100], ['def', 100]], seal: true, socket: 'st1', dur: 50, nhiem: 2 };
const bag = give(4, 7, full, 2);
const a = bag[0];
ok(bag.length === 2, 'tặng 2 món', bag.length);
ok(a.q === 4 && a.plus === 7 && a.roll === 1.2, 'phẩm chất, cường hóa, chỉ số chính đúng', `${a.q} +${a.plus} ${a.roll}`);
ok(G.perfection(a) === 100, 'độ hoàn hảo 100%', G.perfection(a));
ok(a.aff.length === 4 && a.aff[0][1] === G.affixValue(def, 'atk', 1), 'dòng phụ đúng giá trị cao nhất', JSON.stringify(a.aff));
ok(a.seal === true && a.socketSkill === 'st1' && a.nhiem === 2, 'khắc ấn, khảm, nhiễm đúng');
ok(G.durPct(a) === 50, 'độ bền 50%', G.durPct(a));
ok(bag[0].aff !== bag[1].aff && bag[0].uid !== bag[1].uid, 'hai món tách biệt');

const half = give(4, 0, { roll: 100, aff: [['atk', 50]] })[0];
ok(G.perfection(half) === 50 && !half.seal && half.dur === undefined, 'đồ 50%, không khắc ấn, đầy độ bền', G.perfection(half));
ok(give(4, 0, { aff: [] })[0].aff.length === 0, 'chọn không dòng phụ');
const sealed = give(4, 0, { seal: true })[0];
ok(sealed.seal && sealed.aff.length === 4, 'khắc ấn mà không chọn dòng: tự gieo đủ 4 dòng', sealed.aff.length);
const plain = give(3, 2, null)[0];
ok(plain.q === 3 && plain.plus === 2 && !plain.seal, 'không có spec: như cũ');

console.log('Từ chối giá trị sai');
throws(() => cleanGearSpec(ID, 4, { roll: 121 }), 'chỉ số chính quá 120');
throws(() => cleanGearSpec(ID, 4, { aff: [['atk', 101]] }), 'độ tốt quá 100');
throws(() => cleanGearSpec(ID, 4, { aff: [['atk', 1], ['atk', 2]] }), 'dòng phụ trùng');
throws(() => cleanGearSpec(ID, 4, { aff: [['xyz', 1]] }), 'dòng phụ lạ');
throws(() => cleanGearSpec(ID, 4, { aff: [['atk', 1], ['hp', 1], ['def', 1], ['mp', 1], ['crit', 1]] }), 'quá 4 dòng');
throws(() => cleanGearSpec(ID, 0, { roll: 100 }), 'chưa chọn phẩm chất');
throws(() => cleanGearSpec(ID, 1, { seal: true }), 'khắc ấn đồ Thường');
throws(() => cleanGearSpec(ID, 1, { socket: 'st1' }), 'khảm đồ Thường');
throws(() => cleanGearSpec(ID, 4, { socket: 'khong_co' }), 'kỹ năng lạ');
throws(() => cleanGearSpec(ID, 4, { nhiem: 4 }), 'nhiễm quá bậc');

console.log(`\n${failed ? '✗' : '✓'} ${pass} đạt, ${failed} hỏng.`);
process.exit(failed ? 1 : 0);
