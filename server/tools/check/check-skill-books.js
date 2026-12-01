'use strict';
/*
 * Kiểm tra: luật sách kỹ năng (sách cộng điểm kỹ năng `sach_ky_nang`) và thưởng nhiệm vụ.
 *
 * Ba luật được khoá ở đây:
 *   1. Mỗi nhân vật đọc TỐI ĐA 7 cuốn sách kỹ năng = +7 điểm.
 *   2. Nhiệm vụ NGÀY không thưởng sách kỹ năng.
 *   3. Nhiệm vụ TUẦN cũng không thưởng sách kỹ năng.
 * (Sách học từng kỹ năng thường `sach_kn_*` là chuyện khác: xem check-skill-learning.js.)
 *
 * Chạy: node server/tools/check/check-skill-books.js
 */
const G = require('../../../shared');
const fs = require('fs');
const path = require('path');

let fails = 0;
const ok = (cond, label, extra = '') => {
  console.log(`  ${cond ? '✓' : '✗'} ${label}${extra ? ' — ' + extra : ''}`);
  if (!cond) fails++;
};

console.log('1. Trần sách kỹ năng mỗi nhân vật');
ok(G.SKILL_BOOK_MAX === 7, 'SKILL_BOOK_MAX = 7', String(G.SKILL_BOOK_MAX));
ok(G.ITEMS.sach_ky_nang && G.ITEMS.sach_ky_nang.kind === 'book', 'sach_ky_nang là sách điểm kỹ năng');
ok(/7 cuốn/.test(G.ITEMS.sach_ky_nang.desc || ''), 'mô tả sách nói rõ trần 7 cuốn', G.ITEMS.sach_ky_nang.desc);

console.log('\n2. Nhiệm vụ ngày không có sách kỹ năng');
const dailyBook = (G.DAILY_BONUS.items || []).filter(([id]) => id === 'sach_ky_nang');
ok(dailyBook.length === 0, 'DAILY_BONUS không có sach_ky_nang', JSON.stringify(G.DAILY_BONUS.items));

console.log('\n3. Nhiệm vụ tuần không có sách kỹ năng');
ok(G.WEEKLY_BOOKS === undefined, 'không còn hằng số WEEKLY_BOOKS', String(G.WEEKLY_BOOKS));
for (const lv of [10, 30, 50]) {
  for (const map of ['lang', 'tan_do_7']) {
    const r = G.weeklyReward(lv, map);
    const n = [...(r.kills.items || []), ...(r.bosses.items || [])].filter(([id]) => id === 'sach_ky_nang').length;
    ok(n === 0, `cấp ${lv} @${map}: cả hai mốc tuần không có sách kỹ năng`, 'số dòng sách = ' + n);
  }
}

console.log('\n4. Không chỗ nào trong luật nhiệm vụ ngày / tuần phát sach_ky_nang');
const root = path.join(__dirname, '..', '..', '..');
const scan = [
  'server/game/actions/quests.js',
  'server/game/core/periodic.js',
  'shared/data/quests/periodic.js',
  'shared/logic/quests.js',
];
for (const rel of scan) {
  const src = fs.readFileSync(path.join(root, rel), 'utf8');
  const hits = src.split('\n')
    .map((line, i) => ({ line, i: i + 1 }))
    .filter(({ line }) => /sach_ky_nang/.test(line) && !/^\s*(\/\/|\*)/.test(line));
  ok(hits.length === 0, `${rel}: không phát sach_ky_nang`, hits.map(h => 'dòng ' + h.i).join(', ') || 'không có');
}

console.log('\n5. Trường đếm sách được lưu');
const sections = fs.readFileSync(path.join(root, 'server/storage/sections.js'), 'utf8');
ok(/skillBooks/.test(sections), 'sections.js khai báo skillBooks để lưu cùng nhóm skills');

console.log(fails ? `\n✗ ${fails} kiểm tra không đạt.` : '\n✓ Tất cả kiểm tra đạt.');
process.exitCode = fails ? 1 : 0;
