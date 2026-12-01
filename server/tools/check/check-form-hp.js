'use strict';
/* Kiểm tra máu / MP khi bật, tắt, đổi Ấn biến hình đi qua cầu chiến đấu (cstate.bridge): tỉ lệ máu phải được giữ,
 * không được mất thêm khi trần máu giảm lúc hết biến hình.
 *   node server/tools/check/check-form-hp.js */
const G = require('../../../shared');
const cstate = require('../../realtime/cstate');
const game = require('../../game');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name, extra === undefined ? '' : '→ ' + extra); } };
cstate.bind({ send() {}, connOf: () => null, endForm: () => {} });

function mk(tier, hpRatio) {
  const p = G.newPlayer('bh'); p.school = 'kiem_si'; p.level = 60; p.map = 'lang';
  p.quest.step = G.QUESTS.length; p.awakenTier = 5; p.formChoice = 'awaken' + tier;
  const nf = G.calcStats(p, { form: false });
  p.hp = Math.round(nf.maxHp * hpRatio); p.mp = Math.round(nf.maxMp * hpRatio);
  return p;
}
// Một hành động đi qua cầu như server thật: pull → hành động → push
async function act(p, userId, a) { cstate.bridge.pull(userId, p); await game.handle(userId, p, a); cstate.bridge.push(userId, p); }

(async () => {
  let uid = 100;
  for (const tier of [1, 2, 3, 4, 5]) {
    for (const ratio of [0.3, 0.85, 1]) {
      const p = mk(tier, ratio), id = uid++;
      cstate.ensure(id, p);
      const cs = cstate.get(id);
      const before = cs.hp / cs.maxHp, mpBefore = cs.mp / cs.maxMp;
      await act(p, id, { type: 'form_toggle' });
      ok(p.formActive && Math.abs(cs.hp / cs.maxHp - before) < 0.002, `Ấn ${tier}, máu ${Math.round(ratio * 100)}%: bật biến hình giữ tỉ lệ máu`, (cs.hp / cs.maxHp).toFixed(3));
      p.formCdUntil = 0;
      await act(p, id, { type: 'form_toggle' });
      ok(!p.formActive && Math.abs(cs.hp / cs.maxHp - before) < 0.002, `Ấn ${tier}, máu ${Math.round(ratio * 100)}%: TẮT biến hình giữ tỉ lệ máu`, `${(cs.hp / cs.maxHp).toFixed(3)} (trước ${before.toFixed(3)})`);
      ok(Math.abs(cs.mp / cs.maxMp - mpBefore) < 0.002, `Ấn ${tier}, MP ${Math.round(ratio * 100)}%: giữ tỉ lệ MP`, (cs.mp / cs.maxMp).toFixed(3));
    }
  }

  // Bị đánh trong lúc biến hình: máu mất đi vẫn bị trừ, không được hồi lại hay trừ thêm khi tắt
  {
    const p = mk(5, 1), id = uid++;
    cstate.ensure(id, p);
    const cs = cstate.get(id);
    await act(p, id, { type: 'form_toggle' });
    cs.hp -= cs.maxHp * 0.4;                        // quái đánh mất 40% máu tối đa của dạng biến hình
    const ratioBefore = cs.hp / cs.maxHp;
    p.formCdUntil = 0;
    await act(p, id, { type: 'form_toggle' });
    ok(Math.abs(cs.hp / cs.maxHp - ratioBefore) < 0.002, 'bị đánh 40% khi biến hình rồi tắt: vẫn đúng tỉ lệ còn lại', `${(cs.hp / cs.maxHp).toFixed(3)} vs ${ratioBefore.toFixed(3)}`);
  }

  // Quái đánh trúng đúng lúc hành động đang chạy: phần máu mất giữa chừng không bị ghi đè
  {
    const p = mk(3, 1), id = uid++;
    cstate.ensure(id, p);
    const cs = cstate.get(id);
    await act(p, id, { type: 'form_toggle' });
    cstate.bridge.pull(id, p);
    const ratio0 = p.hp / cs.maxHp;
    cs.hp -= 500;                                   // máu thật giảm 500 trong lúc hành động chưa xong
    p.formCdUntil = 0;
    await game.handle(id, p, { type: 'form_toggle' });
    cstate.bridge.push(id, p);
    ok(cs.hp > 0 && cs.hp <= Math.round(cs.maxHp * ratio0) && cs.hp >= Math.round(cs.maxHp * ratio0) - 501, 'máu mất giữa chừng vẫn được trừ, không hồi lại', `${Math.round(cs.hp)} (quy tỉ lệ ${Math.round(cs.maxHp * ratio0)})`);
  }

  // Thuốc hồi máu (p.hp đổi tuyệt đối) vẫn hoạt động như cũ
  {
    const p = mk(1, 0.5), id = uid++;
    cstate.ensure(id, p);
    const cs = cstate.get(id);
    const h0 = cs.hp;
    cstate.bridge.pull(id, p); p.hp += 300; cstate.bridge.push(id, p);
    ok(Math.abs(cs.hp - (h0 + 300)) < 1, 'hồi 300 máu bằng thuốc: cộng đúng 300', `${Math.round(cs.hp - h0)}`);
    cstate.bridge.pull(id, p); p.hp = cs.maxHp + 5000; cstate.bridge.push(id, p);
    ok(cs.hp === cs.maxHp, 'hồi quá đầy vẫn kẹp ở máu tối đa', `${cs.hp}/${cs.maxHp}`);
  }

  console.log(`\n${fail ? '✗ CÓ LỖI' : '✓ Tất cả đạt'}: ${pass} đạt, ${fail} hỏng`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
