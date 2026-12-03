'use strict';
/*
 * Thời gian thực: người chơi cùng bản đồ thấy nhau và chat (xem docs/KE_HOACH_DA_NGUOI_CHOI.md).
 *
 * - WebSocket tại /ws, xác thực bằng cookie phiên `ap_session` có sẵn.
 * - Mỗi tài khoản một kết nối; mở kết nối mới thì kết nối cũ bị đóng (mã 4001).
 * - Phòng theo bản đồ. Vị trí chỉ để HIỂN THỊ (combat/di chuyển vẫn ở client), không tính thưởng từ đây.
 * - Tên, class, cấp, vũ khí lấy từ nhân vật trong cache server, không tin client.
 * - Mọi trạng thái nằm trong bộ nhớ tiến trình. Nếu sau này chạy nhiều tiến trình thì thay `rooms`
 *   bằng Redis pub/sub; phần còn lại của server không đụng tới module này.
 */
const { WebSocketServer } = require('ws');
const G = require('../../shared');
const auth = require('../accounts/auth');
const cache = require('../storage/cache');
const claims = require('./claims');
const party = require('./party');
const trade = require('./trade');
const xplayer = require('../game/core/xplayer');
const gameActions = require('../game/actions/world');
const combatActions = require('../game/actions/combat');
const mobstore = require('./mobstore');
const { World, STEP_MS } = require('./mobs');
const cstate = require('./cstate');
const pcombat = require('./pcombat');
const assist = require('./assist');
const bossatk = require('./bossatk');
const combatGuard = require('../game/core/combat-guard');
const durability = require('../game/core/durability');

const PATH = '/ws';
const TICK_MS = 100;              // chu kỳ phát vị trí
const PING_MS = 25000;
const LOOK_REFRESH_MS = 5000;     // cập nhật tên/cấp/class/vũ khí từ nhân vật
const SESSION_CHECK_MS = 30000;
const MAX_MSG_BYTES = 1024;
const MAX_MSGS_PER_SEC = 160;
// Chiến đấu (sát thương, trần đòn, hồi chiêu, số lần dùng chiêu, ngân sách đòn mỗi giây...) nay nằm ở pcombat.js / cstate.js:
// server TỰ TÍNH sát thương nên không còn các hằng trần sát thương do client khai ở đây.
const CHAT_MAX_LEN = 100;
const CHAT_GAP_MS = { map: 1200, world: 8000, party: 800 };
const WORLD_BOUND = 100000;
const ANIMS = new Set(['idle', 'run', 'jump', 'fall', 'atk', 'hit', 'dead']);

// KHU (kênh): mỗi bản đồ có MAX_CH khu, mỗi khu tối đa CH_CAP người. Người chơi chọn khu qua NPC "Người dẫn khu" (2 người mỗi bản đồ, rộng 3) Mỗi khu là một phòng riêng với bộ quái riêng.
// Khoá phòng = "<mapId>#<khu>". Khu 1 dùng trạng thái quái đã lưu (máu quái giữ qua đăng xuất / restart); các khu khác bắt đầu
// đầy máu và bị bỏ khỏi bộ nhớ sau CH_IDLE_MS khi vắng người.
const MAX_CH = 30;
const CH_CAP = 20;
const CH_IDLE_MS = 120000;
const CH_SWITCH_GAP_MS = 3000;
const roomKey = (mapId, ch) => mapId + '#' + ch;
const rooms = new Map();          // khoá phòng → Map(connId → conn)
const byUser = new Map();         // userId → conn
const byId = new Map();           // connId → conn
const worlds = new Map();         // khoá phòng → World (quái của khu)
const outbox = new Map();         // khoá phòng → [gói quái chờ gửi]: mỗi nhịp 50ms gộp thành MỘT tin / phòng (xem flushOutbox)
let mobTimer = null;
let nextId = 1;
let wss = null;

const cookies = (req) => {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) { try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* bỏ qua */ } }
  }
  return out;
};

const SNAP_FULL_EVERY = 10;       // cứ 10 nhịp (~1 giây) gửi đủ hướng + hoạt ảnh một lần
function sendRaw(conn, text) {
  if (conn.ws.readyState === 1 && conn.ws.bufferedAmount < 256 * 1024) conn.ws.send(text);
}

const send = (conn, obj) => sendRaw(conn, JSON.stringify(obj));

function lookOf(conn) {
  return { id: conn.id, name: conn.name, sc: conn.school, lv: conn.level, w: conn.weapon };
}
function stateOf(conn) {
  return { ...lookOf(conn), x: conn.x, y: conn.y, f: conn.f, a: conn.a };
}

