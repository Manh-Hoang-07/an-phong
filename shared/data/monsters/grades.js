/*
 * Hạng quái: hiển thị theo hạng + áp chỉ số sinh từ shared/balance.js lên MONSTERS.
 *
 * Chỉ số quái KHÔNG viết tay trong file chương. Mỗi con chỉ khai báo cấp, hạng (elite / leader / boss / finalBoss),
 * hình, đồ rơi...; hp / atk / def / exp được tính ở cuối file này:
 *   hp, exp   giá trị GỐC của quái thường cùng cấp (G.monBase); máu và kinh nghiệm thật nhân theo hạng ở G.monHp / G.monExp
 *   atk, def  giá trị CUỐI đã nhân hệ số hạng (G.GRADE) — tinh anh / thủ lĩnh / trùm / trùm cuối dùng chung một bảng
 * Muốn chỉnh độ khó: sửa shared/balance.js, không sửa số ở đây.
 */
(function (G) {
  'use strict';

  const FINAL_BOSS = G.FINAL;
  // Hệ số máu thủ lĩnh / trùm là MỨC TRẦN. Nhân vật cấp thấp chưa có đủ kỹ năng nên máu thủ lĩnh / trùm
  // tăng dần theo cấp quái tới mức trần ở cấp 70 trở lên. Tinh anh luôn ×10, không dốc.
  const GRADE_RAMP = [[1, 0.25], [15, 0.25], [30, 0.5], [50, 0.75], [70, 1]];
  const MON_GRADE = {
    normal: { ...G.GRADE.normal, label: 'thường',   bar: 0xe53935, barW: 36, scale: 1.0,  tint: null,      nameColor: '#ffcdd2' },
    elite:  { ...G.GRADE.elite,  label: 'tinh anh', bar: 0xff5252, barW: 48, scale: 1.15, tint: 0xff8a8a, nameColor: '#ff8a80' },
    leader: { ...G.GRADE.leader, label: 'thủ lĩnh', bar: 0xb388ff, barW: 64, scale: 1.3,  tint: 0xc9a0ff, nameColor: '#ce93d8' },
    boss:   { ...G.GRADE.boss,   label: 'trùm',     bar: 0xff7043, barW: 90, scale: 1.45, tint: 0xffcc88, nameColor: '#ffab40' },
  };

  // Quái thường theo cấp (cùng nguồn với G.monBase) — giữ tên MON_CURVE để nơi khác đọc được các mốc
  const MON_CURVE = { source: 'balance.js', base: G.monBase };

  // ---------------------------------------------------------------- Áp chỉ số sinh ra lên MONSTERS
  const gradeKey = (d) => (d.boss || d.finalBoss) ? 'boss' : d.leader ? 'leader' : d.elite ? 'elite' : 'normal';
  for (const d of Object.values(G.MONSTERS)) {
    if (d.passive) continue;   // hình nhân tập đánh: giữ số viết tay
    const b = G.monBase(d.level), g = G.GRADE[gradeKey(d)];
    d.hp = Math.max(1, Math.round(b.hp));
    d.exp = Math.round(b.exp * 10) / 10;
    d.atk = Math.round(b.atk * g.atk * (d.finalBoss ? FINAL_BOSS.atk : 1));
    d.def = Math.round(b.def * g.def * (d.finalBoss ? FINAL_BOSS.def : 1));
    // Vàng rơi theo đường cong vàng (G.goldPerKill) nhân hệ số hạng; trùm cuối ×1,5
    const gk = gradeKey(d), gm = G.goldPerKill(d.level) * G.GRADE_GOLD[gk] * (d.finalBoss ? 1.5 : 1);
    d.gold = [Math.max(0, Math.round(gm * 0.7)), Math.max(0, Math.round(gm * 1.3))];
    // Đá cường hóa: quái thường / tinh anh / thủ lĩnh rơi một loại đá theo cấp, giá trị trung bình theo G.STONE_DROP
    // (thay cho các dòng đá viết tay lẻ tẻ). Trùm giữ bảng rơi riêng.
    if (gk !== 'boss') {
      const tier = G.stoneTierOf(d.level), perKill = G.interp(G.STONE_DROP, d.level) * (gk === 'elite' ? 4 : gk === 'leader' ? 8 : 1);
      const chance = Math.min(1, perKill / G.STONE_VALUE[tier]);
      d.drops = (d.drops || []).filter(e => !/^da_cuong_hoa/.test(e[0])).concat([[tier, Math.round(chance * 1000) / 1000]]);
    }
  }

  Object.assign(G, { MON_GRADE, MON_CURVE, FINAL_BOSS, GRADE_RAMP });
})(typeof module === 'object' && module.exports ? require('../../core') : self.GameData);
