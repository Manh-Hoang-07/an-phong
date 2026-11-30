'use strict';
/*
 * Kiểm tra cân bằng: quái, kinh nghiệm, trang bị, chỉ số, thú, bóng ma phải cùng suy ra từ shared/balance.js,
 * và độ khó phải TĂNG DẦN theo cấp.
 *   node server/tools/check/check-balance.js          # kiểm tra + in bảng
 *   node server/tools/check/check-balance.js --quiet  # chỉ kiểm tra
 *
 * Giả định mô phỏng: người chơi mặc đủ bộ cùng cấp, phẩm Hiếm +6, điểm chia 40% STR / 30% VIT / 15% AGI / 15% SPI.
 */
const G = require('../../../shared');
const quiet = process.argv.includes('--quiet');
let fails = 0, checks = 0;
function ok(cond, label, extra) {
  checks++;
  if (cond) { if (!quiet) console.log(`  ✓ ${label}`); return; }
  fails++; console.log(`  ✗ ${label}${extra ? ' — ' + extra : ''}`);
}
const within = (v, target, tol) => Math.abs(v / target - 1) <= tol || Math.abs(v - target) <= 1;   // số nhỏ: lệch ≤ 1 do làm tròn

// ---- Người chơi mô phỏng
const TIER = { q: 3, plus: 6, roll: 1 };
function gearFor(school, L, tier = TIER) {
  const wt = G.classWeapon(school), eq = {};
  for (const slot of G.SLOTS) {
    let best = null;
    for (const [id, d] of Object.entries(G.ITEMS)) {
      if (d.slot !== slot || d.desc || d.fx || (d.level || 1) > L) continue;
      if (slot === 'weapon' && d.wtype !== wt) continue;
      if (!best || d.level > best.level) best = { id, level: d.level };
    }
    eq[slot] = best ? { id: best.id, aff: [], ...tier } : null;
  }
  return eq;
}
function mkPlayer(school, L, tier) {
  const p = G.newPlayer('x'); p.level = L; p.school = school;
  const pts = 3 * (L - 1);
  p.points = { str: 5 + Math.round(pts * 0.4), vit: 5 + Math.round(pts * 0.3), agi: 5 + Math.round(pts * 0.15), spi: 5 + Math.round(pts * 0.15) };
  p.equip = gearFor(school, L, tier);
  return p;
}
function metrics(school, L, tier) {
  const st = G.calcStats(mkPlayer(school, L, tier));
  const wt = G.WEAPON_TYPES[st.wtype], mc = G.monBase(L);
  const hit = st.atk * wt.mult * (1 - G.defReduce(mc.def, L));
  const avg = hit * (1 + Math.min(0.9, st.crit / 100) * 0.6);
  return { st, hitsMob: mc.hp / avg, hitsMe: st.maxHp / (mc.atk * (1 - G.defReduce(st.def, L))), dps: avg / (wt.cooldown / 1000) };
}

// ---- 1. Quái sinh từ balance + hệ số hạng thống nhất
console.log('1. Quái: mọi chỉ số suy ra từ balance.js, một bảng hệ số hạng cho cả 10 chương');
{
  let bad = 0;
  for (const [id, d] of Object.entries(G.MONSTERS)) {
    if (d.passive) continue;
    const b = G.monBase(d.level), g = G.GRADE[d.boss || d.finalBoss ? 'boss' : d.leader ? 'leader' : d.elite ? 'elite' : 'normal'];
    const fa = d.finalBoss ? G.FINAL.atk : 1, fd = d.finalBoss ? G.FINAL.def : 1;
    if (!within(d.atk, b.atk * g.atk * fa, 0.01) || !within(d.def, b.def * g.def * fd, 0.01) || !within(d.hp, b.hp, 0.01)) { bad++; console.log('    lệch:', id); }
  }
  ok(bad === 0, 'mọi quái khớp công thức (hp/atk/def theo cấp và hạng)', bad + ' quái lệch');
}

// ---- 2. Độ khó tăng dần
console.log('\n2. Độ khó tăng dần theo cấp');
for (const k of ['hitsToKill', 'threat', 'killsPerLevel', 'mobReduce']) {
  const pts = G.KNOB[k], lo = pts.slice(1).every((p, i) => p[1] >= pts[i][1] - 1e-9 || p[0] <= 10);
  ok(lo, `núm ${k} không giảm sau cấp 10`);
}
{
  const a = metrics('kiem_si', 20), b = metrics('kiem_si', 60), c = metrics('kiem_si', 100);
  ok(a.hitsMob < b.hitsMob && b.hitsMob < c.hitsMob, 'số đòn hạ 1 quái tăng dần (cấp 20 → 60 → 100)', [a, b, c].map(x => x.hitsMob.toFixed(1)).join(' → '));
  ok(c.hitsMe < a.hitsMe, 'số đòn quái cần để hạ mình giảm dần', [a, b, c].map(x => x.hitsMe.toFixed(1)).join(' → '));
}