// Đọc nhân vật trong cache để lấy thông tin hiển thị; trả về true nếu có thay đổi
async function refreshLook(conn) {
  const p = await cache.getPlayer(conn.userId);
  if (!p) return false;
  const weapon = (p.equip && p.equip.weapon && p.equip.weapon.id) || null;
  const school = p.school || null;
  const level = Number(p.level) || 1;
  const name = String(p.name || '?').slice(0, 16);
  // Bản đồ do SERVER xác nhận (HTTP change_map/teleport đã sửa p.map trong cache). Client không gửi được.
  conn.serverMap = p.map;
  // Chỉ số + hiệu ứng + nội tại do SERVER giữ trong cstate (máu / MP / thể lực / buff cũng ở đó).
  try {
    const cs = cstate.ensure(conn.userId, p);
    conn.cdr = cs.st.cdr || 0;
    conn.skillMul = cs.st.skillMul || 1;
    conn.atk = Math.max(cs.st.atk, 30);
    cs.shadowMaster = school === 'tu_linh_thuat_su' || (school === 'trieu_hoi_su' && !!(p.advancement && p.advancement.unlocked && p.advancement.unlocked.tu_linh_thuat_su));
    if (cs.dead) { conn.dead = true; }
  } catch (e) { console.error('Trạng thái chiến đấu lỗi:', e.message); }
  // Cache danh sách kỹ năng đã học + đang gắn để onCast đối chiếu (server tự đọc, không tin client).
  // Chỉ lấy id + cấp + cờ loại; refresh mỗi LOOK_REFRESH_MS nên thay đổi sách/ô được cập nhật trong vài giây.
  conn.skillLevels = {};
  for (const id of Object.keys(p.skills || {})) if (G.SKILLS[id] && p.skills[id] > 0) conn.skillLevels[id] = p.skills[id];
  // Siêu tuyệt kỹ nằm ở p.superUlts (trụ riêng), nhưng engine cast vẫn cần thấy chúng ở cache này.
  // Chỉ đưa vào khi ĐÃ SỞ HỮU thật — server tự đọc từ save, client không gửi được trường này.
  for (const id of G.superUltsOf(p)) conn.skillLevels[id] = G.SUPER_ULT_LEVEL;
  conn.skillEquipped = Array.isArray(p.skillSlots) ? p.skillSlots.filter(Boolean) : [];
  // Kỹ năng do trang bị cấp (ô thứ 9) — cache riêng để onCast không từ chối nhầm.
  conn.gearSkillId = null;
  try { const gs = G.gearSkill(p); if (gs && gs.id) { conn.gearSkillId = gs.id; conn.skillLevels[gs.id] = conn.skillLevels[gs.id] || gs.level || 1; } } catch { /* bỏ qua */ }
  const changed = name !== conn.name || school !== conn.school || level !== conn.level || weapon !== conn.weapon;
  conn.name = name; conn.school = school; conn.level = level; conn.weapon = weapon;
  return changed;
}

function room(mapId) {
  let r = rooms.get(mapId);
  if (!r) { r = new Map(); rooms.set(mapId, r); }
  return r;
}

function broadcast(mapId, obj, exceptId) {
  const r = rooms.get(mapId);
  if (!r) return;
  const text = JSON.stringify(obj);
  for (const c of r.values()) if (c.id !== exceptId) sendRaw(c, text);
}

function leaveRoom(conn) {
  if (!conn.room) return;
  const r = rooms.get(conn.room);
  if (r) {
    r.delete(conn.id);
    if (!r.size) rooms.delete(conn.room);
    else broadcast(conn.room, { t: 'leave', id: conn.id });
  }
  conn.map = null;
  conn.room = null;
}

const countOf = (mapId, ch) => { const r = rooms.get(roomKey(mapId, ch)); return r ? r.size : 0; };

// Chọn khu: khu muốn vào nếu còn chỗ, không thì khu thấp nhất còn chỗ (người chơi dồn vào khu đầu cho đông vui),
// hết chỗ cả thì khu vắng nhất.
function pickChannel(mapId, want) {
  if (want >= 1 && want <= MAX_CH && countOf(mapId, want) < CH_CAP) return want;
  let best = 1, bn = Infinity;
  for (let ch = 1; ch <= MAX_CH; ch++) {
    const n = countOf(mapId, ch);
    if (n < CH_CAP) return ch;
    if (n < bn) { bn = n; best = ch; }
  }
  return best;
}

function enterRoom(conn, mapId, want) {
  // Vào lại đúng bản đồ đang đứng (hồi sinh, dựng lại cảnh) thì giữ nguyên khu
  if (want == null && conn.map === mapId) want = conn.ch;
  leaveRoom(conn);
  const ch = pickChannel(mapId, want);
  const key = roomKey(mapId, ch);
  conn.map = mapId; conn.ch = ch; conn.room = key;
  conn.dirty = false;
  const r = room(key);
  send(conn, { t: 'room', map: mapId, ch, list: [...r.values()].map(stateOf) });
  const world = worldOf(mapId, ch);
  if (world) send(conn, { t: 'mobs', map: mapId, list: world.fullList() });
  r.set(conn.id, conn);
  broadcast(key, { t: 'join', p: stateOf(conn) }, conn.id);
  // Vào bản đồ mới: kỹ năng miễn phí đầu trận làm mới, bỏ mục tiêu cũ, gửi lại trạng thái chiến đấu
  { const cs = cstate.get(conn.userId); if (cs) { cs.freeCastUsed = false; cs.manualTarget = -1; cs.shred.clear(); cs.nth.clear(); cstate.emit(cs, conn, Date.now(), true); } }
}

// Danh sách đủ MAX_CH khu của bản đồ đang đứng: [số khu, số người]
function sendChannels(conn) {
  if (!conn.map) return;
  const list = [];
  for (let ch = 1; ch <= MAX_CH; ch++) list.push([ch, countOf(conn.map, ch)]);
  send(conn, { t: 'chlist', map: conn.map, cur: conn.ch, cap: CH_CAP, max: MAX_CH, list });
}

function onChannel(conn, m) {
  const n = Number(m.n) | 0;
  if (!conn.map || n < 1 || n > MAX_CH || n === conn.ch) return;
  const now = Date.now();
  if (now - (conn.chAt || 0) < CH_SWITCH_GAP_MS) { send(conn, { t: 'sys', text: 'Đổi khu quá nhanh, chờ vài giây.' }); return; }
  if (countOf(conn.map, n) >= CH_CAP) { send(conn, { t: 'sys', text: `Khu ${n} đã đầy (${CH_CAP}/${CH_CAP}).` }); sendChannels(conn); return; }
  conn.chAt = now;
  trade.onMapChange(conn);
  enterRoom(conn, conn.map, n);
  send(conn, { t: 'sys', text: `Đã chuyển sang Khu ${conn.ch}.` });
}

