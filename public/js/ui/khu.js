'use strict';
/* UI · Danh sách 30 khu của bản đồ. Mỗi khu tối đa 20 người, quái riêng từng khu (server/realtime/index.js).
 * Mở bằng cách bấm vào NPC "Người dẫn khu" (mỗi bản đồ 2 người, bản đồ rộng 3 người): scene/map.js buildZoneNpcs → Khu.open().
 * Chuyển khu: server đưa ta sang phòng khác, client nhận gói 'room' + 'mobs' như khi vào bản đồ.
 * Khu đang đứng hiện ở chỉ báo nhỏ "K<n>" cạnh nút bản đồ (không bấm được). */
(() => {
  const $ = (id) => document.getElementById(id);
  const win = $('khu-win'), badge = $('khu-badge');
  if (!win) return;

  let waitT = null;
  const setLabel = () => { if (badge) badge.textContent = 'K' + (Realtime.channel || 1); };

  // Bố cục: thẻ khu đang ở + hai nút vào nhanh (khu vắng / khu đông) + lưới 5 cột (mỗi ô một khu, thanh đông đúc) + chú giải.
  // Một vùng cuộn duy nhất (.sw-body); lưới không còn khung cuộn lồng nhau nên vuốt trên điện thoại không bị 'lì'.
  function render(m) {
    const cur = m.cur || 1, cap = m.cap || 20;
    const mapName = (window.GameData && GameData.MAPS[m.map] && GameData.MAPS[m.map].name) || '';
    const list = m.list || [];
    const curN = (list.find(([ch]) => ch === cur) || [0, 0])[1];
    const open = list.filter(([ch, n]) => ch !== cur && n < cap);
    const quiet = open.reduce((b, e) => (!b || e[1] < b[1] ? e : b), null);
    const busy = open.reduce((b, e) => (!b || e[1] > b[1] ? e : b), null);
    const state = (n) => (n >= cap ? 'full' : n >= cap * 0.7 ? 'busy' : n > 0 ? 'some' : 'empty');
    const cells = list.map(([ch, n]) => {
      const here = ch === cur, full = n >= cap;
      const cls = 'khu-cell ' + state(n) + (here ? ' cur' : '');
      return `<button class="${cls}" data-khu="${ch}" ${full || here ? 'disabled' : ''}>`
        + `<b>Khu ${ch}</b><span class="khu-bar"><i style="width:${Math.min(100, n / cap * 100)}%"></i></span><span class="khu-n">${n}/${cap}</span></button>`;
    }).join('');
    win.innerHTML = `<div class="sw-box khu-box"><div class="sw-head"><b>Chọn khu <small>${mapName}</small></b><button class="x" data-close>✕</button></div>`
      + `<div class="sw-body"><div class="khu-top"><div class="khu-cur"><b>Khu ${cur}</b><small>${curN}/${cap} người</small></div>`
      + `<button class="khu-quick" data-khu="${quiet ? quiet[0] : ''}" ${quiet ? '' : 'disabled'}>Khu vắng${quiet ? ' · ' + quiet[0] : ''}</button>`
      + `<button class="khu-quick" data-khu="${busy ? busy[0] : ''}" ${busy ? '' : 'disabled'}>Khu đông${busy ? ' · ' + busy[0] : ''}</button></div>`
      + `<div class="khu-list">${cells}</div>`
      + `<div class="khu-legend"><i class="empty"></i>Vắng <i class="some"></i>Còn chỗ <i class="busy"></i>Đông <i class="full"></i>Đầy</div>`
      + `<p class="note">Mỗi khu tối đa ${cap} người, có quái riêng. Cùng đội muốn đi chung thì vào cùng một khu.</p></div></div>`;
    win.classList.remove('hidden');
    const curEl = win.querySelector('.khu-cell.cur');
    if (curEl && curEl.scrollIntoView) curEl.scrollIntoView({ block: 'nearest' });
  }

  function open() {
    if (!Realtime.send({ t: 'chlist' })) { UI.log('Chưa kết nối máy chủ, không đổi khu được.', '#ffb74d'); return; }
    // Máy chủ cũ (chưa khởi động lại sau bản cập nhật) không biết gói này và sẽ không trả lời
    clearTimeout(waitT);
    waitT = setTimeout(() => UI.log('Máy chủ chưa trả lời danh sách khu (cần khởi động lại server để dùng tính năng chia khu).', '#ffb74d', 9000), 2000);
  }

  win.addEventListener('click', (e) => {
    if (e.target === win || e.target.closest('[data-close]')) { win.classList.add('hidden'); return; }
    const b = e.target.closest('[data-khu]');
    if (!b || b.disabled) return;
    Realtime.send({ t: 'ch', n: Number(b.dataset.khu) });
    win.classList.add('hidden');
  });

  Realtime.listen((m) => {
    if (m.t === 'chlist') { clearTimeout(waitT); render(m); }
    else if (m.t === 'room') setLabel();
    else if (m.t === 'offline') { if (badge) badge.textContent = 'K–'; }
  });
  setLabel();
  window.Khu = { open };
})();