// ---- 3. Chỉ số người chơi bám REF
console.log('\n3. Người chơi (Kiếm Sĩ, đồ Hiếm +6) bám người chơi chuẩn REF (sai lệch ≤ 12%)');
for (const L of [10, 30, 50, 70, 100]) {
  const st = metrics('kiem_si', L).st;
  for (const [k, v] of [['hp', st.maxHp], ['atk', st.atk], ['def', st.def]]) ok(within(v, G.ref(k, L), 0.12), `cấp ${L} ${k}: ${v} so với chuẩn ${Math.round(G.ref(k, L))}`);
}

// ---- 4. Bản sắc class
console.log('\n4. Bản sắc class (cấp 100, so với Kiếm Sĩ)');
{
  const k = metrics('kiem_si', 100), t = metrics('tanker', 100), s = metrics('sat_thu', 100), c = metrics('cung_thu', 100), h = metrics('tri_lieu_su', 100);
  ok(t.st.maxHp > k.st.maxHp * 1.2 && t.st.def > k.st.def * 1.3, 'Tanker trâu hơn rõ (máu +20%, thủ +30% trở lên)');
  ok(t.dps < k.dps * 0.9 && t.dps > k.dps * 0.6, 'Tanker sát thương thấp hơn nhưng không vô dụng', (t.dps / k.dps).toFixed(2));
  ok(s.dps < k.dps * 1.1 && s.st.maxHp < k.st.maxHp, 'Sát Thủ không vượt Kiếm Sĩ quá 10% mà còn mỏng hơn', (s.dps / k.dps).toFixed(2));
  ok(c.st.maxHp < k.st.maxHp && c.st.def < k.st.def, 'Cung Thủ mỏng hơn Kiếm Sĩ');
  ok(h.dps < k.dps * 0.6, 'Trị Liệu chủ yếu hỗ trợ (sát thương đánh thường < 60%)', (h.dps / k.dps).toFixed(2));
}

// ---- 5. Chênh lệch trang bị
console.log('\n5. Chênh lệch trang bị (cấp 100): đồ tệ nhất vẫn chơi được, đồ tốt nhất không quá áp đảo');
{
  const lo = metrics('kiem_si', 100, { q: 1, plus: 0, roll: 1 }), hi = metrics('kiem_si', 100, { q: 4, plus: 12, roll: 1.1 });
  ok(lo.hitsMe >= 5, 'đồ Thường +0 chịu được ≥ 5 đòn quái', lo.hitsMe.toFixed(1));
  ok(hi.hitsMe / lo.hitsMe < 2.6, 'đồ Huyền thoại +12 sống lâu không quá 2,6 lần đồ Thường', (hi.hitsMe / lo.hitsMe).toFixed(2));
}

// ---- 6. Kinh nghiệm
console.log('\n6. Kinh nghiệm');
{
  const kills = (L) => G.expToNext(L) / G.monBase(L).exp;
  ok(within(kills(50), G.knob('killsPerLevel', 50), 0.01), 'quái thường: số quái / cấp đúng núm killsPerLevel', kills(50).toFixed(1));
  const boss = G.MONSTERS.tru_mong_sang_the, b12 = G.MONSTERS.thach_quy;
  ok(G.monExp(boss) / G.expToNext(100) < 1, 'trùm cuối game cho < 1 cấp');
  ok(G.monExp(b12) / G.expToNext(12) < 1.5, 'trùm đầu game không cho quá 1,5 cấp', (G.monExp(b12) / G.expToNext(12)).toFixed(2));
  // Chuỗi nhiệm vụ chính nên đưa người chơi tới khoảng cấp 65–85, phần còn lại là cày
  let lv = 1, exp = 0;
  const add = (a) => { exp += a; while (lv < 100 && exp >= G.expToNext(lv)) { exp -= G.expToNext(lv); lv++; } };
  for (const q of G.QUESTS) {
    for (const [m, n] of Object.entries((q.obj && q.obj.kill) || {})) {
      const d = G.MONSTERS[m]; if (!d) continue;
      const diff = lv - d.level;
      add(n * G.monExp(d) * (diff >= 8 ? 0.1 : diff >= 5 ? 0.4 : 1));
    }
    add((q.reward && q.reward.exp) || 0);
  }
  ok(lv >= 65 && lv <= 85, 'chỉ làm nhiệm vụ chính đến hết truyện đạt cấp 65–85', 'cấp ' + lv);
  if (!quiet) console.log(`    (cấp khi hết nhiệm vụ chính: ${lv})`);
}