// ---- Quái do server quản lý (server/realtime/mobs.js)
// Thế giới quái của bản đồ KHÔNG bị xoá khi bản đồ vắng người: máu quái phải giữ nguyên dù người chơi
// đăng xuất hay đổi bản đồ. Bản đồ vắng người thì chỉ ngừng chạy AI (xem mobTick).
function worldOf(mapId, ch = 1) {
  const key = roomKey(mapId, ch);
  let w = worlds.get(key);
  if (!w) {
    w = new World(mapId, {
      emit: (obj) => { const q = outbox.get(key); if (q) q.push(obj); else outbox.set(key, [obj]); },
      // Quái lao trúng người chơi: SERVER tính sát thương (giáp, giảm sát thương, khiên, né, bất tử sau đòn...)
      mobStrike: (mob, connId, now, dir) => {
        const c = byId.get(connId);
        const cs = c && cstate.get(c.userId);
        if (!cs) return;
        const w = worlds.get(key);
        // Gửi vị trí quái (cùng mọi sự kiện đang chờ) TRƯỚC gói mất máu, để máy người chơi không thấy máu tụt khi quái chưa tới
        if (w) { const o = { t: 'msnap', p: [w.snapOne(mob, now)] }; const q = outbox.get(key); if (q) q.push(o); else outbox.set(key, [o]); flushOutbox(); }
        pcombat.hurt(c, cs, mob, Math.round(mob.def.atk * (mob.enraged ? 1.25 : 1)), { dir: dir || (c.x < mob.x ? -1 : 1), push: 260, k: 'lunge' }, now, w);
      },
      // Đòn đặc biệt của trùm (dậm đất, đạn, quét sàn...): server tính trúng / không (bossatk.js)
      bossAct: (mob, kind, now) => { const w = worlds.get(key); if (w) bossatk.act(w, mob, kind, now); },
      // Người kết liễu và người góp từ 10% máu trở lên đều được phiếu nhận thưởng (đổi ở hành động kills)
      kill: (mob, killerId, contrib, share, kid) => {
        const assist = [];
        const rewarded = new Set();
        const x = Math.round(mob.x), y = Math.round(mob.def.fly ? mob.homeY : mob.y);
        for (const [cid, dmg] of contrib) {
          const c = byId.get(cid);
          // Phiếu chỉ cấp cho người còn ở trong map lúc quái chết (người đã rời / vừa về làng sẽ không nhận được gói mdie để đổi thưởng)
          if (!c || c.room !== key || (cid !== killerId && dmg < mob.maxHp * share)) continue;
          const src = mob.contribSrc && mob.contribSrc.get(cid);
          // Người tự hạ được cộng thêm kinh nghiệm theo số đồng đội có mặt
          claims.add(c.userId, kid, { monster: mob.id, x, y, source: src === 'pet' || src === 'shadow' ? src : 'player', bonus: party.bonusFor(c.userId, key, mob.x) });
          rewarded.add(c.userId);
          if (cid !== killerId) assist.push(cid);
        }
        // Đồng đội đứng gần nhưng không tự đánh: nhận phần chia (kinh nghiệm + tiến độ nhiệm vụ)
        for (const u of [...rewarded]) {
          for (const m of party.membersNear(u, key, mob.x)) {
            if (rewarded.has(m)) continue;
            const c = byUser.get(m);
            if (!c) continue;
            rewarded.add(m);
            claims.add(m, kid, { monster: mob.id, x, y, source: 'player', party: true });
            assist.push(c.id);
          }
        }
        return assist;
      },
    }, ch === 1 ? mobstore.get(mapId) : null);
    if (!w.map) return null;
    w.ch = ch; w.key = key; w.kidPrefix = key;
    worlds.set(key, w);
  }
  return w;
}

// Gộp mọi gói quái phát sinh trong một nhịp thành MỘT tin cho mỗi phòng. Trước đây mỗi đòn đánh là một tin gửi cho cả phòng
// (số tin = đòn × người × người). Client mở tin 'batch' theo đúng thứ tự (public/js/core/realtime.js).
function flushOutbox() {
  for (const [key, list] of outbox) {
    if (list.length === 1) broadcast(key, list[0]);
    else if (list.length) broadcast(key, { t: 'batch', l: list });
  }
  outbox.clear();
}

// Kết quả đòn đánh (mhit, mdie...) không phải chờ nhịp STEP_MS kế (trung bình ~25 ms, tối đa 50 ms): gửi ngay khi xong lượt xử lý
// tin hiện tại. setImmediate gộp mọi đòn tới trong cùng một lượt vòng lặp thành một tin, nên không thêm nhiều gói.
let flushPending = false;
function flushSoon() {
  if (flushPending) return;
  flushPending = true;
  setImmediate(() => { flushPending = false; try { flushOutbox(); } catch (e) { console.error('Gửi gói lỗi:', e.message); } });
}

function mobTick() {
  const now = Date.now();
  for (const [key, w] of worlds) {
    const r = rooms.get(key);
    // Bản đồ vắng người: ngừng AI (không ai để đánh) nhưng GIỮ NGUYÊN máu quái. Quái chết vẫn hồi sinh
    // đúng giờ để lần sau vào không gặp bản đồ trống. Không có ai thì chỉ cần chạy 1 giây một lần.
    if (r && r.size) {
      const players = [];
      for (const c of r.values()) players.push({ id: c.id, x: c.x, y: c.y, dead: c.dead });
      w.emptyAt = 0;
      w.step(now, players);
      bossatk.tick(w, now);
      // Quái đi lại: gửi 100 ms một lần. Quái đang gồng / lao: gửi mỗi nhịp 50 ms.
      const snap = w.snapshot(now, w.stepCount % 2 !== 0);
      if (snap.length) { const o = { t: 'msnap', p: snap }; const q = outbox.get(key); if (q) q.push(o); else outbox.set(key, [o]); }
    } else if (w.ch !== 1 && now - (w.emptyAt || (w.emptyAt = now)) > CH_IDLE_MS) {
      worlds.delete(key);   // khu phụ vắng người đủ lâu: bỏ khỏi bộ nhớ (khu 1 giữ để lưu máu quái)
      continue;
    } else if (now - (w.lastIdleAt || 0) >= 1000) {
      w.lastIdleAt = now;
      w.stepIdle(now);
    }
    // Máu / sống-chết vừa đổi: đưa vào hàng đợi ghi (gộp vài giây một lần, xem mobstore.js)
    if (w.dirty) { w.dirty = false; if (w.ch === 1) mobstore.markDirty(w.mapId, w.serialize()); }
  }
  flushOutbox();
}

