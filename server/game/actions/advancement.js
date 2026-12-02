'use strict';
/*
 * Luật chơi phía server · Thử thách ở NPC ẩn và biến hình (Ấn thức tỉnh).
 *
 * Chức nghiệp 2 KHÔNG còn ở đây. Nó là một class thật: đọc Sách Tiến Hóa Chức Nghiệp là
 * p.school đổi hẳn sang id nhánh (xem actions/items.js và progress.js setSchool).
 * Không còn cơ chế bật/tắt hai hình thái, không còn thanh kỹ năng thứ hai.
 *
 * Ấn thức tỉnh (Biến Hình I / II) thì vẫn là hình thái bật/tắt, và đi theo NGƯỜI chơi:
 * chức nghiệp 1 hay chức nghiệp 2 đều dùng chung hai Ấn.
 */
const G = require('../../../shared');
const { fail } = require('../core/util');
const { giveItem, bagFree, slotsNeeded } = require('../core/inventory');

const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
const MILESTONES = {
  evolution: { level: 25, item: 'sach_tien_hoa_chuc_nghiep', name: 'Tiến Hóa Chức Nghiệp', need: 25 },
};
// Ấn thức tỉnh 1–5: mốc cấp lấy từ G.AWAKENS (20 / 40 / 60 / 80 / 100); hạ số quái bằng đúng cấp yêu cầu
G.AWAKENS.forEach((aw) => {
  MILESTONES['awaken' + aw.tier] = { level: aw.level, item: 'sach_bien_hinh_' + aw.tier, name: 'Biến Hình ' + ROMAN[aw.tier - 1], need: aw.level, tier: aw.tier };
});

// Người Gác Màn chỉ tiếp người đã được giới thiệu (xong phụ tuyến bm-2), ở Tân Đô I
function hidden(p) {
  if (!G.hiddenNpcUnlocked(p)) fail('Người Gác Màn chưa chịu tiếp cậu.');
  if (p.map !== 'lang') fail('Người Gác Màn chỉ đứng ở Tân Đô I.');
}

// Bậc Ấn đang chọn có mở khóa chưa
const awakenOk = (p, choice) => { const t = G.awakenTierOf(choice); return t >= 1 && (p.awakenTier || 0) >= t; };

module.exports = {
  // Mật hiệu kiểu cũ (app còn gửi): chỉ có tác dụng với người đã mở NPC ẩn
  hidden_chat(p, a, ev) {
    const phrase = String(a.text || '').trim().toLowerCase();
    if (!['ncp an', 'npc an'].includes(phrase) || p.map !== 'lang' || !G.hiddenNpcUnlocked(p)) fail('Không có hồi đáp.');
    p.hiddenNpcActive = true;
    ev.push({ t: 'msg', text: 'Người Gác Màn đang đứng trên bục cao ở Khu Hiệp Hội. Hãy đến gần để nói chuyện.', color: '#c6a7ff' });
  },

  advancement_accept(p, a, ev) {
    hidden(p);
    const ms = MILESTONES[a.milestone];
    if (!ms || !p.school) fail('Bạn cần chọn class trước.');
    if (a.milestone === 'evolution' && G.isEvolved(p.school)) fail('Bạn đã ở chức nghiệp 2 rồi.');
    if (p.level < ms.level) fail(`Cần đạt cấp ${ms.level} mới nhận được thử thách này.`);
    if (p.advancement.done[a.milestone]) fail('Thử thách này đã hoàn thành rồi.');
    // Ấn phải mở lần lượt: muốn làm Ấn N thì đã dùng Sách Biến Hình của Ấn N-1
    if (ms.tier > 1 && (p.awakenTier || 0) < ms.tier - 1) fail(`Hãy mở khóa Biến Hình ${ROMAN[ms.tier - 2]} trước.`);
    if (ms.tier && (p.awakenTier || 0) >= ms.tier) fail('Bạn đã mở khóa ấn này rồi.');
    if (p.advancement.quest) fail('Hãy hoàn thành thử thách đang nhận trước.');
    p.advancement.quest = { id: a.milestone, progress: 0, need: ms.need };
    ev.push({ t: 'msg', text: `${ms.name}: hạ ${ms.need} quái bất kỳ rồi quay lại đây.`, color: '#c6a7ff' });
  },

  advancement_complete(p, a, ev) {
    hidden(p);
    const q = p.advancement.quest, ms = q && MILESTONES[q.id];
    if (!q || !ms) fail('Bạn chưa nhận thử thách.');
    if (q.progress < q.need) fail(`Thử thách còn thiếu ${q.need - q.progress} quái.`);
    if (bagFree(p) < slotsNeeded(p, ms.item, 1)) fail('Túi đồ đã đầy; hãy dọn chỗ trước khi nhận sách.');
    giveItem(p, ms.item, 1, ev);
    p.advancement.done[q.id] = true;
    p.advancement.quest = null;
    ev.push({ t: 'msg', text: `Hoàn thành thử thách. Nhận ${G.ITEMS[ms.item].name}; hãy mở Túi đồ để sử dụng.`, color: '#ffd54f' });
  },

  // Chọn một trong các Ấn đã mở (chỉ đổi được khi đang ở dạng thường)
  form_select(p, a, ev) {
    const choice = a.choice;
    if (!G.awakenTierOf(choice)) fail('Hình thái không hợp lệ.');
    if (!awakenOk(p, choice)) fail('Ấn này chưa được mở khóa.');
    const old = G.calcStats(p, { form: !!p.formActive });
    const hr = p.hp / old.maxHp, mr = p.mp / old.maxMp;
    p.formChoice = choice;
    p.formActive = false;
    const st = G.calcStats(p, { form: false });
    p.hp = Math.max(1, Math.round(st.maxHp * hr));
    p.mp = Math.round(st.maxMp * mr);
    ev.push({ t: 'form', active: false, choice });
  },

  // Bật / tắt Ấn thức tỉnh đang chọn
  form_toggle(p, a, ev) {
    const c = G.awakenTierOf(p.formChoice) ? p.formChoice : 'awaken1';
    if (!awakenOk(p, c)) fail('Ấn này chưa được mở khóa.');
    const old = G.calcStats(p, { form: !!p.formActive });
    const hr = p.hp / old.maxHp, mr = p.mp / old.maxMp;
    // Hồi chiêu: tắt biến hình (kể cả tự hết) thì phải chờ `cd` giây của ấn mới bật lại được
    const now = Date.now(), aw = G.AWAKENS[G.awakenTierOf(c) - 1];
    if (!p.formActive && now < (p.formCdUntil || 0)) fail(`Biến hình đang hồi chiêu (còn ${Math.ceil((p.formCdUntil - now) / 1000)} giây).`);
    p.formActive = !p.formActive;
    if (!p.formActive) p.formCdUntil = now + ((aw && aw.cd) || 15) * 1000;
    const st = G.calcStats(p, { form: p.formActive });
    p.hp = Math.max(1, Math.round(st.maxHp * hr));
    p.mp = Math.round(st.maxMp * mr);
    ev.push({ t: 'form', active: p.formActive, choice: c });
  },
};