// ---- 7. Thú, linh thú, bóng ma
console.log('\n7. Thú, linh thú, bóng ma tỉ lệ với người chơi chuẩn');
{
  const L = 100, k = metrics('trieu_hoi_su', L), red = 1 - G.defReduce(G.monBase(L).def, L);
  const shadowDps = G.shadowStats({ monster: Object.keys(G.MONSTERS).find(i => G.gradeOf(G.MONSTERS[i]) === 'elite'), lv: L, stats: {} }).atk * 0.82 * red / 1.25 * G.SHADOW_PARTY;
  ok(shadowDps < k.dps * 1.6 && shadowDps > k.dps * 0.5, '7 bóng ma đánh khoảng 0,5–1,6 lần đánh thường của chủ', (shadowDps / k.dps).toFixed(2));
  const cs = G.companionStats({ level: L }, 'ky_lan');
  ok(cs.atk < G.ref('atk', L) * 0.4, 'thú đồng hành công < 40% người chơi chuẩn', Math.round(cs.atk) + '');
  const fu = G.shadowFusion({ level: L }, Array.from({ length: 20 }, () => ({ monster: Object.keys(G.MONSTERS).find(i => G.gradeOf(G.MONSTERS[i]) === 'elite'), lv: L, stats: {} })));
  ok(fu.hp < G.ref('hp', L) * 12, 'Dung hợp 20 bóng cộng máu < 12 lần máu chuẩn', Math.round(fu.hp / G.ref('hp', L)) + ' lần');
}

// ---- 8. Vàng, nâng cấp trang bị, đá
console.log('\n8. Vàng, giá, nâng cấp trang bị, đá cường hóa');
{
  let maxJump = 0;
  for (let L = 10; L < 100; L++) maxJump = Math.max(maxJump, G.goldPerKill(L + 1) / G.goldPerKill(L));
  ok(maxJump <= 1.25, 'vàng rơi mỗi quái tăng đều (từ cấp 10: không nhảy quá 25% giữa hai cấp liền kề)', maxJump.toFixed(2));
  let bad = 0;
  for (const d of Object.values(G.MONSTERS)) { if (d.passive || d.boss || d.leader || d.elite) continue; const g = (d.gold[0] + d.gold[1]) / 2, e = G.goldPerKill(d.level); if (Math.abs(g / e - 1) > 0.05 && Math.abs(g - e) > 1) bad++; }
  ok(bad === 0, 'vàng quái thường đúng đường cong', bad + ' quái lệch');
  // Bộ đồ cũ +12 so với bộ kế tiếp +0 (cùng phẩm): vừa phải, không biến đồ mới thành vô nghĩa
  for (const set of [2, 4, 6, 8, 9]) {
    const lv = set * 10 - 5, cur = G.gearBudget('hp', lv), next = G.gearBudget('hp', lv + 10);
    const r = G.upgradeMul(lv, 12) / (next / cur);
    ok(r >= 0.95 && r <= 1.5, 'bộ ' + set + ' +12 so với bộ ' + (set + 1) + ' +0 là ' + r.toFixed(2) + ' lần (0,95 đến 1,5)');
  }
  // Chi phí lên +12 quy ra số lần hạ quái tăng dần
  const killsFor = (L) => { let g = 0; for (let p = 0; p < 12; p++) g += G.upgradeGold(L, p); return g * G.UPGRADE_FAIL_FACTOR / G.goldPerKill(L); };
  const k10 = killsFor(10), k50 = killsFor(50), k100 = killsFor(100);
  ok(k10 < k50 && k50 < k100, 'phí nâng cấp +12 (số lần hạ quái) tăng dần theo cấp', [k10, k50, k100].map(Math.round).join(' → '));
  // Nguồn đá đủ cho ít nhất một món +12 trong mỗi bộ đồ (từ bộ 4 trở đi; đầu game bù bằng mua)
  for (const set of [4, 7, 10]) {
    let kills = 0;
    for (let L = set * 10 - 9; L <= set * 10; L++) kills += G.knob('killsPerLevel', L);
    const supply = kills * G.interp(G.STONE_DROP, set * 10 - 5);
    let need = 0;
    for (let p = 0; p < 12; p++) need += Math.max(1, Math.round(Math.ceil((p + 1) / 3) * G.stoneMul(set * 10 - 5))) / G.UPGRADE_RATES[p];
    ok(supply >= need, 'bộ ' + set + ': đá rơi (' + Math.round(supply) + ') đủ cho một món +12 (' + Math.round(need) + ')');
  }
  // Dòng phụ không vượt 12% ngân sách chỉ số của cả bộ
  let affBad = 0;
  for (const L of [5, 35, 65, 95]) for (const k of ['hp', 'mp', 'atk', 'def']) if (G.AFFIXES[k].max(L) > G.gearBudget(k, L) * 0.125 + 2) affBad++;
  ok(affBad === 0, 'dòng phụ chỉ số chính ≤ 12% ngân sách bộ đồ');
  ok(Object.values(G.ITEMS).filter(d => d.slot && !d.desc && G.GEAR_SHARE[d.slot]).every(d => d.price === G.gearPrice(d.slot, d.level || 1) || d.wtype && !['kiem','cung','truong'].includes(d.wtype)), 'giá trang bị thường theo đường cong vàng');
}