// ---------------------------------------------------------------- Chiến đấu: server tính hết
// Client gửi Ý ĐỊNH (cast / swing / hit), server quyết định kết quả (xem pcombat.js). Không còn nhận con số sát thương.
function onCast(conn, m) {
  const cs = cstate.get(conn.userId);
  if (cs) pcombat.cast(conn, cs, m, Date.now());
}
function onSwing(conn) {
  const cs = cstate.get(conn.userId);
  if (cs) pcombat.swing(conn, cs, Date.now());
}
function onHit(conn, m) {
  const cs = cstate.get(conn.userId);
  const w = conn.room && worlds.get(conn.room);
  if (cs && w) pcombat.hit(conn, cs, m, Date.now(), w);
}

const num = (v) => (Number.isFinite(v) && Math.abs(v) <= WORLD_BOUND ? Math.round(v) : null);

// ---------------------------------------------------------------- Lấy Mạng Đổi Mạng
// Đòn giết ngay: mục tiêu mất toàn bộ máu, người dùng cũng mất toàn bộ máu.
// Bùa Hộ Mệnh (hiệu ứng `undying` của trang bị đặc biệt) cứu NGƯỜI DÙNG lên 1 máu; quái không có bùa nên chết.
//
// Vì sao phải đi đường riêng thay vì để client gửi `hit` với dmg = máu quái:
//   - `onHit` có trần sát thương và ngân sách mỗi giây → trùm 925.000 máu không bao giờ lọt.
//   - Hồi chiêu phải do SERVER giữ, nếu không client sửa đồng hồ là dùng được liên tục.
//   - Cái giá (máu về 0) phải do server ghi, không tin client.
//
// Hồi chiêu bùa: client giữ `lastStandCd` cho đường bị quái đánh, nhưng server KHÔNG biết biến đó.
// Nên ở đây server giữ bộ đếm riêng `p.buaCd` (rơi vào section `misc` nên tự được lưu).
// Đánh đổi đã biết: nếu người chơi vừa được bùa cứu do quái đánh rồi dùng chiêu ngay, server vẫn cho
// bùa cứu lần nữa (tối đa mỗi 180 giây). Chặn tuyệt đối thì phải cho client làm nguồn sự thật về hồi
// chiêu, tức là mở lỗ lớn hơn — không đáng.
async function onExec(conn, m) {
  const w = conn.room && worlds.get(conn.room);
  if (!w) return;
  const now = Date.now();
  if (conn.dead && now - conn.deadAt > 1500) return;
  const mob = w.byUid.get(m.u | 0);
  if (!mob || !mob.alive) return;
  if (Math.abs(conn.x - mob.x) > 1100 || Math.abs(conn.y - mob.y) > 700) return;   // quá xa
  if (mob.def.passive) return;

  let buaUsed = false;
  let applied = false;
  let overLevel = false;
  await xplayer.mutate(conn.userId, (p) => {
    // Đã SỞ HỮU (trụ riêng p.superUlts) và ĐANG GẮN trên thanh. Thiếu một trong hai thì không dùng.
    if (!G.ownsSuperUlt(p, 'ulSinhTu')) return;
    if (!Array.isArray(p.skillSlots) || !p.skillSlots.includes('ulSinhTu')) return;
    if (now < (p.execCd || 0)) return;
    const sk = G.skillAt('ulSinhTu', G.SUPER_ULT_LEVEL);
    const st = G.calcStats(p, { form: !!p.formActive });
    // Bùa chỉ cứu khi ĐANG MẶC và chưa hồi chiêu. Client gửi cờ `bua` chỉ để đối chiếu, không tin.
    const fx = G.specialFx(p).undying;
    const bua = !!fx && m.bua === 1 && now >= (p.buaCd || 0);
    p.hp = bua ? 1 : 0;
    p.execCd = now + (sk.cd || 180) * 1000;
    if (bua) { p.buaCd = now + 60000; buaUsed = true; }
    // Mục tiêu cao hơn nhân vật TRÊN 20 cấp thì không gục ngay, chỉ mất 50% sinh lực tối đa.
    // Cái giá của người dùng chiêu không đổi: vẫn về 0 máu (Bùa giữ 1 máu).
    overLevel = !!sk.execOverLevel && (mob.def.level || 1) - (p.level || 1) > sk.execOverLevel;
    // Chết theo: dùng đúng luật chết của game (mất 5% kinh nghiệm, hồi sinh ở làng).
    // Gọi SAU khi đã ghi hp = 0 để không bị ghi đè.
    // Lưu bản đồ đang đứng để người chơi còn có thể chọn "Ở lại" sau khi die() đã đẩy về làng.
    if (!bua) {
      p.lastDeathMap = conn.map || p.map;
      gameActions.die(p, {}, []);
    }
    applied = true;
  }).catch((e) => console.error('Đổi mạng lỗi:', e.message));

  if (!applied) return;
  { const cs = cstate.get(conn.userId); if (cs && buaUsed) { cs.lastStandUntil = Date.now() + ((cs.fx.undying && cs.fx.undying.dur) || 5) * 1000; cs.lastStandCd = Date.now() + 60000; } }
  // Giết quái SAU khi nhân vật đã ghi xong: applyHit → die → hooks.kill → phiếu thưởng → client nhận mdie.
  // dmg = mob.hp nên máu về đúng 0, không phụ thuộc trần sát thương.
  // Mục tiêu trên 20 cấp: chỉ ăn 50% máu tối đa (kẹp theo máu còn lại để đòn vét vẫn hạ được).
  const dmg = overLevel ? Math.min(mob.hp, Math.round(mob.maxHp * 0.5)) : mob.hp;
  w.applyHit(mob, conn.id, { dmg, crit: true, src: 'player', dir: 1 }, now);
  if (buaUsed) send(conn, { t: 'sys', text: '🪬 Bùa Hộ Mệnh giữ bạn lại 1 máu. Hồi chiêu bùa 60 giây.' });
  if (overLevel) send(conn, { t: 'sys', text: `💀 Mục tiêu cao hơn bạn trên 20 cấp: chỉ mất 50% sinh lực, không gục.` });
}

