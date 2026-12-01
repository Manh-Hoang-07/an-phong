'use strict';
/* Kiểm tra cách kiếm Linh Ngọc trong game: mốc cốt truyện (một lần) và nhiệm vụ tuần (theo độ khó của làng).
 *   node server/tools/check/check-linh-ngoc.js */
const G = require('../../../shared');
const game = require('../../game');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name, extra === undefined ? '' : '→ ' + extra); } };
const act = async (p, a) => { try { await game.handle(1, p, a); return { ok: true }; } catch (e) { return { ok: false, msg: e.message }; } };

function mk(level) {
  const p = G.newPlayer('ngọc');
  p.school = 'kiem_si'; p.level = level; p.gold = 1e8; p.bag = [];
  return p;
}

(async () => {
  console.log('1. Bảng mốc');
  const total = Object.values(G.NGOC_MILESTONES).reduce((a, b) => a + b, 0);
  ok(total === 185, 'tổng mốc cốt truyện = 185', total);
  ok(Object.keys(G.NGOC_MILESTONES).every(id => G.QUESTS.some(q => q.id === id && q.reward.linhNgoc === G.NGOC_MILESTONES[id])), 'mọi mốc gắn vào phần thưởng nhiệm vụ để hiện trên giao diện');

  console.log('\n2. Hoàn thành nhiệm vụ mốc');
  const p = mk(10);
  const qi = G.QUESTS.findIndex(q => q.id === 'q9'), q = G.QUESTS[qi];
  p.quest = { step: qi, state: 'active', progress: { kill: { thach_quy: 1 } }, map: null, ver: G.QUEST_VERSION };
  const mapOf = Object.keys(G.MAPS).find(m => G.npcHere(p, m, q.npc));
  p.map = mapOf; p.quest.map = mapOf;
  const before = p.linhNgoc || 0;
  let r = await act(p, { type: 'quest_complete' });
  ok(r.ok, 'trả nhiệm vụ q9', r.msg);
  ok(p.linhNgoc === before + 5, 'nhận 5 Linh Ngọc', p.linhNgoc);
  ok(p.ngocMilestones.includes('q9') && p.ngocLog.some(x => x.src === 'quest:q9' && x.n === 5), 'ghi nhận mốc và log nguồn quest:q9');

  console.log('\n3. Người chơi cũ được bù một lần');
  const old = mk(100);
  old.quest.step = G.QUESTS.findIndex(x => x.id === 'c6q9');     // đã qua c6q8, chưa tới c7
  old.ngocMilestones = [];
  game.migrate(old);
  const want = ['q9', 'c2q11', 'c3q7', 'c4q6', 'c5q9', 'c6q8'].reduce((a, id) => a + G.NGOC_MILESTONES[id], 0);
  ok(old.linhNgoc === want, `bù đúng ${want} ngọc cho 6 mốc đã qua`, old.linhNgoc);
  game.migrate(old);
  ok(old.linhNgoc === want, 'đăng nhập lại không bù thêm', old.linhNgoc);
  const fresh = mk(1); game.migrate(fresh);
  ok(!fresh.linhNgoc, 'người mới chưa qua mốc nào thì không có ngọc', fresh.linhNgoc);

  console.log('\n4. Thưởng tuần theo làng');
  const villages = Object.keys(G.MAPS).filter(m => G.MAPS[m].village).sort((a, b) => G.MAPS[a].village.n - G.MAPS[b].village.n);
  const expect = [[2, 1], [4, 1], [5, 2], [7, 2], [10, 3], [12, 4], [15, 5]];
  villages.forEach((v, i) => { const w = G.weeklyReward(60, v); ok(w.bosses.ngoc === expect[i][0] && w.kills.ngoc === expect[i][1], `${v}: trùm ${expect[i][0]}, quái ${expect[i][1]}`, `${w.bosses.ngoc}/${w.kills.ngoc}`); });
  const hard = villages[6], easy = villages[0];
  const w2 = mk(100); w2.quest.step = G.QUESTS.length;
  const claim = async (map, kind) => {
    w2.map = map;
    const board = require('../../game/core/periodic').ensureWeekly(w2, map);
    board.kills = G.WEEKLY_KILLS; board.bosses = G.WEEKLY_BOSSES;
    return act(w2, { type: 'weekly_claim', kind });
  };
  let n0 = w2.linhNgoc || 0;
  r = await claim(hard, 'bosses'); ok(r.ok && w2.linhNgoc === n0 + 15, 'Tân Đô VII hạ trùm: +15', `${r.msg || ''} ${w2.linhNgoc}`);
  n0 = w2.linhNgoc;
  r = await claim(hard, 'bosses'); ok(!r.ok && w2.linhNgoc === n0, 'nhận lần hai cùng bảng bị chặn, không thêm ngọc', r.msg);
  r = await claim(hard, 'kills'); ok(r.ok && w2.linhNgoc === n0 + 5, 'Tân Đô VII diệt quái: +5', `${r.msg || ''} ${w2.linhNgoc}`);
  n0 = w2.linhNgoc;
  r = await claim(easy, 'bosses'); ok(r.ok && w2.linhNgoc === n0 + 2, 'Tân Đô I hạ trùm: chỉ +2', `${r.msg || ''} ${w2.linhNgoc}`);
  ok(w2.ngocLog.some(x => /^weekly:bosses:/.test(x.src)), 'log nguồn weekly:bosses:<làng>');
  const p4 = mk(100); let sum = 0;
  for (const v of villages) { const w = G.weeklyReward(100, v); sum += w.kills.ngoc + w.bosses.ngoc; }
  ok(sum === 73, 'làm đủ 7 bảng nhận tối đa 73 mỗi tuần', sum);

  console.log(`\n${fail ? '✗ CÓ LỖI' : '✓ Tất cả đạt'}: ${pass} đạt, ${fail} hỏng`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