// ---- 9. Sát thương tổng của class, thuốc, tiền thưởng
console.log('\n9. Sát thương tổng (đánh thường + kỹ năng) giữa các class, thuốc và tiền thưởng');
{
  const total = (school, L) => {
    const p = mkPlayer(school, L), st = G.calcStats(p), m = metrics(school, L);
    const rows = [];
    for (const id of G.availableSkills(p)) {
      const k = G.skillAt(id, 10);
      if (!k || !k.power || !k.cd || G.SKILLS[id].level > L) continue;
      const dmg = st.atk * st.skillMul * (k.power * (k.hits || 1) + (k.finisher || 0) * (k.hits ? 1 : 0));
      rows.push({ ult: !!k.ult, dps: dmg / k.cd });
    }
    const nrm = rows.filter(r => !r.ult).sort((x, y) => y.dps - x.dps).slice(0, 4).reduce((x, r) => x + r.dps, 0);
    const ult = rows.filter(r => r.ult).sort((x, y) => y.dps - x.dps)[0];
    return m.dps + nrm + (ult ? ult.dps : 0);
  };
  const base = total('kiem_si', 100);
  for (const c of ['cung_thu', 'phap_su', 'sat_thu', 'tanker', 'tri_lieu_su']) {
    const r = total(c, 100) / base;
    ok(r >= 0.45 && r <= 1.15, c + ' sát thương tổng cấp 100 bằng ' + r.toFixed(2) + ' lần Kiếm Sĩ (0,45 đến 1,15)');
  }
  for (const [id, d] of Object.entries(G.ITEMS)) {
    if (d.kind !== 'potion' || !d.hp || d.hpPct) continue;
    const m = /_(nho|vua|lon|dac|than_thoai)$/.exec(id); if (!m) continue;
    const t = G.POTION_TIER[m[1]].target;
    if (d.hp > G.ref('hp', t) * 0.35) ok(false, 'thuốc ' + id + ' hồi ' + d.hp + ' > 35% máu chuẩn cấp ' + t);
  }
  ok(G.questGold(50, 'boss') === Math.round(G.goldPerKill(50) * G.QUEST_GOLD_KILLS.boss), 'vàng nhiệm vụ theo đường cong vàng');
  ok(G.dailyReward(100).gold / G.dailyReward(10).gold > 20, 'vàng nhiệm vụ ngày tăng mạnh theo cấp (không phẳng 40×cấp)');
}

// ---- Bảng tham khảo
if (!quiet) {
  console.log('\nBảng tham khảo (đồ Hiếm +6): cấp | số đòn hạ quái | số đòn quái hạ mình | số quái / cấp | giáp quái');
  for (const L of [1, 10, 20, 30, 50, 70, 100]) {
    const m = L < 5 ? null : metrics('kiem_si', L);
    console.log(`  ${String(L).padStart(3)} | ${m ? m.hitsMob.toFixed(1).padStart(4) : '   -'} | ${m ? m.hitsMe.toFixed(1).padStart(4) : '   -'} | ${G.knob('killsPerLevel', L).toFixed(0).padStart(3)} | ${(G.defReduce(G.monBase(L).def, L) * 100).toFixed(0)}%`);
  }
}

console.log(`\n${fails ? '✗' : '✓'} ${checks - fails}/${checks} kiểm tra đạt.`);
process.exit(fails ? 1 : 0);