// ===== Siêu tuyệt kỹ Tử Linh Dung Hợp =====
// Client chỉ báo "tôi dùng chiêu"; server tự kiểm class, đã học, đang gắn trên thanh, hồi chiêu, có bóng, đủ MP.
// Logic nằm ở combatActions.applyFusion (một chỗ duy nhất, dùng chung với action `fusion`).
async function onFusion(conn) {
  let msg = null;
  await xplayer.mutate(conn.userId, (p) => {
    // Đang gắn trên thanh kỹ năng mới dùng được — cùng luật với onExec.
    if (!Array.isArray(p.skillSlots) || !p.skillSlots.includes('ulTuLinhDungHop')) {
      msg = 'Kỹ năng chưa được gắn lên thanh.';
      return;
    }
    const r = combatActions.applyFusion(p);
    msg = r.ok ? r.text : r.msg;
  }).catch((e) => console.error('Dung hợp lỗi:', e.message));
  if (msg) send(conn, { t: 'sys', text: msg });
}


// ===== Siêu tuyệt kỹ Cấm Chú Giải Phóng =====
// Nay chạy hoàn toàn trong pcombat.cast (đồng bộ, để các đòn tới ngay sau đó tính được sát thương theo MP đã đốt):
// server đốt sạch MP của CHÍNH nó, phong ấn hồi năng lượng lockSec giây và ghi MP đã đốt cho đòn nổ.
// Gói `manaburst` của client cũ vẫn được nhận nhưng không làm gì.
async function onManaBurst() { /* đã xử lý ở pcombat.cast */ }


// ===== Siêu tuyệt kỹ Vạn Pháp Quy Nhất =====
// Client đã tung ba tuyệt kỹ chung và gửi đòn lên đường `hit` (có trần + ngân sách như mọi kỹ năng).
// Server giữ hai thứ client không được quyết: hồi chiêu (p.allinCd) và cái giá — phong ấn kỹ năng
// `lockSec` giây (p.skillLock). Client chặn ở useSkill, nhưng mốc thật nằm ở đây để đổi bản đồ
// hay hồi sinh cũng không xoá được.
async function onAllIn(conn) {
  const now = Date.now();
  let msg = null;
  await xplayer.mutate(conn.userId, (p) => {
    if (!Array.isArray(p.skillSlots) || !p.skillSlots.includes('ulToanNangSuper')) {
      msg = 'Kỹ năng chưa được gắn lên thanh.';
      return;
    }
    if (!G.ownsSuperUlt(p, 'ulToanNangSuper')) { msg = 'Bạn chưa sở hữu Vạn Pháp Quy Nhất.'; return; }
    const sk = G.skillAt('ulToanNangSuper', G.SUPER_ULT_LEVEL);
    if (now < (p.skillLock || 0)) { msg = `Kỹ năng đang bị phong ấn (còn ${Math.ceil((p.skillLock - now) / 1000)} giây).`; return; }
    if (now < (p.allinCd || 0)) { msg = `Chưa hồi chiêu (còn ${Math.ceil((p.allinCd - now) / 1000)} giây).`; return; }
    p.skillLock = now + (sk.lockSec || 60) * 1000;
    p.allinCd = now + (sk.cd || 240) * 1000;
    msg = `🌀 Vạn Pháp Quy Nhất: kỹ năng phong ấn ${sk.lockSec || 60} giây.`;
  }).catch((e) => console.error('Vạn pháp lỗi:', e.message));
  if (msg) send(conn, { t: 'sys', text: msg });
}


function onPos(conn, m) {
  const x = num(m.x), y = num(m.y);
  if (x === null || y === null) return;
  const mapId = typeof m.map === 'string' && G.MAPS && G.MAPS[m.map] ? m.map : null;
  if (!mapId) return;
  // Chống đổi bản đồ qua gói vị trí: bản đồ hợp lệ chỉ đổi được qua action change_map/teleport
  // (server đã sửa p.map và refreshLook đọc sang conn.serverMap trong vòng 5 giây).
  // Lần đầu vào phòng conn.serverMap chưa có thì cho đi, nhưng chỉ đúng map client khai.
  const trustedMap = conn.serverMap || mapId;
  if (mapId !== trustedMap) return;
  const now = Date.now();
  // `r=1` là gói xin vào lại phòng lúc dựng cảnh/hồi sinh. Trước đây client có thể gửi liên tục để
  // đổi khu bỏ qua CH_SWITCH_GAP_MS (farm quái respawn). Áp cùng mốc chờ như onChannel.
  const reenter = m.r === 1;
  if (reenter && now - (conn.chAt || 0) < CH_SWITCH_GAP_MS) return;
  if (reenter) conn.chAt = now;
  conn.x = x; conn.y = y;
  conn.f = m.f === -1 ? -1 : 1;
  conn.a = ANIMS.has(m.a) ? m.a : 'idle';
  if (Number.isFinite(m.h)) conn.hpPct = Math.max(0, Math.min(100, Math.round(m.h)));   // chỉ để hiển thị trong đội
  // Đang nằm chết: quái không nhắm vào nữa, và không nhận thêm đòn đánh quá 1,5 giây sau khi chết
  // Chết / sống do SERVER quyết định (cstate); hoạt ảnh 'dead' của client chỉ đi kèm
  const cst = cstate.get(conn.userId);
  if (cst) {
    if (Number.isFinite(m.tg)) { cst.manualTarget = m.tg | 0; cst.manualAt = Date.now(); }   // tg: uid quái đang chỉ định (âm = không chỉ định)
    if (cst.dead || conn.a === 'dead') { if (!conn.dead) { conn.dead = true; conn.deadAt = Date.now(); trade.onDead(conn); } } else conn.dead = false;
  } else if (conn.a === 'dead') { if (!conn.dead) { conn.dead = true; conn.deadAt = Date.now(); trade.onDead(conn); } } else conn.dead = false;
  if (conn.map && conn.map !== mapId) trade.onMapChange(conn);
  if (conn.map !== mapId || reenter) { enterRoom(conn, mapId); return; }
  conn.dirty = true;
}

// Làm sạch tin chat: bỏ ký tự điều khiển, gộp khoảng trắng, chặn link, rút chuỗi lặp
function cleanChat(raw) {
  let s = String(raw || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  if (/(https?:|www\.|\b[\w-]+\.(com|net|org|vn|xyz|me|io|gg|tk|ml)\b)/i.test(s)) return null;
  s = s.replace(/(.)\1{5,}/gu, '$1$1$1$1$1');
  return Array.from(s).slice(0, CHAT_MAX_LEN).join('');
}

function onChat(conn, m) {
  const ch = m.ch === 'world' ? 'world' : m.ch === 'party' ? 'party' : 'map';
  const now = Date.now();
  const wait = CHAT_GAP_MS[ch] - (now - (conn.lastChat[ch] || 0));
  if (wait > 0) { send(conn, { t: 'sys', text: `Nói chậm thôi, đợi ${Math.ceil(wait / 1000)} giây nữa.` }); return; }
  const text = cleanChat(m.text);
  if (!text) { send(conn, { t: 'sys', text: 'Tin nhắn không hợp lệ (trống hoặc có đường link).' }); return; }
  if (!conn.map) { send(conn, { t: 'sys', text: 'Chưa vào bản đồ.' }); return; }
  if (ch === 'party') {
    if (!party.chat(conn, text)) { send(conn, { t: 'sys', text: 'Bạn chưa ở trong đội nào.' }); return; }
    conn.lastChat[ch] = now;
    return;
  }
  conn.lastChat[ch] = now;
  const msg = { t: 'chat', ch, id: conn.id, name: conn.name, text };
  if (ch === 'map') broadcast(conn.room, msg);
  else { const text2 = JSON.stringify(msg); for (const c of byUser.values()) sendRaw(c, text2); }
}

function onWho(conn) {
  const r = conn.room && rooms.get(conn.room);
  const list = r ? [...r.values()].map((c) => ({ name: c.name, lv: c.level, sc: c.school })) : [];
  send(conn, { t: 'who', map: conn.map, list, online: byUser.size });
}

function onMessage(conn, data) {
  const now = Date.now();
  if (now - conn.rateAt >= 1000) { conn.rateAt = now; conn.rateN = 0; }
  if (++conn.rateN > MAX_MSGS_PER_SEC) return;
  let m;
  try { m = JSON.parse(data.toString('utf8')); } catch { return; }
  if (!m || typeof m !== 'object') return;
  if (m.t === 'pos') onPos(conn, m);
  else if (m.t === 'chat') onChat(conn, m);
  else if (m.t === 'who') onWho(conn);
  else if (m.t === 'chlist') sendChannels(conn);
  else if (m.t === 'ch') onChannel(conn, m);
  else if (m.t === 'hit') { onHit(conn, m); flushSoon(); }
  else if (m.t === 'cast') { onCast(conn, m); flushSoon(); }
  else if (m.t === 'swing') { onSwing(conn); flushSoon(); }
  else if (m.t === 'exec') onExec(conn, m).catch((e) => console.error('Đổi mạng lỗi:', e.message));
  else if (m.t === 'fusion') onFusion(conn).catch((e) => console.error('Dung hợp lỗi:', e.message));
  else if (m.t === 'manaburst') { /* đã xử lý trong cast */ }
  else if (m.t === 'allin') onAllIn(conn).catch((e) => console.error('Vạn pháp lỗi:', e.message));
  else if (m.t === 'fusion_end') xplayer.mutate(conn.userId, (p) => {
    if (p.fusion && p.fusion.until <= Date.now()) delete p.fusion;
  }).catch(() => {});
  else if (m.t === 'party_inv') party.invite(conn, m.to);
  else if (m.t === 'party_resp') party.respond(conn, m.ok === true);
  else if (m.t === 'party_leave') party.leave(conn);
  else if (m.t === 'party_kick') party.kick(conn, m.id);
  else if (m.t === 'party_lead') party.promote(conn, m.id);
  else if (m.t === 'trade_inv') trade.invite(conn, m.to);
  else if (m.t === 'trade_resp') trade.respond(conn, m.ok === true);
  else if (m.t === 'trade_set') trade.set(conn, m).catch((e) => console.error('Giao dịch lỗi:', e.message));
  else if (m.t === 'trade_lock') trade.lock(conn, m.on !== false).catch((e) => console.error('Giao dịch lỗi:', e.message));
  else if (m.t === 'trade_cancel') trade.cancel(conn);
}

function tick() {
  for (const [mapId, r] of rooms) {
    let list = null;
    for (const c of r.values()) {
      if (!c.dirty) continue;
      c.dirty = false;
      // Delta: chỉ gửi [id,x,y] khi hướng và hoạt ảnh không đổi so với lần gửi trước (tiết kiệm ~40% mỗi mục).
      // Gửi đủ [id,x,y,f,a] khi có đổi, và cứ SNAP_FULL_EVERY lần lại gửi đủ một lần để sửa mọi sai lệch
      // (người mới vào phòng nhận trạng thái đầy đủ qua gói 'room', nên không cần mốc riêng cho từng người).
      c.sn = (c.sn | 0) + 1;
      if (c.sf !== c.f || c.sa !== c.a || c.sn >= SNAP_FULL_EVERY) {
        c.sf = c.f; c.sa = c.a; c.sn = 0;
        (list = list || []).push([c.id, c.x, c.y, c.f, c.a]);
      } else (list = list || []).push([c.id, c.x, c.y]);
    }
    if (!list) continue;
    // Người vừa di chuyển không cần nhận lại chính vị trí của mình: client bỏ qua id lạ
    // (remote.js chỉ tra this.remotes, không có mình trong đó). Phòng chỉ có 1 người thì khỏi gửi.
    if (r.size < 2) continue;
    // Không phát riêng nữa: đưa vào hàng đợi để flushOutbox() gộp chung với gói quái thành MỘT tin / người / nhịp.
    const o = { t: 'snap', p: list }, q = outbox.get(mapId);
    if (q) q.push(o); else outbox.set(mapId, [o]);
  }
}

// Vòng chiến đấu (mỗi TICK_MS): hồi phục, hết hạn buff, hao biến hình, thú / linh thú / bóng ma tự đánh, gửi trạng thái cho client.
function combatTick() {
  const now = Date.now();
  for (const conn of byUser.values()) {
    const cs = cstate.get(conn.userId);
    if (!cs || !cs.st || conn.ws.readyState !== 1) continue;
    cstate.tick(cs, now);
    if (cs.hp <= 0 && !cs.dead) pcombat.die(conn, cs, now);
    const w = conn.room && worlds.get(conn.room);
    if (w && !cs.dead) assist.tick(conn, cs, now, w);
    cstate.emit(cs, conn, now);
    cstate.flush(cs, now);
  }
}

// Dàn đều: mỗi tick chỉ xử lý một batch conn, xoay vòng bằng con trỏ. Thay vì cứ 2 giây lại
// kiểm tra MỌI conn trong cùng một nhịp (spike khi đông), ta quét từng phần nhỏ cách nhau 500ms.
// Với batch 128: dưới 128 conn thì mọi conn được xét mỗi 500ms; 500 conn thì mỗi ~2s — vẫn sớm
// hơn chu kỳ 30s (session) và 5s (look), nên hành vi không đổi, chỉ giảm spike.
const MAINTAIN_BATCH = 128;
let maintainCursor = 0;

async function maintain() {
  combatGuard.prune();   // dọn bộ đếm cũ theo userId (O(64) mỗi nhịp 500ms)
  cstate.prune();
  const conns = [...byUser.values()];
  if (!conns.length) return;
  const n = Math.min(MAINTAIN_BATCH, conns.length);
  for (let i = 0; i < n; i++) {
    const conn = conns[(maintainCursor + i) % conns.length];
    if (conn.ws.readyState !== 1) continue;
    const now = Date.now();
    if (now - conn.checkedAt >= SESSION_CHECK_MS) {
      conn.checkedAt = now;
      const s = await auth.getSession(conn.token);
      if (!s) { conn.ws.close(4003, 'session'); continue; }
    }
    if (now - conn.lookAt >= LOOK_REFRESH_MS) {
      conn.lookAt = now;
      if (await refreshLook(conn) && conn.room) broadcast(conn.room, { t: 'look', p: lookOf(conn) });
    }
  }
  maintainCursor = (maintainCursor + n) % conns.length;
}

function reject(socket, code, text) {
  socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

function attach(server) {
  wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MSG_BYTES, perMessageDeflate: false });

  server.on('upgrade', async (req, socket, head) => {
    try {
      if ((req.url || '').split('?')[0] !== PATH) return reject(socket, 404, 'Not Found');
      const cookieToken = cookies(req).ap_session;
      // App mobile (Godot) không gửi được custom header/Cookie lúc WS handshake → nhận token qua query.
      // Browser vẫn dùng cookie như cũ; origin check chỉ áp cho browser (cookie).
      let queryToken = '';
      try { queryToken = new URL(req.url, 'http://localhost').searchParams.get('token') || ''; } catch { /* bỏ qua */ }
      const token = cookieToken || queryToken;
      const origin = req.headers.origin;
      if (origin && cookieToken) {
        let host = '';
        try { host = new URL(origin).host; } catch { /* sai định dạng */ }
        if (host !== req.headers.host) return reject(socket, 403, 'Forbidden');
      }
      const session = await auth.getSession(token);
      if (!session) return reject(socket, 401, 'Unauthorized');
      wss.handleUpgrade(req, socket, head, (ws) => connect(ws, token, session));
    } catch (e) {
      console.error('WebSocket lỗi:', e.message);
      reject(socket, 500, 'Error');
    }
  });

  const ctx = { byId, byUser, send };
  // Chiến đấu do server tính: nối các module với kết nối / phòng / nhân vật
  const roomConns = (w) => { const r = rooms.get(w.key); return r ? [...r.values()] : []; };
  cstate.bind({
    send, connOf: (userId) => byUser.get(userId),
    endForm: (userId, why) => {
      xplayer.mutate(userId, (p) => {
        if (!p.formActive) return;
        const old = G.calcStats(p, { form: true });
        const hr = p.hp / Math.max(1, old.maxHp), mr = p.mp / Math.max(1, old.maxMp);
        p.formActive = false;
        const st = G.calcStats(p, { form: false });
        p.hp = Math.max(1, Math.round(st.maxHp * hr)); p.mp = Math.max(0, Math.round(st.maxMp * mr));
      }).then(() => { const c = byUser.get(userId); if (c) send(c, { t: 'form_end', why }); }).catch((e) => console.error('Hết biến hình lỗi:', e.message));
    },
  });
  pcombat.bind({ send, worldOf: (conn) => (conn.room && worlds.get(conn.room)) || null, assist });
  assist.bind({ send });
  bossatk.bind({ roomConns, send, broadcast: (w, o) => broadcast(w.key, o) });
  cache.setBridge(cstate.bridge);
  party.init(ctx);
  trade.init(ctx);
  // Bản vá nhân vật do server đổi (giao dịch, chợ...) gửi thẳng cho client đang online
  xplayer.setPusher((userId, out) => {
    const c = byUser.get(userId);
    if (c) send(c, { t: 'patch', patch: out.patch, base: out.base, rev: out.rev, ev: out.events });
  });
  const social = setInterval(() => { try { party.tick(); trade.tick(); } catch (e) { console.error('Đội / giao dịch lỗi:', e.message); } }, 1000);
  social.unref();
  // Một đồng hồ duy nhất (STEP_MS): cứ TICK_MS/STEP_MS bước thì chạy thêm tick() vị trí TRƯỚC mobTick(),
  // để snap người chơi + msnap quái + sự kiện quái rơi vào cùng một lần flushOutbox → một gói / người / 100ms.
  const TICK_EVERY = Math.max(1, Math.round(TICK_MS / STEP_MS));
  let beat = 0;
  mobTimer = setInterval(() => {
    if (++beat >= TICK_EVERY) { beat = 0; try { tick(); } catch (e) { console.error('Vị trí lỗi:', e.message); } try { combatTick(); } catch (e) { console.error('Chiến đấu lỗi:', e.message); } }
    try { mobTick(); } catch (e) { console.error('Quái lỗi:', e.message); }
  }, STEP_MS);
  mobTimer.unref();
  const m = setInterval(() => maintain().catch((e) => console.error('Realtime lỗi:', e.message)), 500);
  m.unref();
  const ping = setInterval(() => {
    for (const c of byUser.values()) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false;
      try { c.ws.ping(); } catch { /* bỏ qua */ }
    }
  }, PING_MS);
  ping.unref();
}

async function connect(ws, token, session) {
  const now = Date.now();
  const conn = {
    id: nextId++, ws, token, userId: session.userId,
    name: '?', school: null, level: 1, weapon: null,
    map: null, x: 0, y: 0, f: 1, a: 'idle', dirty: false, hpPct: 100,
    atk: 30, dead: false, deadAt: 0,
    // Chống spam: hồi chiêu do server giữ, bộ đếm số lần dùng, và cửa sổ đòn hợp lệ sau một lần cast.
    skillCds: {}, castN: { skill: 0, ult: 0, superUlt: 0 }, castWinAt: { skill: now, ult: now, superUlt: now },
    lastCastAt: 0, lastCastId: null, recentCasts: [], castDenyUntil: 0,
    skillLevels: {}, skillEquipped: [], gearSkillId: null, cdr: 0, skillMul: 1, basicMobHits: new Map(),
    alive: true, rateAt: now, rateN: 0, lastChat: {}, checkedAt: now, lookAt: now,
  };
  const old = byUser.get(conn.userId);
  if (old) { old.ws.close(4001, 'duplicate'); leaveRoom(old); }
  byUser.set(conn.userId, conn);
  byId.set(conn.id, conn);
  claims.setOnline(conn.userId, true);

  ws.on('pong', () => { conn.alive = true; });
  const close = () => {
    durability.flush(conn).catch(() => {});   // ghi nốt hao mòn còn gom
    trade.onClose(conn);
    leaveRoom(conn);
    byId.delete(conn.id);
    if (byUser.get(conn.userId) === conn) { byUser.delete(conn.userId); claims.setOnline(conn.userId, false); party.onClose(conn); }
  };
  ws.on('close', close);
  ws.on('error', () => { /* 'close' sẽ dọn */ });

  // Đọc nhân vật xong mới nhận gói, để tên/class đã đúng khi vào phòng
  try { await refreshLook(conn); } catch (e) { console.error('Realtime đọc nhân vật lỗi:', e.message); }
  ws.on('message', (data) => { conn.alive = true; try { onMessage(conn, data); } catch (e) { console.error('Realtime gói lỗi:', e.message); } });
  send(conn, { t: 'hello', id: conn.id, combat: 2 });   // combat: 2 = chiến đấu do server tính (ps / pb / php / pdie...)
  { const cs = cstate.get(conn.userId); if (cs) { cstate.emit(cs, conn, Date.now(), true); } }
  party.onConnect(conn);
}

function close() {
  if (mobTimer) clearInterval(mobTimer);
  mobstore.stop();
  if (wss) for (const c of wss.clients) c.close(1001, 'shutdown');
}

// Ghi hết trạng thái quái đang chờ (gọi lúc tắt server, sau close()).
async function flushMobs() {
  for (const w of worlds.values()) if (w.dirty && w.ch === 1) { w.dirty = false; mobstore.markDirty(w.mapId, w.serialize()); }
  await mobstore.flush();
}

module.exports = { attach, close, flushMobs, initMobs: () => mobstore.init() };
